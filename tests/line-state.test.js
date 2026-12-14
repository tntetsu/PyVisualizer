/**
 * line-state.test.js — 変数の状態の変化の列を CPython と比べる（docs/development-plan.md 4.3 節の後半）
 *
 * CPython 側（tests/tools/trace_states.py）は、各行の実行前と関数を抜けるときに、そのフレームの変数の
 * repr を取り、前回から変わったものを「関数名:変数名=repr」として順に記録する。
 * PyDebugger 側は、トレースのうち同じ時点に当たるイベント（各文の enter、for の各回のループ変数への代入
 * （LoopBinding）の enter、関数を抜ける直前のイベント）で同じように記録する。呼び出しはフレームの callId で区別する。チェックする時点の細かさが少し違っても、各文の効果は次の文の前に確かめられるので、
 * 変化の列は一致する（1 行に複数の文を書いた場合は一致しないので、テストのプログラムでは書かない）。
 * 内包表記の中ではどちらもチェックしない（CPython 3.12 は内包表記を呼び出し元のフレームの中で実行するため、
 * 途中の変数が一時的に見える。PEP 709）。集合は要素を並べ替えて比べる（CPython の集合の順序はハッシュ値で決まる）。
 * 例外は型だけを比べる（エンジンが投げた例外のメッセージは日本語で、CPython と違う。ADR-006）。
 *
 * 出力の比較（oracle.test.js）では見えない、途中の変数の値の誤りを見つけるためのテスト。
 * 例外で終わるプログラムは、例外の直前の変化の扱いが両者で異なるので対象外。
 *
 * スレッド（ADR-048）：main 以外のスレッドの変化には「スレッドの名前|」を付け、スレッドごとの列を比べる（スレッドの間の順は、
 * 切り替える所が本物と違うので比べない）。スレッドを使うプログラムでは、モジュールの変数を比べない（tools/trace_states.py と同じ）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PyDebugger } from '../src/engine/py-debugger.js';
import { parse } from '../src/engine/parse.js';
import { repr, isSet, isTuple, isDict } from '../src/engine/values.js';
import { isException, isInstance, isClass } from '../src/engine/objects.js';

const ROOT = new URL('..', import.meta.url).pathname;
const files = [
  ...readdirSync(join(ROOT, 'samples')).map(f => join(ROOT, 'samples', f)),
  // error_（例外で終わる）・output_（出力だけを比べる）で始まるテストケースは対象外
  ...readdirSync(join(ROOT, 'tests/cases')).filter(f => !f.startsWith('error_') && !f.startsWith('output_')).map(f => join(ROOT, 'tests/cases', f)),
].filter(f => f.endsWith('.py'));

/** CPython の line イベントに当たる文 */
const STATEMENTS = new Set([
  'ExpressionStatement', 'IfStatement', 'WhileStatement', 'ForOfStatement', 'ReturnStatement',
  'FunctionDeclaration', 'BreakStatement', 'ContinueStatement', 'EmptyStatement', 'DeleteStatement',
  'TryStatement', 'RaiseStatement', 'AssertStatement', 'ClassDeclaration',
  'WithStatement', 'DecoratedStatement', 'MatchStatement', 'ImportStatement', 'ImportFromStatement',
]);

// typing.Any は、CPython 3.12 ではクラス（class Any(metaclass=_AnyMeta)）なので、CPython 側の道具はクラスとして数えない（ADR-022）。
// singledispatch の値は CPython では関数（FunctionType）なので、写しの型の名前が function のものも関数として数える（ADR-030）
const isFunctionValue = (v) => v && (v.__type__ === 'JSFunction' || typeof v === 'function' || isClass(v) || v.constructor?.name === 'PyModule'
  || (v.__type__ === 'PySnapshot' && (v.text === 'typing.Any' || v.pyTypeName === 'function')));

/** repr と同じだが、集合は要素の repr を並べ替えて出す（tools/trace_states.py の srepr と同じ規則） */
function srepr(v) {
  if (isException(v)) return `<${v.cls.name}>`;   // エンジンが投げた例外のメッセージは日本語なので、型だけを比べる
  if (isInstance(v) && v.cls.builtin) return repr(v);
  if (isInstance(v) && v.cls.enumMembers) return repr(v);   // 列挙型のメンバー（tools/trace_states.py と同じ。ADR-021）   // date・timedelta など（CPython 側も __dict__ がないので repr。ADR-013）
  if (Array.isArray(v) && v.__pydeque__) return repr(v);   // deque（CPython 側は list ではないので repr）
  // asyncio の Queue・Lock・Event は、待っているタスクの数を除く（見る時点が違うため。tools/trace_states.py の drop_waiters と同じ。ADR-020）
  if (v?.__type__ === 'PySnapshot') return repr(v).replace(/, waiters:\d+| _(?:getters|putters)\[\d+\]/g, '');
  if (isInstance(v)) {   // ユーザーの __repr__ を呼ばずに属性から作る（tools/trace_states.py と同じ形）
    return `<${v.cls.name} {${Object.entries(v.attrs).map(([k, x]) => `${repr(k)}: ${srepr(x)}`).join(', ')}}>`;
  }
  if (isSet(v)) return v.length ? `{${v.map(srepr).sort().join(', ')}}` : 'set()';
  if (isTuple(v)) return v.length === 1 ? `(${srepr(v[0])},)` : `(${v.map(srepr).join(', ')})`;
  if (Array.isArray(v)) return `[${v.map(srepr).join(', ')}]`;
  if (isDict(v)) return `{${v.keys.map((k, i) => `${srepr(k)}: ${srepr(v.values[i])}`).join(', ')}}`;
  return repr(v);
}

/** イベントがどの呼び出しのフレームに属するか（モジュールは 0） */
const frameKey = (ev) => (ev.callDepth === 0 ? 0 : ev.callStack[ev.callStack.length - 1].callId);

/**
 * ジェネレーター式の中（最初の for の反復できる物は外側で評価するので除く）の範囲。
 * 別の関数に渡したジェネレーター式は、進めている関数のフレームの中で記録される（ADR-018）が、CPython 側は <genexpr> のフレームを見ないので飛ばす
 */
function genexpRegions(source) {
  const out = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === 'GeneratorExpression') out.push([n.range, n.generators[0].iter.range]);
    for (const [k, v] of Object.entries(n)) if (k !== 'loc' && k !== 'end' && k !== 'range') walk(v);
  };
  walk(parse(source));
  return out;
}

/** PyDebugger のトレースから、変数の状態の変化の列を作る */
export function stateChanges(trace, source = null) {
  const regions = source ? genexpRegions(source) : [];
  const usesThreads = !!source && /^\s*(?:import\s+(?:threading|concurrent\.futures)\b|from\s+(?:threading|concurrent\.futures)\s+import\b)/m.test(source);
  /** イベントのスレッドの前置き（main は空） */
  const threadPrefix = (ev) => {
    const f = ev.flows?.find(x => x.id === ev.flow);
    return f?.kind === 'thread' ? `${f.name}|` : '';
  };
  const lineStarts = source ? [0, ...[...source.matchAll(/\n/g)].map(m => m.index + 1)] : [];
  const inGenexp = (ev) => {
    if (!regions.length || !ev.loc) return false;
    const at = lineStarts[ev.loc.line - 1] + ev.loc.column - 1;
    const within = ([a, b]) => at >= a && at < b;
    return regions.some(([all, first]) => within(all) && !within(first));
  };
  const changes = [];
  const prev = new Map();   // frameKey → そのフレームの前回のスナップショット（{ 名前: repr }）
  const baseLen = new Map(); // frameKey → そのフレームの最初のイベントのスコープの深さ（env.length）
  for (let i = 0; i < trace.length; i++) {
    const ev = trace[i];
    const key = frameKey(ev);
    if (!prev.has(key)) { prev.set(key, {}); baseLen.set(key, ev.env.length); }
    // 内包表記の中（フレームのスコープより深いスコープ）ではチェックしない（CPython 側も内包表記の繰り返しではチェックしない）
    if (ev.env.length > baseLen.get(key) || inGenexp(ev)) continue;
    const next = trace[i + 1];
    const leaving = !next || next.callDepth < ev.callDepth
      || (next.callDepth === ev.callDepth && frameKey(next) !== key)   // 関数（またはプログラム）を抜ける直前
      // 流れが切り替わる直前（ジェネレーターが yield で止まる・終わる。呼んだ側が next() や for で再開する。ADR-018。
      // CPython は for の行の line イベントで、次の値を取り出す前に状態を見る）
      || next.flow !== ev.flow
      // for の本体を終えて、次の値の取り出しで関数を呼ぶ直前（遅延の map・filter。CPython は for の行の line イベントで、取り出す前に状態を見る。ADR-018）
      || (next.callDepth > ev.callDepth && ev.phase === 'exit' && ev.nodeType === 'BlockStatement');
    const checkpoint = leaving
      || (ev.phase === 'enter' && (STATEMENTS.has(ev.nodeType) || ev.nodeType === 'LoopBinding'));
    if (!checkpoint) continue;
    const frameName = ev.callDepth === 0 ? '<module>' : ev.callStack[ev.callStack.length - 1].name;
    const cur = {};
    if (!(usesThreads && ev.callDepth === 0)) {
      for (const [k, v] of Object.entries(ev.env[0] ?? {})) {
        if (!k.startsWith('__') && !isFunctionValue(v)) cur[k] = srepr(v);
      }
    }
    const old = prev.get(key);
    for (const [k, v] of Object.entries(cur)) {
      if (old[k] !== v) changes.push(`${threadPrefix(ev)}${frameName}:${k}=${v}`);
    }
    prev.set(key, cur);
  }
  return changes;
}

for (const file of files) {
  test(`変数の状態の変化: ${file.slice(ROOT.length)}`, () => {
    const stdinFile = file.replace(/\.py$/, '.stdin');
    const stdin = existsSync(stdinFile) ? readFileSync(stdinFile, 'utf8') : '';
    const expected = JSON.parse(execFileSync('python3', ['-I', join(ROOT, 'tests/tools/trace_states.py'), file], { encoding: 'utf8', input: stdin }));
    assert.equal(expected.error, null);
    const dbg = new PyDebugger(readFileSync(file, 'utf8'), { maxSteps: 2_000_000, stdin });
    // スレッドごとに分けて比べる（スレッドを使わないプログラムは、1 つの列のまま）
    const byThread = (cs) => {
      const out = {};
      for (const c of cs) (out[c.match(/^([^:|]*\|)?/)[1] ?? ''] ??= []).push(c);
      return out;
    };
    assert.deepEqual(byThread(stateChanges(dbg.trace, readFileSync(file, 'utf8'))), byThread(expected.changes));
  });
}
