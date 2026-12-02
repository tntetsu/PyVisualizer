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
import { evaluate, createRecorder, PyScope, installInvoker } from './interpreter.js';
import { PyError, resetObjectKeys } from './values.js';
import { drive } from './trampoline.js';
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
}

// debugger-adapter.js が使う名前で公開する
export { PyDebugger as JSDebugger, ExecutionError };
