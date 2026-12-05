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
import { TraceDebugger, ExecutionError, finalizePartialTrace, drive } from 'js-interpreter/core';
import { parse } from './parse.js';
import { evaluate, createRecorder, PyScope, installInvoker } from './interpreter.js';
import { PyError, resetObjectKeys } from './values.js';
import { setRuntimeLang } from './messages-en.js';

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
  const recorder = createRecorder(maxSteps, { share: shareSnapshots, trackWrites });
  const env = new PyScope(null, 'global');
  // 末尾の改行は空の行として数えない（入力欄の最後で改行しても、余分な行にしない）
  const rt = { recorder, stdin: stdin === '' ? [] : stdin.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n') };
  installInvoker(rt);
  try {
    drive(evaluate(ast, env, rt, 0, 0));   // 評価器はジェネレーター（ADR-015）
  } catch (e) {
    // exit()・quit()（捕まえられなかった SystemExit）は、その時点で正常に終わる（ADR-011）
    if (e?.exc?.cls?.name === 'SystemExit') {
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
    const set = super._getHumanIndices();
    const trace = this.trace;
    if (!trace.some(ev => ev.flow != null)) return set;
    const byFlow = new Map();   // 流れ → その流れのイベントのトレースでの位置
    trace.forEach((ev, i) => {
      const f = ev.flow ?? 1;
      if (!byFlow.has(f)) byFlow.set(f, []);
      byFlow.get(f).push(i);
    });
    for (const idx of byFlow.values()) {
      const local = new Map(idx.map((g, l) => [g, l]));
      // 対のイベントがこの流れにない（まだ終わっていない）ものは、流れの終わりまで続くとする
      const sub = idx.map(g => ({ ...trace[g], matchIdx: trace[g].matchIdx >= 0 && local.has(trace[g].matchIdx) ? local.get(trace[g].matchIdx) : -1 }));
      const lastOpen = sub.length;
      for (const ev of sub) if (ev.matchIdx === -1 && ev.phase === 'enter') ev.matchIdx = lastOpen;
      const part = TraceDebugger.prototype._getHumanIndices.call({ trace: sub, nodeCategories: this.nodeCategories, _humanIndices: null });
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

// debugger-adapter.js が使う名前で公開する
export { PyDebugger as JSDebugger, ExecutionError };
