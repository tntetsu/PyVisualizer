/**
 * oracle.test.js — CPython を正解とした比較テスト（docs/development-plan.md 4.3 節）
 *
 * samples/*.py と tests/cases/*.py を CPython（python3）と PyDebugger の両方で実行し、
 * 標準出力が一致すること、例外で終わるプログラムは例外の種類が一致することを確かめる。
 * さらに英語表示で実行し（ADR-010）、出力と例外のメッセージ（CPython の最後の行「型: メッセージ」）が一致することを確かめる。
 *
 * 標準エラーに書くもの（出力の level 'warn'）は、標準出力の比較から外す。スレッドの中の捕まえなかった例外（ADR-048）は、
 * CPython の標準エラーの「Exception in thread 名前:」と例外の最後の行の組を取り出して、別に比べる。
 * 名前に _anyorder を含むプログラムは、出力の行の順が本物では決まらない（スレッドの切り替え）ので、行を並べ替えて比べる。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { runPython } from '../src/engine/py-debugger.js';
import { joinConsoleLines } from 'js-interpreter/core';
import { messageToEnglish } from '../src/engine/messages-en.js';

/** 英語のメッセージが CPython と違うことを意図したもの（PyVisualizer 固有の案内を足している） */
const MESSAGE_DIFFERS = new Map([
  ['error_import_unknown.py', 'import できるモジュールの一覧を案内する'],
  ['error_input_eof.py', '画面の「入力」の欄に書くよう案内する'],
]);

const ROOT = new URL('..', import.meta.url).pathname;
const files = [
  ...readdirSync(join(ROOT, 'samples')).map(f => join(ROOT, 'samples', f)),
  ...readdirSync(join(ROOT, 'tests/cases')).map(f => join(ROOT, 'tests/cases', f)),
].filter(f => f.endsWith('.py'));

/** input() で読む行（program.py と同じ名前の program.stdin があれば、その内容） */
const stdinOf = (file) => (existsSync(file.replace(/\.py$/, '.stdin')) ? readFileSync(file.replace(/\.py$/, '.stdin'), 'utf8') : '');

/** CPython の標準エラーから、スレッドの中の例外の組（「Exception in thread 名前:」と最後の行）を取り出す */
function threadExceptions(stderr) {
  const out = [];
  const lines = stderr.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('Exception in thread ')) continue;
    let j = i + 1;
    while (j + 1 < lines.length && (lines[j + 1].startsWith(' ') || lines[j + 1].startsWith('Traceback'))) j++;
    out.push(lines[i], lines[j + 1] ?? '');
  }
  return out;
}

function runCPython(file) {
  const stdin = stdinOf(file);
  // input() は端末と同じく読んだ行を表示する形にそろえる（tools/run_echo.py）
  const args = stdin ? ['-I', join(ROOT, 'tests/tools/run_echo.py'), file] : ['-I', file];
  const r = spawnSync('python3', args, { encoding: 'utf8', input: stdin });
  if (r.status === 0) return { out: r.stdout, errType: null, errLine: null, threadErrs: threadExceptions(r.stderr) };
  // モジュールの例外（statistics.StatisticsError・json.decoder.JSONDecodeError・re.error）は、PyVisualizer ではモジュール名を付けずに表示するので、前置きを除いて比べる
  const last = r.stderr.trim().split('\n').pop().replace(/^(?:[a-z_]+\.)+(?=(?:[A-Z]\w*|error)(:|$))/, '');
  return { out: r.stdout, errType: last.split(':')[0], errLine: last, threadErrs: threadExceptions(r.stderr) };
}

/** 出力の行のうち、標準出力のもの（標準エラーの warn を除く）と、スレッドの中の例外の行 */
function splitLogs(consoleLogs) {
  const lines = joinConsoleLines(consoleLogs);
  const out = lines.filter(l => l.level !== 'warn').map(l => l.text + '\n').join('');
  const errs = lines.filter(l => l.level === 'warn').flatMap(l => l.text.split('\n'));
  const threadErrs = [];
  for (let i = 0; i < errs.length; i++) if (errs[i].startsWith('Exception in thread ')) threadErrs.push(errs[i], errs[i + 1] ?? '');
  return { out, threadErrs };
}

function runPy(file, lang = 'ja') {
  const src = readFileSync(file, 'utf8');
  try {
    const { consoleLogs } = runPython(src, { maxSteps: 2_000_000, stdin: stdinOf(file), lang });
    return { ...splitLogs(consoleLogs), errType: null, errLine: null };
  } catch (e) {
    const logs = splitLogs(e.partialConsoleLogs ?? []);
    // 表示欄と同じく英語にし、行番号（ (line N)）を除いて CPython の最後の行と比べる
    const errLine = (messageToEnglish(e.message) ?? e.message).replace(/ \(line \d+\)$/, '');
    return { ...logs, errType: e.cause?.pyType ?? e.cause?.exc?.cls?.name ?? `(host) ${e.message}`, errLine };
  }
}

for (const file of files) {
  test(file.slice(ROOT.length), () => {
    const expected = runCPython(file);
    const actual = runPy(file);
    assert.equal(actual.errType, expected.errType);
    // 改行なしで終わる出力は、joinConsoleLines が最後に 1 行としてまとめるので改行を足してそろえる。
    // _anyorder の題材は、行を並べ替えて比べる（スレッドの切り替えで、本物の行の順は実行ごとに変わる）
    const anyOrder = file.includes('_anyorder');
    const norm = (s) => {
      const t = s === '' || s.endsWith('\n') ? s : s + '\n';
      return anyOrder ? t.split('\n').filter(Boolean).sort().join('\n') : t;
    };
    assert.equal(norm(actual.out), norm(expected.out));

    // 英語表示：出力（print(e) を含む）と例外のメッセージが CPython と一致する
    const en = runPy(file, 'en');
    assert.equal(norm(en.out), norm(expected.out), '英語表示の出力');
    const name = file.split('/').pop();
    if (expected.errLine && !MESSAGE_DIFFERS.has(name)) assert.equal(en.errLine, expected.errLine, '英語のメッセージ');
    // スレッドの中の捕まえなかった例外（標準エラー。英語表示の文面で比べる）
    assert.deepEqual(anyOrder ? [...en.threadErrs].sort() : en.threadErrs, anyOrder ? [...expected.threadErrs].sort() : expected.threadErrs, 'スレッドの中の例外');
  });
}
