/**
 * py-debugger.js — PyDebugger
 *
 * 共通コアの TraceDebugger の派生クラス。プログラムを最後まで実行してトレースを作り、ステップ操作
 * （stepIn/Over/Out/Back・humanStep・continue）は TraceDebugger のものを使う。humanStep の停止点は
 * PY_NODE_CATEGORIES で決まる。
 *
 * JSVisualizer の debugger-adapter.js は `import { JSDebugger, ExecutionError } from '../../web/interpreter.bundle.js'`
 * しているので、その名前でも export する（scripts/build-spike.mjs が差し込む）。
 */
import { TraceDebugger, ExecutionError, finalizePartialTrace } from 'js-interpreter/core';
import { parse } from './parse.js';
import { evaluate, createRecorder, PyScope, installInvoker, ensureMainFlow } from './interpreter.js';
import { PyError, resetObjectKeys, makeTuple, isInt, isBool, str, repr } from './values.js';
import { setRuntimeLang, getRuntimeLang } from './messages-en.js';
import { Threads, DeadlockError } from './threads.js';
import { toPyException, exceptionText } from './objects.js';

/** 最後に実行したプログラムがスレッド（threading）を使うか。言語プロファイルの flowStacks が読む（ADR-048） */
let lastUsesThreads = false;
export const lastRunUsesThreads = () => lastUsesThreads;

/** スレッドを使うプログラムか（import threading・from threading import …・concurrent.futures）。止まっているスレッドの変数も写すかを決める */
const usesThreads = (source) => /^\s*(?:import\s+(?:threading|concurrent\.futures)\b|from\s+(?:threading|concurrent\.futures)\s+import\b)/m.test(source);

/** 例外の 1 行（ValueError: boom） */
const excLine = (exc) => {
  const t = exceptionText(exc, str, repr);
  return t ? `${exc.cls.name}: ${t}` : exc.cls.name;
};

/** スケジューラーが評価器に頼むこと（スレッドの中の例外・daemon の打ち切りの知らせ。ADR-048） */
function threadHooks(rt) {
  const rec = rt.recorder;
  const ja = () => getRuntimeLang() === 'ja';
  return {
    catchable: (e) => !!toPyException(e),
    ensureMainFlow: () => ensureMainFlow(rt),
    // CPython の threading.excepthook と同じく、標準エラーに書き（トレースバックの中の行は書かない）、そのスレッドだけが終わる。
    // SystemExit は何も書かずに終わる（CPython と同じ）。main は、デッドロックで終えるときだけ、例外の行を書いておく
    uncaught(th, e) {
      const exc = toPyException(e);
      if (exc.cls.name === 'SystemExit') return;
      if (th.kind === 'main') rec.write(`Traceback (most recent call last):\n${excLine(exc)}\n`, 'warn');
      else rec.write(`Exception in thread ${th.pyName}:\n${excLine(exc)}\n`, 'warn');
    },
    // Future.add_done_callback の関数の例外：CPython の logging と同じく、標準エラーに書いて続ける（ADR-048 の段階 2）
    callbackError(f, exc) {
      rec.write(`exception calling callback for ${f.pyRepr()}\n${excLine(exc)}\n`, 'warn');
    },
    // 本物は何も書かないので、表示言語の説明だけを書く（エラーの文面ではないので、messages-en.js の英訳の表には入れない）
    daemonCut(ths) {
      const jaText = (th) => `（daemon のスレッド ${th.pyName} は、main とほかのスレッドが終わったので、途中で止まりました）\n`;
      const enText = (th) => `(daemon thread ${th.pyName} was stopped because the main thread and the other threads finished)\n`;
      for (const th of ths) rec.write(ja() ? jaText(th) : enText(th), 'warn');
    },
  };
}

/** デッドロックのエラー（Go・Java と同じく種類は Deadlock。どのスレッドが何を待っているかと、よくある原因の説明。★6 案 a） */
function deadlockError(e, trace) {
  const items = e.waiting.map(th => `${th.pyName} → ${th.wait}`);
  const hints = [];
  for (const th of e.waiting) {
    const l = th.blockedOn;
    if (!l) continue;
    if (!l.reentrant && l.holder === th) hints.push(`${th.pyName} は、自分が持っている Lock をもう一度 acquire() しました（Lock は入り直せないので、同じスレッドで何度も取るなら RLock を使います）`);
    else if (l.holder?.state === 'done') hints.push(`${l.holder.pyName} は ${l.name} を持ったまま終わりました（with を使うと release() を忘れません）`);
  }
  const body = `どのスレッドも進めません（デッドロック）。待っているもの：${items.join('、')}${hints.map(h => `。${h}`).join('')}`;
  return new PyError('Deadlock', body, trace[trace.length - 1]?.loc ?? null);
}

/**
 * Python のノード型の役割（共通コアの NodeCategories）
 * - for x in ... の各回のループ変数への代入（LoopBinding）、except で捕まえたところ（ExceptBinding）で止まる
 * - while は毎回の条件式で止まる（condLoop）。C 形式の for はないので forLoop は空
 */
export const PY_NODE_CATEGORIES = Object.freeze({
  // LoopBinding：for・内包表記の各回のループ変数への代入（ADR-003）。ExceptBinding：except で例外を捕まえたところ（ADR-006）
  // CaseBinding：match で当てはまった case（ADR-012）。WithBinding：with … as の代入（ADR-012）
  stopOnExit: ['AssignmentExpression', 'ReturnStatement', 'LoopBinding', 'ExceptBinding', 'CaseBinding', 'WithBinding'],
  call:       ['CallExpression'],
  block:      ['BlockStatement'],
  branch:     ['IfStatement', 'ConditionalExpression'],
  condLoop:   ['WhileStatement'],
  forLoop:    [],
  forInit:    [],
  // raise・assert は、例外で中断したら（exit がない）その文の enter で止まる（式文と同じ扱い）
  exprStmt:   ['ExpressionStatement', 'RaiseStatement', 'AssertStatement'],
});

/**
 * Python のソースを実行してトレースを作る。
 * @returns {{ ast, trace, consoleLogs }}
 * @throws {PySyntaxError|ExecutionError}
 */
/**
 * @param {string} source
 * @param {{ maxSteps?: number, stdin?: string, lang?: 'ja'|'en' }} [options] stdin：input() で読む内容（改行区切り）。
 *   lang：except で捕まえた例外の str(e) の言語（画面の表示言語。ADR-010）
 *   shareSnapshots・trackWrites：写しの共有・書き込みの追跡（ADR-016）。どちらも既定。false は、あり・なしを比べるテストに使う
 */
export function runPython(source, { maxSteps = 100_000, stdin = '', lang = 'ja', shareSnapshots = true, trackWrites = true } = {}) {
  setRuntimeLang(lang);
  resetObjectKeys();
  const ast = parse(source);
  lastUsesThreads = usesThreads(source);
  const recorder = createRecorder(maxSteps, { share: shareSnapshots, trackWrites, flowStacks: lastUsesThreads });
  const env = new PyScope(null, 'global');
  // 末尾の改行は空の行として数えない（入力欄の最後で改行しても、余分な行にしない）
  const text = stdin.replace(/\r\n?/g, '\n');
  // stdinNoFinalNewline：最後の行に改行がない（sys.stdin.readline() が CPython と同じく改行なしで返す。ADR-044）
  const rt = { recorder, stdin: text === '' ? [] : text.replace(/\n$/, '').split('\n'), stdinNoFinalNewline: text !== '' && !text.endsWith('\n') };
  installInvoker(rt);
  // スレッドのスケジューラー（ADR-048）。スレッドを使わないプログラムは、main の駆動役を 1 回動かすだけ（今までと同じ）
  rt.threads = new Threads(rt, threadHooks(rt));
  try {
    try {
      rt.threads.run(evaluate(ast, env, rt, 0, 0));   // 評価器はジェネレーター（ADR-015）
    } catch (e) {
      if (e instanceof DeadlockError) throw deadlockError(e, recorder.trace);
      throw e;
    }
  } catch (e) {
    // exit()・quit()（捕まえられなかった SystemExit）は、その時点で正常に終わる（ADR-011）
    if (e?.exc?.cls?.name === 'SystemExit') {
      // 整数・None でない code（exit("bye")）は、CPython と同じく str(code) を標準エラーに書く（出力の level 'warn'。ADR-047）
      const args = [...(e.exc.args ?? [])];
      const code = args.length === 0 ? null : args.length === 1 ? args[0] : makeTuple(args);
      if (code !== null && code !== undefined && !isInt(code) && !isBool(code)) recorder.write(`${str(code)}\n`, 'warn');
      return { ast, trace: finalizePartialTrace(recorder.trace), consoleLogs: recorder.consoleLogs };
    }
    // ホストの JS のスタックがあふれた場合は、Python の RecursionError として扱う。評価器はトランポリンで動くので（ADR-015）、
    // あふれるのは組み込みの側から利用者の関数を呼び戻す所（map・sorted の key・特殊メソッドなど）を通した再帰だけ（Node で約 550 段）
    const err = e instanceof RangeError && /call stack|too much recursion/i.test(e.message)
      ? new PyError('RecursionError', '関数の呼び出しが深くなりすぎたため停止しました（組み込み関数（map・sorted など）に渡した関数や特殊メソッド（__str__ など）の中から呼び出しを重ねる再帰は、このツールでは Python 本体より浅い所で止まります）')
      : e;
    throw new ExecutionError(err, source, finalizePartialTrace(recorder.trace), ast, recorder.consoleLogs);
  }
  return { ast, trace: recorder.trace, consoleLogs: recorder.consoleLogs };
}

export class PyDebugger extends TraceDebugger {
  static nodeCategories = PY_NODE_CATEGORIES;

  /**
   * @param {string} source
   * @param {{maxSteps?: number, stdin?: string, lang?: 'ja'|'en'}} [options] lang：str(e) の言語（ADR-010）
   */
  constructor(source, options = {}) {
    const maxSteps = options.maxSteps ?? 100_000;
    const { ast, trace, consoleLogs } = runPython(source, { maxSteps, stdin: options.stdin ?? '', lang: options.lang, trackWrites: options.trackWrites ?? true });
    super({ source, trace, ast, consoleLogs, maxSteps });
  }

  /**
   * 「人」の単位の停止点。ジェネレーター（流れ）のあるトレースでは、共通コアの計算に、流れごとに取り出したイベントの列で
   * 計算したものと、ジェネレーターが yield で止まる直前を足す（ADR-018）。
   * 共通コアの計算は、enter と対の exit の間のイベントを 1 つの流れのものとして見るので、ほかの流れのイベントがはさまると
   * 止まる所が抜ける（まだ終わっていないジェネレーターの while の条件、yield の式文）
   */
  _getHumanIndices() {
    if (this._humanIndices) return this._humanIndices;
    const trace = this.trace;
    if (!trace.some(ev => ev.flow != null)) return super._getHumanIndices();
    // 全体の計算は、関数の呼び出し（ジェネレーターを動かす next() など）の停止点のため。ループの条件は、ループの範囲の
    // 同じ深さの exit を拾うので、ほかの流れのイベントがはさまると、その流れの式（main の print(v) など）にも止まる。
    // そこでループは全体の計算から外し、流れごとの計算に任せる（台帳 XR-040。JSInterpreter の feature/js-lezer と同じ）
    const cat = this.nodeCategories;
    const set = humanIndicesOf(trace, { ...cat, condLoop: [], forLoop: [] });
    this._humanIndices = set;
    const byFlow = new Map();   // 流れ → その流れのイベントのトレースでの位置
    trace.forEach((ev, i) => {
      const f = ev.flow ?? 1;
      if (!byFlow.has(f)) byFlow.set(f, []);
      byFlow.get(f).push(i);
    });
    for (const idx of byFlow.values()) {
      const local = new Map(idx.map((g, l) => [g, l]));
      // 対のイベントがこの流れにない（まだ終わっていない）enter は、流れの終わりまで続くとする
      const sub = idx.map(g => ({ ...trace[g], matchIdx: local.get(trace[g].matchIdx) ?? -1 }));
      for (const ev of sub) if (ev.matchIdx === -1 && ev.phase === 'enter') ev.matchIdx = sub.length;
      // 深さは、この流れのイベントの入れ子で数え直す。ジェネレーターを再開した所の深さは再開した側（next() を呼んだ関数）で決まり、
      // 止まる前と違うことがある（台帳 XR-040）
      let open = 0;
      for (const ev of sub) ev.depth = ev.phase === 'enter' ? open++ : --open;
      const part = humanIndicesOf(sub, cat);
      for (const l of part) if (l < idx.length) set.add(idx[l]);
    }
    // ジェネレーターが yield で止まる（ほかの流れに切り替わる）直前。その前の停止点が同じ流れの同じ行なら（止まったままの
    // yield の式文の enter）、足さない
    let last = -1;
    for (let i = 0; i + 1 < trace.length; i++) {
      const ev = trace[i];
      if (ev.flow != null && ev.flow !== 1 && trace[i + 1].flow !== ev.flow) {
        const p = trace[last];
        if (!(p && p.flow === ev.flow && p.loc?.line === ev.loc?.line)) set.add(i);
      }
      if (set.has(i)) last = i;
    }
    return set;
  }
}

/** 共通コアの停止点の計算を、与えたトレースと分類で行う */
function humanIndicesOf(trace, nodeCategories) {
  return TraceDebugger.prototype._getHumanIndices.call({ trace, nodeCategories, _humanIndices: null });
}

// debugger-adapter.js が使う名前で公開する
export { PyDebugger as JSDebugger, ExecutionError };
