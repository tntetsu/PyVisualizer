/**
 * format.test.js — 書式指定（f 文字列・format()・str.format の {:spec}）を CPython の format() と比べる（ADR-011）
 *
 * 値 × 書式指定の組み合わせを CPython（python3）で format() し、PyVisualizer の formatValue() と一致することを確かめる。
 * CPython がエラーにする組み合わせは、例外の種類と英語の文面まで比べる（ADR-043）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { formatValue } from '../src/engine/builtins.js';
import { makeFloat, repr } from '../src/engine/values.js';
import { bodyToEnglish } from '../src/engine/messages-en.js';

const VALUES = ['0', '7', '-7', '42', '255', '1234567', '3.14159', '-2.5', '0.000123', '123456789.0', '1e20', '0.5',
  '100.0', '2.675', '1e-5', 'True', "'ab'", "'hello'", '-0.0001', "float('-inf')", 'None', '[1, 2]'];
const SPECS = ['', '5', '<5', '^6', '>6', '05', '+', '+.2f', '.2f', '.0f', '.3', '.2e', 'E', 'g', '.3g', 'G', '%', '.1%',
  ',', ',.2f', '_', '08b', '#x', '#o', 'X', '#X', 'c', 'd', 'n', 's', '.2s', '*^9', '=+8', '08.3f', ' d', 'x<6', ',d',
  'b', 'o', '10.4', 'e', '.10g', '#.3g', '.1f', '5.1f', '.2', '_x', '#b',
  // そろえ方を書いて埋める文字を書かないとき、幅の前の 0 は「0 で埋める」（台帳 XR-081）
  '>05', '<05', '^05', '>05b', '<05d', '>09.2f', '^+07', '>07,', '<08x', '=05', '09,', '010_b',
  // エラーになる形（ADR-043）
  'z', 'z.2f', 'z.0e', '+c', '#c', ',c', ',x', ',n', ',s', 'q', '  8', '=5', '#', '+s', 'zd', '.2d', '=^5'];

const PY = `
import json, sys
vals = [${VALUES.join(', ')}]
specs = json.loads(sys.argv[1])
out = []
for v in vals:
    for sp in specs:
        try:
            r = format(v, sp)
        except Exception as e:
            r = {'error': f'{type(e).__name__}: {e}'}
        out.append(r)
print(json.dumps(out))
`;

/** CPython の値の書き方 → PyVisualizer の値 */
const toValue = (s) => (s === 'True' ? true : s === 'None' ? null : s === '[1, 2]' ? [1, 2]
  : s === "float('-inf')" ? makeFloat(-Infinity) : s.startsWith("'") ? s.slice(1, -1)
  : /[.e]/.test(s) ? makeFloat(Number(s)) : Number(s));

test('書式指定が CPython の format() と一致する', () => {
  const expected = JSON.parse(execFileSync('python3', ['-I', '-c', PY, JSON.stringify(SPECS)], { encoding: 'utf8' }));
  const mismatches = [];
  let k = 0;
  for (const v of VALUES) {
    for (const spec of SPECS) {
      const want = expected[k++];
      let got;
      try { got = formatValue(toValue(v), spec, null); } catch (e) {
        got = e.pyType ? { error: `${e.pyType}: ${bodyToEnglish(e.pyType, e.pyMessage)}` } : { error: String(e) };
      }
      if (JSON.stringify(got) !== JSON.stringify(want)) mismatches.push(`format(${v}, ${JSON.stringify(spec)})：CPython ${JSON.stringify(want)}、PyVisualizer ${JSON.stringify(got)}`);
    }
  }
  assert.deepEqual(mismatches, []);
});

test('小数の repr が CPython と一致する（指数が -4 未満か 16 以上なら指数表記）', () => {
  const xs = ['1e16', '1e20', '1.5e20', '1e-4', '1e-5', '0.000123', '1.23e-7', '123456789.0', '1e15', '0.1', '-2.5', '12345678901234567890.0'];
  const want = JSON.parse(execFileSync('python3', ['-I', '-c', `import json; print(json.dumps([repr(x) for x in [${xs.join(', ')}]]))`], { encoding: 'utf8' }));
  assert.deepEqual(xs.map(x => repr(makeFloat(Number(x)))), want);
});
