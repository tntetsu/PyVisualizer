/**
 * run.mjs — Python のファイルを実行し、出力を表示する。インタープリター単体の CLI（py-interpreter-cli.mjs）の元（ADR-019）
 *
 *   node scripts/run.mjs program.py [入力のファイル] [--lang en|ja] [--max-steps N] [--trace out.json] [--no-env]
 *
 * 公開用の層（src/lib/py-interpreter.js）の run() を使う。scripts/build-lib.mjs が、ライブラリを中に含めた 1 ファイルにする。
 * - 標準出力にプログラムの出力、標準エラーにエラーとイベントの数を出す。エラーのときは CPython の最後の行と同じ形（型: メッセージ）
 * - 入力のファイルは input() が読む。省いても program.py と同じ名前の program.stdin があれば読む（tests/oracle.test.js と同じ）
 * - --lang：エラーメッセージの言語（既定 en。ja は初学者向けの日本語の説明）。--en は --lang en と同じ（前からの書き方）
 * - --max-steps：記録するイベントの数の上限（既定 2,000,000）
 * - --trace：トレースを JSON（traceToJSON の形）でファイルに書く。--no-env で各イベントの変数を省く
 * - 終了コード：0 正常、1 Python のエラー・上限、2 使い方の誤り
 */
import { run, traceToJSON, VERSION } from '../src/lib/py-interpreter.js';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const USAGE = 'usage: py-interpreter program.py [stdin-file] [--lang en|ja] [--max-steps N] [--trace out.json] [--no-env]';

/**
 * 引数を読む
 * @param {string[]} argv
 */
function parseArgs(argv) {
  const opts = { lang: 'en', maxSteps: 2_000_000, trace: null, env: true, files: [], version: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--en') opts.lang = 'en';
    else if (a === '--lang') opts.lang = argv[++i];
    else if (a === '--max-steps') opts.maxSteps = Number(argv[++i]);
    else if (a === '--trace') opts.trace = argv[++i];
    else if (a === '--no-env') opts.env = false;
    else if (a === '--version') opts.version = true;
    else if (a.startsWith('--')) return { error: `unknown option: ${a}` };
    else opts.files.push(a);
  }
  if (opts.version) return opts;
  if (!opts.files[0]) return { error: 'no program file' };
  if (!['en', 'ja'].includes(opts.lang)) return { error: `--lang must be en or ja: ${opts.lang}` };
  if (!Number.isInteger(opts.maxSteps) || opts.maxSteps <= 0) return { error: '--max-steps must be a positive integer' };
  if (opts.trace === undefined) return { error: '--trace needs a file name' };
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.error) {
    console.error(`${opts.error}\n${USAGE}`);
    process.exit(2);
  }
  if (opts.version) {
    console.log(VERSION);
    return;
  }
  const [file, stdinArg] = opts.files;
  if (!existsSync(file)) {
    console.error(`no such file: ${file}\n${USAGE}`);
    process.exit(2);
  }
  const src = readFileSync(file, 'utf8');
  const stdinFile = stdinArg ?? file.replace(/\.py$/, '.stdin');
  const stdin = existsSync(stdinFile) && stdinFile !== file ? readFileSync(stdinFile, 'utf8') : '';
  const r = run(src, { maxSteps: opts.maxSteps, stdin, lang: opts.lang });
  for (const l of r.output) process.stdout.write(l + '\n');
  if (opts.trace) writeFileSync(opts.trace, JSON.stringify({ version: VERSION, status: r.status, output: r.output, error: r.error, trace: traceToJSON(r.trace, { env: opts.env }) }));
  if (r.error) {
    const e = r.error;
    console.error(e.type ? `${e.type}${e.message ? `: ${e.message}` : ''}${e.line ? (opts.lang === 'ja' ? `（${e.line}行目）` : ` (line ${e.line})`) : ''}` : e.message);
  }
  console.error(`[trace ${r.trace.length}]`);
  if (r.status !== 'ok') process.exitCode = 1;
}

main();
