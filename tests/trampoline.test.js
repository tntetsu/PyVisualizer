/**
 * trampoline.test.js — 評価器の駆動役（トランポリン）と、評価器の書き換えの漏れ（ADR-015。CppVisualizer の同じ名前のテストの写し）
 *
 * 評価器（interpreter.js）の関数はジェネレーターで、子の評価は `yield 子(…)` で駆動役に渡す。
 * yield を付け忘れると、その呼び出しは黙って何もしない（del が消さないなど）ので、ソースを読んで確かめる。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drive } from '../src/engine/trampoline.js';
import { MAX_RECURSION } from '../src/engine/interpreter.js';

test('ADR-015：駆動役は、深い入れ子（10 万段）でも JS のスタックを使い切らない', () => {
  function* down(n) { return n === 0 ? 0 : 1 + (yield down(n - 1)); }
  assert.equal(drive(down(100000)), 100000);
});

test('ADR-015：子が投げた例外は、親の try・catch・finally に届く', () => {
  const log = [];
  function* child() { throw new Error('x'); }
  function* parent() {
    try { yield child(); } catch (e) { log.push(`catch ${e.message}`); } finally { log.push('finally'); }
    return 'done';
  }
  assert.equal(drive(parent()), 'done');
  assert.deepEqual(log, ['catch x', 'finally']);
  function* uncaught() { yield child(); }
  assert.throws(() => drive(uncaught()), /x/);
});

test('ADR-015：yield の付け忘れ（ジェネレーターを値として返す）・付け過ぎ（値を yield する）は止める', () => {
  function* child() { return 1; }
  function* forgot() { return child(); }
  assert.throws(() => drive(forgot()), /yield の付け忘れ/);
  function* extra() { yield 1; }
  assert.throws(() => drive(extra()), /ジェネレーターでない物を yield した/);
});

test('ADR-015：評価器の function* の関数を呼ぶ所には、どこも yield が付いている（付け忘れると、その呼び出しは黙って何もしない）', () => {
  const src = readFileSync(new URL('../src/engine/interpreter.js', import.meta.url), 'utf8')
    .split('\n').map(l => l.replace(/\/\/.*$/, '')).join('\n');   // 行の終わりのコメントは見ない
  const lines = src.split('\n');
  const names = [...src.matchAll(/function\* (\w+)\(/g)].map(m => m[1]);
  assert.ok(names.length > 12, `function* の関数が少なすぎる（${names.length}）`);
  const bad = [];
  for (const name of names) {
    for (const m of src.matchAll(new RegExp(`\\b${name}\\(`, 'g'))) {
      const before = src.slice(Math.max(0, m.index - 12), m.index);
      if (/(yield\*? |function\* |drive\()$/.test(before)) continue;
      // 式だけの矢印の関数（const ev = (n) => evaluate(…)）：ジェネレーターを返す。呼ぶ所に yield が要る（下で確かめる）
      if (/=> $/.test(before)) continue;
      // recorded(…) の最後の引数（記録の enter と exit ではさむ子のジェネレーター。recorded の中で yield する）
      const lineNo = src.slice(0, m.index).split('\n').length;
      const line = lines[lineNo - 1], prev = lines[lineNo - 2] ?? '';
      if (/yield recorded\(/.test(line) || (/yield recorded\(/.test(prev) && /,\s*$/.test(prev))) continue;
      bad.push(`${lineNo} 行目：${name}(`);
    }
  }
  // ジェネレーターを返す矢印の関数（ev）の呼び出しにも yield が要る。定義の行の後、次の「function」までの範囲を見る
  for (const m of src.matchAll(/const (\w+) = \([^)]*\) => (\w+)\(/g)) {
    const [, name, target] = m;
    if (!names.includes(target)) continue;
    const start = m.index + m[0].length;
    const ends = [src.indexOf('\nfunction', start), src.indexOf('\nexport function', start)].filter(i => i >= 0);
    const body = src.slice(start, ends.length ? Math.min(...ends) : src.length);
    for (const c of body.matchAll(new RegExp(`\\b${name}\\(`, 'g'))) {
      const before = body.slice(Math.max(0, c.index - 8), c.index);
      if (/yield $/.test(before)) continue;
      // 引数として渡すだけ（sliceBounds(p, ev)）は呼び出しでない
      bad.push(`${src.slice(0, start + c.index).split('\n').length} 行目：${name}(（ジェネレーターを返す矢印の関数）`);
    }
  }
  assert.deepEqual(bad, []);
});

test('ADR-015：呼び出しの深さの上限は CPython と同じ 1000 段', () => {
  assert.equal(MAX_RECURSION, 1000);
});
