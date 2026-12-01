/**
 * capture-js-dom.mjs — JSVisualizer（JS 版）の画面の状態を記録する（Phase 3 の回帰確認用）
 *
 * 指定した JSVisualizer の web/ を配信し、組み込みサンプルと記事の題材のすべてで、5 つのステップ位置（最初・「人」で 5 回・
 * 式で 3 回・「人」でさらに 15 回・最後）の全タブの表示（ビューの HTML・コード表示・ステップの表示・エラー表示・コンソール）を
 * JSON に保存する。main と作業ブランチのビルドで取った JSON を比べて、JS 版の見た目が変わっていないことを確かめる。
 *
 *   node scripts/capture-js-dom.mjs <JSVisualizer のディレクトリ> <出力 JSON> [--skip <題材>,...] [--only sample:bubbleSort,...]
 *   node scripts/capture-js-dom.mjs --compare <A.json> <B.json>
 *
 * 取り込み・正規化は scripts/lib/dom-capture.mjs（npm run test:dom と同じ。CppVisualizer の写し）。タブを切り替えたら、
 * 表示が 2 フレーム続けて変わらなくなるまで待ってから取り込む。以前は決まった時間（60 ms）だけ待っていたので、
 * 実行トレースの図のようにあとから描かれる表示を、取り込む時点によって含んだり含まなかったりした（台帳 XR-004）。
 * 図の座標・幅（px）は取り除いてから記録する（文字の幅で変わるので）。以前の形式（2026-11-30 より前）の JSON とは比べられない。
 *
 * 結果は 1 本ごとに出力 JSON に書き出す（途中で止めても、そこまでの結果が残る）。既定で除く題材：
 * - 12-list-bug.json：上限（50,000 ステップ）まで回る無限ループ。全タブの描画に非常に時間がかかる。
 *   JS の実行結果そのものは scripts/compare-js-core.mjs で比べている
 * - 06-power-nobase.json：止まらない再帰。ブラウザの JS のスタックがあふれた所で止まるので、止まるまでのステップ数が
 *   実行のたびに変わる（CppVisualizer の Cpp-HAR-015）
 * 配信のサーバーは、ポートがふさがっていたら次のポートを使う（台帳 XR-010）。
 */
import { chromium } from 'playwright';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { captureScenes, compareRecords } from './lib/dom-capture.mjs';
import { serveFree } from './lib/serve-free.mjs';

if (process.argv[2] === '--compare') {
  const a = JSON.parse(readFileSync(process.argv[3], 'utf8'));
  const b = JSON.parse(readFileSync(process.argv[4], 'utf8'));
  let changed = 0, total = 0;
  for (const label of new Set([...Object.keys(a), ...Object.keys(b)])) {
    total += Object.keys(b[label] ?? {}).length;
    const d = compareRecords(a[label] ?? {}, b[label] ?? {});
    if (d) { changed++; console.log(`✗ ${label}：${d} 件が違う`); }
  }
  console.log(`${total} 件を比較：${changed === 0 ? 'すべて一致' : `${changed} 本で不一致`}`);
  process.exit(changed === 0 ? 0 : 1);
}

const JSV = resolve(process.argv[2]);
const OUT = resolve(process.argv[3]);
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const SKIP = new Set(arg('--skip')?.split(',') ?? ['12-list-bug.json', '06-power-nobase.json']);
const ONLY = arg('--only') ? new Set(arg('--only').split(',')) : null;

// 配信のサーバー（esbuild）は、抜ける前に必ず止める（止めないとプロセスが残り、ポートとパイプを握る。Cpp-HAR-017）
const { ctx, port } = await serveFree({ servedir: join(JSV, 'web'), host: '127.0.0.1', port: Number(process.env.PORT ?? 8131) });
const base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch();

// 対象：組み込みサンプル（選択欄の値）と、記事の題材（?code=）
const articles = readdirSync(join(JSV, 'web/samples/articles')).filter(f => f.endsWith('.json') && !f.includes('.en.') && !SKIP.has(f)).sort();
const samples = await (async () => {
  const page = await browser.newPage();
  await page.goto(base, { waitUntil: 'networkidle' });
  const vals = await page.locator('#sample-select option').evaluateAll(os => os.filter(o => o.value && !o.disabled).map(o => o.value));
  await page.close();
  return vals;
})();
const targets = [
  ...samples.map(s => ({ label: `sample:${s}`, url: base, select: s })),
  ...articles.map(a => ({ label: `article:${a}`, url: `${base}?code=samples/articles/${a}`, select: null })),
].filter(t => !ONLY || ONLY.has(t.label));

const result = {};
let unsettled = 0;
for (const { label, url, select } of targets) {
  console.log(label);
  const r = await captureScenes(browser, url, { select });
  unsettled += r.unsettled;
  result[label] = r.record;
  writeFileSync(OUT, JSON.stringify(result));   // 1 本ごとに書き出す
}
writeFileSync(OUT, JSON.stringify(result));
if (unsettled) console.log(`（表示が落ち着かないまま取り込んだ場面：${unsettled}）`);
console.log(`${samples.length} サンプル・${articles.length} 記事（除外：${[...SKIP].join(', ')}）、${targets.length} 本を保存：${OUT}`);
await browser.close();
await ctx.dispose();
