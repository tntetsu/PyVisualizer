/**
 * py-interpreter.js — インタープリター単体の配布物（py-interpreter）の入口（ADR-019）
 *
 * ここから export するものだけを約束する（docs/library.md）。エンジンの内部（runPython・PyDebugger・値のクラス）は
 * 直接は公開しない。画面（PyVisualizer）は今までどおりエンジンを直接使う。
 *
 *   import { run, createDebugger, toJSON } from 'https://tntetsu.github.io/PyVisualizer/lib/py-interpreter-0.1.25.js';
 *   const result = run('x = 1 + 2\nprint(x)\n');
 *   result.status   // 'ok'
 *   result.output   // ['3']
 *   result.trace    // 式の評価の単位のイベントの配列
 *
 * scripts/build-lib.mjs が、共通コアと @lezer/python を中に含めた 1 つの ES モジュールにする。
 */
import { ExecutionError, joinConsoleLines } from 'js-interpreter/core';
import { runPython, PyDebugger } from '../engine/py-debugger.js';
import { PySyntaxError } from '../engine/parse.js';
import { bodyToEnglish } from '../engine/messages-en.js';
import { createEncoder } from './to-json.js';
import { VERSION } from './version.js';

export { VERSION };
export { toJSON, repr, typeName } from './to-json.js';

/* global __PY_INTERPRETER_BUILD__ */
/**
 * 作ったときの情報。配布物では scripts/build-lib.mjs が埋める（共通コアのタグ・コミット、PyVisualizer のコミット）。
 * ソースから直接使ったときは source: true
 */
export const BUILD = Object.freeze(typeof __PY_INTERPRETER_BUILD__ !== 'undefined'
  ? __PY_INTERPRETER_BUILD__
  : { version: VERSION, core: null, coreCommit: null, commit: null, source: true });

/** エンジンの実行時の例外の文面「型: 本文（3行目）」「型（3行目）」 */
const RUNTIME_MESSAGE = /^([A-Za-z_][\w.]*)(?:: ([\s\S]*?))?(?:（\d+行目）)?$/;
const MAX_STEPS_MESSAGE = /^\[MaxSteps\]/;

/**
 * @typedef {Object} RunResult
 * @property {'ok'|'syntax-error'|'runtime-error'|'step-limit'|'internal-error'} status
 * @property {string} source
 * @property {Object[]} trace         イベントの配列（エラーのときは止まるまで）
 * @property {string[]} output        出力の行
 * @property {{atIndex: number, text: string, eol: boolean}[]} consoleLogs  出力の断片（atIndex は出力したイベントの位置）
 * @property {{type: string|null, message: string, line: number|null, column: number|null}|null} error
 */

/**
 * Python のプログラムを最後まで（またはエラーで止まるまで）実行し、トレースを返す。Python のエラーでは投げない。
 * @param {string} source
 * @param {{maxSteps?: number, stdin?: string, lang?: 'en'|'ja'}} [options]
 *   maxSteps：記録するイベントの数の上限（既定 100,000）。stdin：input() が 1 行ずつ読む文字列。
 *   lang：エラーメッセージの言語（既定 'en'。CPython と同じ文面。'ja' は初学者向けの日本語の説明）
 * @returns {RunResult}
 */
export function run(source, { maxSteps = 100_000, stdin = '', lang = 'en' } = {}) {
  if (typeof source !== 'string') throw new TypeError('run(source): source must be a string');
  if (lang !== 'en' && lang !== 'ja') throw new TypeError("run(source, { lang }): lang must be 'en' or 'ja'");
  const result = (status, trace, consoleLogs, error) => ({
    status, source, trace, output: joinConsoleLines(consoleLogs).map(l => l.text), consoleLogs, error,
  });
  let r;
  try {
    r = runPython(source, { maxSteps, stdin, lang });
  } catch (e) {
    if (e instanceof PySyntaxError) {
      const { body } = e;   // まだ対応していない構文は、種類が NotImplemented（ADR-051）
      return result('syntax-error', [], [], {
        type: e.pyType, message: lang === 'en' ? bodyToEnglish(null, body) : body, line: e.line, column: e.column,
      });
    }
    if (!(e instanceof ExecutionError)) {
      return result('internal-error', [], [], { type: null, message: String(e?.message ?? e), line: null, column: null });
    }
    const cause = e.cause;
    const trace = e.partialTrace ?? [];
    const logs = e.partialConsoleLogs ?? [];
    if (cause instanceof RangeError && MAX_STEPS_MESSAGE.test(cause.message)) {
      const message = lang === 'en'
        ? `Execution stopped: exceeded the maximum of ${maxSteps.toLocaleString('en-US')} steps`
        : e.message;
      return result('step-limit', trace, logs, { type: null, message, line: null, column: null });
    }
    const m = cause?.pyType ? e.message.match(RUNTIME_MESSAGE) : null;
    if (!m) {
      return result('internal-error', trace, logs, { type: null, message: e.message, line: null, column: null });
    }
    const type = cause.pyType;
    const body = cause.pyMessage ?? m[2] ?? '';
    return result('runtime-error', trace, logs, {
      type, message: lang === 'en' ? bodyToEnglish(type, body) : body, line: cause.loc?.line ?? null, column: cause.loc?.column ?? null,
    });
  }
  return result('ok', r.trace, r.consoleLogs, null);
}

/**
 * run() の結果から、ステップ実行の道具を作る（エラーで止まったトレースでも作れる）。
 * 約束する操作：stepIn・stepOver・stepOut・stepBack・humanStep・humanStepBack・continue(breakpoints)・getCurrentEvent・
 * getVariables・getCallStack・getConsoleOutput・isDone、読むだけの cursor・trace（docs/library.md）
 * @param {RunResult} result
 */
export function createDebugger(result) {
  if (!result || !Array.isArray(result.trace)) throw new TypeError('createDebugger(result): pass the result of run()');
  return PyDebugger.fromTrace(result.source, result.trace, null, result.consoleLogs ?? []);
}

/**
 * トレース全体を JSON にできる形にする（学習ログに保存する用）。値は toJSON の形。
 * 同じイベントの中で同じオブジェクトを指す所は id と ref でそろえる（イベントをまたいだ同一性は書かない）
 * @param {Object[]} trace
 * @param {{env?: boolean}} [options] env：false で各イベントの変数（env）を省く（既定 true）
 * @returns {Object[]}
 */
export function traceToJSON(trace, { env = true } = {}) {
  return trace.map((ev) => {
    const hasValue = ev.phase === 'exit' && ev.value !== undefined;
    const envs = env ? ev.env ?? [] : [];
    const encode = createEncoder([...envs.flatMap(s => Object.values(s)), ...ev.callStack.flatMap(f => f.args ?? []), ...(hasValue ? [ev.value] : [])]);
    const out = {
      phase: ev.phase,
      nodeType: ev.nodeType,
      loc: ev.loc,
      end: ev.end ?? null,
      depth: ev.depth,
      callDepth: ev.callDepth,
      callStack: ev.callStack.map(f => ({ name: f.name, loc: f.loc ?? null, callId: f.callId ?? null, args: (f.args ?? []).map(encode) })),
      matchIdx: ev.matchIdx,
    };
    if (env) out.env = envs.map(s => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, encode(v)])));
    if (hasValue) out.value = encode(ev.value);
    if (ev.flow != null) out.flow = ev.flow;
    return out;
  });
}
