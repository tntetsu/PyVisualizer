/**
 * compare-tracking.mjs — 書き込みの追跡（ADR-016）のあり・なしで、全サンプル・tests/cases のトレースが同じかを比べる
 *
 *   node scripts/compare-tracking.mjs                 全部（約 12 分。深い再帰の題材が遅い）
 *   node scripts/compare-tracking.mjs a.py b.py       一部だけ
 *
 * イベントごとに、1 つのイベントの中の同一性の形まで比べる（tests/tools/trace-serialize.js）。評価器に書き換えの所を足したら、
 * noteHeapWrite() の知らせ忘れがないかをこれで確かめる（npm test は tests/write-tracking.test.js で一部だけ比べる）。
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runPython } from '../src/engine/py-debugger.js';
import { serializeEvent } from '../tests/tools/trace-serialize.js';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const files = process.argv.slice(2).length ? process.argv.slice(2).map(f => resolve(f)) : [
  ...readdirSync(join(ROOT, 'samples')).filter(f => f.endsWith('.py')).map(f => join(ROOT, 'samples', f)),
  ...readdirSync(join(ROOT, 'tests/cases')).filter(f => f.endsWith('.py')).map(f => join(ROOT, 'tests/cases', f)),
];
const run = (src, stdin, trackWrites) => { try { return runPython(src, { stdin, trackWrites }).trace; } catch (e) { return e.partialTrace ?? []; } };
let bad = 0, events = 0;
for (const f of files) {
  const src = readFileSync(f, 'utf8');
  const sf = f.replace(/\.py$/, '.stdin');
  const stdin = existsSync(sf) ? readFileSync(sf, 'utf8') : '';
  const a = run(src, stdin, false), b = run(src, stdin, true);
  events += a.length;
  const i = a.findIndex((e, j) => serializeEvent(e) !== serializeEvent(b[j]));
  if (i >= 0 || a.length !== b.length) {
    bad++;
    console.log(`✗ ${f.slice(ROOT.length + 1)}：イベント ${i}（${a[i]?.phase} ${a[i]?.nodeType} ${a[i]?.loc?.line} 行目）から違う`);
  }
}
console.log(bad ? `${files.length} 本のうち ${bad} 本が違う（noteHeapWrite() の知らせ忘れ）` : `${files.length} 本・${events} イベントがすべて同じ`);
process.exit(bad ? 1 : 0);
