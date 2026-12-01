/**
 * run.mjs — Python のファイルを PyVisualizer のエンジンで実行し、出力を表示する（確認用。JavaVisualizer の同名の道具の写し）
 *
 *   node scripts/run.mjs program.py [入力のファイル] [--en]   # 入力のファイルは input() が読む（画面の入力欄の内容）
 *
 * 標準出力にプログラムの出力、標準エラーに例外とトレースの長さを出す。
 * 例外で終わったときは、CPython の最後の行と同じ形（型: メッセージ）を標準エラーに出す。--en で英語のメッセージ（ADR-010）。
 * 入力のファイルを省いても、program.py と同じ名前の program.stdin があれば読む（tests/oracle.test.js と同じ）。
 */
import { runPython } from '../src/engine/py-debugger.js';
import { messageToEnglish } from '../src/engine/messages-en.js';
import { joinConsoleLines } from 'js-interpreter/core';
import { existsSync, readFileSync } from 'node:fs';

const args = process.argv.slice(2).filter(a => a !== '--en');
const lang = process.argv.includes('--en') ? 'en' : 'ja';
if (!args[0]) {
  console.error('使い方：node scripts/run.mjs program.py [入力のファイル] [--en]');
  process.exit(2);
}
const lines = (logs) => joinConsoleLines(logs).map(l => l.text);
const src = readFileSync(args[0], 'utf8');
const stdinFile = args[1] ?? args[0].replace(/\.py$/, '.stdin');
const stdin = existsSync(stdinFile) && stdinFile !== args[0] ? readFileSync(stdinFile, 'utf8') : '';
try {
  const { trace, consoleLogs } = runPython(src, { maxSteps: 2_000_000, stdin, lang });
  for (const l of lines(consoleLogs)) process.stdout.write(l + '\n');
  console.error(`[trace ${trace.length}]`);
} catch (e) {
  if (e.partialConsoleLogs) for (const l of lines(e.partialConsoleLogs)) process.stdout.write(l + '\n');
  console.error(lang === 'en' ? (messageToEnglish(e.message) ?? e.message) : e.message);
  process.exitCode = 1;
}
