/**
 * write-tracking.test.js — 書き込みの追跡（ADR-016。GoVisualizer の tests/engine.test.js の「書き込みの追跡」の写し）
 *
 * 追跡すると、外側のフレームの写しは前のイベントのものを使い回す。評価器が中身の書き換えを知らせ忘れると（noteHeapWrite()）、
 * 外側のフレームが古い値のまま表示される（落ちないので気づきにくい）。追跡あり・なしのトレースを、同一性の形まで比べて確かめる。
 * 全サンプル・全テストケースの比較は node scripts/compare-tracking.mjs（約 30 秒）。ここでは、書き換えの形を集めたプログラムと、
 * クラス・リストを多く使うサンプルだけを比べる。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Scope } from 'js-interpreter/core';
import { runPython } from '../src/engine/py-debugger.js';
import { PyScope } from '../src/engine/interpreter.js';
import { TrackingRecorder } from '../src/engine/write-tracking.js';
import { serializeEvent } from './tools/trace-serialize.js';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const same = (src, label) => {
  const a = runPython(src, { trackWrites: false }).trace;
  const b = runPython(src).trace;
  assert.equal(b.length, a.length, `${label}：イベントの数`);
  a.forEach((e, i) => assert.equal(serializeEvent(b[i]), serializeEvent(e), `${label}：イベント ${i}（${e.phase} ${e.nodeType} ${e.loc.line} 行目）`));
};

test('ADR-016：内側の呼び出しが外側のフレームの list・dict・set・インスタンス・deque・Counter・イテレーター・nonlocal を書き換えても、追跡あり・なしのトレースが同じ', () => {
  same(read('tests/cases/write_tracking_inner.py'), 'write_tracking_inner.py');
});

test('ADR-016：クラス・リスト・再帰を使うサンプルでも、追跡あり・なしのトレースが同じ', () => {
  for (const id of ['14_binary_tree', '19_linked_list', '24_class_inheritance', '05_bubble_sort']) same(read(`samples/${id}.py`), id);
});

test('ADR-016：深い再帰でも、外側のフレームを毎回は写さない（記録の時間が深さの 2 乗にならない）', () => {
  const src = 'def total(n):\n    if n == 0:\n        return 0\n    return n + total(n - 1)\n\n\nprint(total(300))\n';
  const orig = Scope.prototype.snapshotFrom;
  let calls = 0;
  Scope.prototype.snapshotFrom = function (...a) { calls++; return orig.apply(this, a); };
  try {
    const { trace } = runPython(src);
    // 追跡しなければ、イベント × 深さ（約 120 万回）。追跡すれば、イベントごとに一番内側の 1〜2 回
    assert.ok(calls < trace.length * 3, `フレームを写した回数 ${calls}（イベント ${trace.length}）`);
  } finally { Scope.prototype.snapshotFrom = orig; }
});

test('ADR-016：1 つのイベントの間に書き込んだスコープが多すぎたら、全部のフレームを写し直す', () => {
  const rec = new TrackingRecorder(0);
  const g = new PyScope(null, 'global');
  let outer = g;
  const ev = (env) => rec.record({ type: 'E', loc: { line: 1, column: 1 } }, env, 0, 0, () => 0);
  for (let i = 0; i < 5; i++) {
    const f = new PyScope(g, 'function');
    f.bindings.set('n', i);
    rec.record({ type: 'Call', loc: { line: 1, column: 1 } }, outer, 0, i, () => { rec.pushFrame({ name: 'f' }, f); return 0; });
    outer = f;
  }
  ev(outer); ev(outer);
  const orig = Scope.prototype.snapshotFrom;
  let calls = 0;
  Scope.prototype.snapshotFrom = function (...a) { calls++; return orig.apply(this, a); };
  try {
    ev(outer);
    assert.equal(calls, 2, '書き込みがなければ、一番内側だけ（enter と exit で 2 回）');
    calls = 0;
    for (let i = 0; i < 70; i++) new PyScope(g, 'function').bindings.set('x', i);   // どのフレームでもないスコープへの書き込みが 70 個
    ev(outer);
    assert.equal(calls, 5 + 1, '多すぎたら、enter で全部のフレームを写し直す（exit は一番内側だけ）');
  } finally { Scope.prototype.snapshotFrom = orig; }
});
