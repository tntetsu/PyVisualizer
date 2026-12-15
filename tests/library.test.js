/**
 * library.test.js — インタープリター単体の配布物（py-interpreter）を、そのものを import して確かめる（ADR-019）
 *
 * 画面を通さず、scripts/build-lib.mjs で作った配布物（共通コアと @lezer/python を中に含めた 1 つの ES モジュール）を、
 * Node とブラウザ（Playwright の Chromium）の両方で import して動かす。
 * - 約束した export の名前の一覧（黙って変えない。変えたら版を上げる）
 * - 配布物とソースで、題材の結果が同じ（まとめ方で壊れていない）
 * - 結果の形（status・output・error）・既定の言語は英語・ステップ実行・値の JSON の形・repr・traceToJSON
 * - CLI（py-interpreter-cli.mjs）
 * - ブラウザで import して Node と同じ結果になる。利用例（lib/example.html）が表を出す
 * - 使い方の説明（docs/library.md・library.en.md）：export がすべて載っている、Known Limitations の例が本当に扱えない、変更の記録に今の版がある
 * ブラウザのポートは 8171（ほかの画面のテストと並んで動く）。
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildLib, changelogHas, coreTag, libNames } from '../scripts/build-lib.mjs';
import { sortVersions } from '../scripts/lib-releases.mjs';
import { traceHash } from '../scripts/compare-lib-release.mjs';
import { runOne } from '../scripts/compare-traces.mjs';
import { unreleasedNote } from '../scripts/lib/unreleased.mjs';
import * as source from '../src/lib/py-interpreter.js';
import { VERSION } from '../src/lib/version.js';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const read = (f) => readFileSync(join(ROOT, f), 'utf8');

/** 約束した export（docs/library.md の API の表と同じ） */
const API = ['BUILD', 'VERSION', 'createDebugger', 'repr', 'run', 'toJSON', 'traceToJSON', 'typeName'];

let dir;
let lib;
let files;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'pyi-lib-'));
  files = await buildLib({ outDir: dir });
  lib = await import(pathToFileURL(files.lib).href);
});
after(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

const samples = () => readdirSync(join(ROOT, 'samples')).filter(f => f.endsWith('.py')).sort().map(f => ({
  name: f, src: read(`samples/${f}`), stdin: existsSync(join(ROOT, 'samples', f.replace(/\.py$/, '.stdin'))) ? read(`samples/${f.replace(/\.py$/, '.stdin')}`) : '',
}));

// ── 配布物の形 ──

test('ADR-019：配布物の export は、約束した名前だけ（ソースの入口も同じ）', () => {
  assert.deepEqual(Object.keys(lib).sort(), API);
  assert.deepEqual(Object.keys(source).sort(), API);
});

test('ADR-019：配布物の名前と、BUILD に埋めた版・共通コアのタグ（CI と同じ）', () => {
  assert.deepEqual(libNames(), { lib: 'py-interpreter.js', cli: 'py-interpreter-cli.mjs' });
  assert.deepEqual(libNames('0.1.0'), { lib: 'py-interpreter-0.1.0.js', cli: 'py-interpreter-cli-0.1.0.mjs' });
  assert.equal(lib.VERSION, VERSION);
  assert.equal(lib.BUILD.version, VERSION);
  assert.equal(lib.BUILD.core, coreTag());
  assert.match(lib.BUILD.coreCommit, /^[0-9a-f]{40}$/);
  assert.equal(lib.BUILD.source, false);
  assert.equal(source.BUILD.source, true);
});

test('ADR-019：配布物は 1 つのファイルで、外のモジュールを import しない。先頭に、中に含めたパッケージのライセンスの表示', () => {
  const text = readFileSync(files.lib, 'utf8');
  assert.doesNotMatch(text, /^\s*import\s.*from\s+['"]/m);
  assert.doesNotMatch(text, /\bimport\(\s*['"]/);
  const head = text.slice(0, 2000);
  for (const name of ['@lezer/python', '@lezer/lr', '@lezer/common', 'js-interpreter']) assert.ok(head.includes(name), name);
  assert.match(head, /MIT License\. Copyright \(c\) 2026 Tetsuo Tanaka/);
  assert.match(head, /may change in 0\.x/);
});

test('ADR-019：配布物とソースで、全部の題材の結果（状態・出力・エラー・イベントの数）が同じ', () => {
  for (const p of samples()) {
    const a = lib.run(p.src, { stdin: p.stdin });
    const b = source.run(p.src, { stdin: p.stdin });
    assert.deepEqual(
      { status: a.status, output: a.output, error: a.error, events: a.trace.length },
      { status: b.status, output: b.output, error: b.error, events: b.trace.length }, p.name);
  }
});

// 振る舞いのテストは、配布物とソースの両方で流す（配布物が壊れていないこと。カバレッジは src/lib/ のソースで測る）
for (const [where, L] of [['配布物', () => lib], ['ソース', () => source]]) {
  // ── run の結果 ──

  test(`ADR-019（${where}）：run は Python のエラーで投げず、状態と、型・文面・位置のそろったエラーを返す。既定の言語は英語`, () => {
    const cases = [
      ['print("a")\nx = 1 / 0\n', 'runtime-error', ['a'], { type: 'ZeroDivisionError', message: 'division by zero', line: 2, column: 5 }, '0 で割ることはできません'],
      ['xs = [1]\nxs[5]\n', 'runtime-error', [], { type: 'IndexError', message: 'list index out of range', line: 2, column: 1 }, null],
      ['class E(Exception):\n    pass\nraise E("boom")\n', 'runtime-error', [], { type: 'E', message: 'boom', line: 3, column: 1 }, 'boom'],
      ['raise ValueError\n', 'runtime-error', [], { type: 'ValueError', message: '', line: 1, column: 1 }, ''],
      ['x = 1 +\n', 'syntax-error', [], { type: 'SyntaxError', message: 'invalid syntax', line: 1, column: 1 }, '書き方に誤りがあります'],
      ['print(1)\n', 'ok', ['1'], null, null],
      ['print(1)\nexit()\nprint(2)\n', 'ok', ['1'], null, null],
    ];
    for (const [src, status, output, error, ja] of cases) {
      const r = L().run(src);
      assert.equal(r.status, status, src);
      assert.deepEqual(r.output, output, src);
      assert.deepEqual(r.error, error, src);
      assert.equal(r.source, src);
      if (ja !== null) assert.equal(L().run(src, { lang: 'ja' }).error.message, ja, src);
    }
  });

  test(`ADR-019（${where}）：上限で止まったら step-limit。止まるまでのトレースと出力を返す`, () => {
    const r = L().run('i = 0\nwhile True:\n    print(i)\n    i += 1\n', { maxSteps: 500 });
    assert.equal(r.status, 'step-limit');
    assert.ok(r.trace.length >= 490 && r.trace.length <= 501, String(r.trace.length));
    assert.ok(r.output.length > 5);
    assert.deepEqual(r.error, { type: null, message: 'Execution stopped: exceeded the maximum of 500 steps', line: null, column: null });
    assert.match(L().run('while True:\n    pass\n', { maxSteps: 500, lang: 'ja' }).error.message, /最大ステップ数 500 を超えた/);
  });

  test(`ADR-019（${where}）：input() は stdin を 1 行ずつ読み、読んだ行も出力に入る（端末と同じ）。consoleLogs の atIndex は出力したイベントの位置`, () => {
    const r = L().run('a = input()\nb = input()\nprint(b, a, end="")\nprint("!")\n', { stdin: 'x\ny\n' });
    assert.deepEqual(r.output, ['x', 'y', 'y x!']);
    assert.equal(r.consoleLogs.length, 4);
    assert.equal(r.trace[r.consoleLogs[2].atIndex].nodeType, 'CallExpression');
    assert.equal(r.consoleLogs[2].eol, false);
  });

  test(`ADR-019（${where}）：使い方の誤り（source が文字列でない・lang が違う）だけは投げる`, () => {
    assert.throws(() => L().run(42), TypeError);
    assert.throws(() => L().run('x = 1', { lang: 'fr' }), TypeError);
    assert.throws(() => L().createDebugger({}), TypeError);
  });

  // ── ステップ実行 ──

  test(`ADR-019（${where}）：createDebugger の humanStep は、画面と同じ所で止まる（ADR-003 の例：for の各回で止まる）`, () => {
    const dbg = L().createDebugger(L().run('total = 0\nfor i in range(3):\n    total += i\n'));
    const lines = [];
    const is = [];
    for (dbg.humanStep(); !dbg.isDone(); dbg.humanStep()) {
      lines.push(dbg.getCurrentEvent().loc.line);
      const v = dbg.getVariables('all');
      if ('i' in v) is.push(v.i);
    }
    assert.deepEqual(lines, [1, 2, 3, 2, 3, 2, 3]);
    assert.deepEqual([...new Set(is)], [0, 1, 2]);
    dbg.humanStepBack();
    assert.equal(dbg.getCurrentEvent().loc.line, 3);
  });

  test(`ADR-019（${where}）：エラーで止まったトレースでもステップ実行できる（出力・コールスタック・戻る）`, () => {
    const r = L().run('def f(n):\n    print(n)\n    return 10 // n\nf(2)\nf(0)\n');
    assert.equal(r.status, 'runtime-error');
    const dbg = L().createDebugger(r);
    assert.equal(dbg.trace, r.trace);
    dbg.continue([{ line: 3 }]);
    assert.equal(dbg.getCurrentEvent().loc.line, 3);
    assert.deepEqual(dbg.getCallStack().map(f => f.name), ['f']);
    assert.deepEqual(dbg.getConsoleOutput().map(l => l.text), ['2']);
    while (!dbg.isDone()) dbg.stepIn();
    assert.equal(dbg.cursor, r.trace.length);
    dbg.stepBack();
    assert.equal(dbg.cursor, r.trace.length - 1);
    for (const m of ['stepIn', 'stepOver', 'stepOut', 'stepBack', 'humanStep', 'humanStepBack', 'continue', 'getCurrentEvent', 'getVariables', 'getCallStack', 'getConsoleOutput', 'isDone']) {
      assert.equal(typeof dbg[m], 'function', m);
    }
  });

  // ── 値 ──

  /** プログラムの最後のイベントの、モジュールの変数 */
  const globalsOf = (src) => {
    const r = L().run(src);
    assert.equal(r.status, 'ok', JSON.stringify(r.error));
    return r.trace.at(-1).env.at(-1);
  };

  test(`ADR-019（${where}）：toJSON は、決まった JSON の形にする（docs/library.md の表）`, () => {
    const g = globalsOf([
      'import math', 'from collections import Counter, deque',
      'class P:', '    def __init__(self):', '        self.a = 2.5',
      'def f(x):', '    return x',
      'n = 3', 'big = 2 ** 70', 'fl = 0.1', 'inf = math.inf', 'nan = math.nan', 's = "hi"', 'b = True', 'none = None',
      'xs = [1, "a"]', 't = (1,)', 'st = {1, 2}', 'd = {1: "a", (1, 2): None}', 'c = Counter("aab")', 'dq = deque([1], maxlen=3)',
      'r = range(1, 5, 2)', 'pr = property(lambda s: 1)', 'p = P()', 'e = ValueError("bad", 2)', 'lam = lambda v: v', 'it = iter(xs)', 'gen = (v for v in xs)',
    ].join('\n') + '\n');
    const j = (k) => L().toJSON(g[k]);
    assert.equal(j('n'), 3);
    assert.deepEqual(j('big'), { type: 'int', value: '1180591620717411303424' });
    assert.deepEqual(j('fl'), { type: 'float', value: 0.1 });
    assert.deepEqual(j('inf'), { type: 'float', value: 'inf' });
    assert.deepEqual(j('nan'), { type: 'float', value: 'nan' });
    assert.equal(j('s'), 'hi');
    assert.equal(j('b'), true);
    assert.equal(j('none'), null);
    assert.deepEqual(j('xs'), { type: 'list', items: [1, 'a'] });
    assert.deepEqual(j('t'), { type: 'tuple', items: [1] });
    assert.deepEqual(j('st'), { type: 'set', items: [1, 2] });
    assert.deepEqual(j('d'), { type: 'dict', entries: [[1, 'a'], [{ type: 'tuple', items: [1, 2] }, null]] });
    assert.deepEqual(j('c'), { type: 'dict', subtype: 'Counter', entries: [['a', 2], ['b', 1]] });
    assert.deepEqual(j('dq'), { type: 'deque', items: [1], maxlen: 3 });
    assert.deepEqual(j('r'), { type: 'range', start: 1, stop: 5, step: 2 });
    assert.deepEqual(j('pr'), { type: 'property', repr: '<property object>' });
    assert.deepEqual(j('p'), { type: 'object', class: 'P', attrs: { a: { type: 'float', value: 2.5 } } });
    assert.deepEqual(j('e'), { type: 'exception', class: 'ValueError', args: ['bad', 2], attrs: {} });
    assert.deepEqual(j('f'), { type: 'function', name: 'f' });
    assert.deepEqual(j('lam'), { type: 'function', name: '<lambda>' });
    assert.deepEqual(j('P'), { type: 'class', name: 'P' });
    assert.deepEqual(j('math'), { type: 'module', name: 'math' });
    assert.deepEqual(L().toJSON(g.math.attrs.sqrt), { type: 'builtin_function', name: 'sqrt' });
    assert.deepEqual(j('it'), { type: 'list_iterator', repr: '<list_iterator object>' });
    assert.equal(j('gen').type, 'generator');
    // JSON にできる（値の中に JS の物が残らない）
    for (const k of Object.keys(g)) assert.doesNotThrow(() => JSON.stringify(j(k)), k);
  });

  test(`ADR-023（${where}）：toJSON は、名前付きタプルを type: tuple に class と fields を足して書く。typeName はクラスの名前`, () => {
    const g = globalsOf('from collections import namedtuple\nPoint = namedtuple("Point", "x y")\np = Point(1, [2])\n');
    assert.deepEqual(L().toJSON(g.p), { type: 'tuple', class: 'Point', fields: ['x', 'y'], items: [1, { type: 'list', items: [2] }] });
    assert.equal(L().typeName(g.p), 'Point');
    assert.equal(L().repr(g.p), 'Point(x=1, y=[2])');
  });

  test(`ADR-019（${where}）：toJSON は、同じオブジェクトを 2 か所から指す所・循環を id と ref で書く`, () => {
    const g = globalsOf('b = [7]\nc = [b, b, [b]]\na = [1]\na.append(a)\n');
    assert.deepEqual(L().toJSON(g.c), { type: 'list', items: [{ type: 'list', id: 1, items: [7] }, { type: 'ref', id: 1 }, { type: 'list', items: [{ type: 'ref', id: 1 }] }] });
    assert.deepEqual(L().toJSON(g.a), { type: 'list', id: 1, items: [1, { type: 'ref', id: 1 }] });
  });

  test(`ADR-019（${where}）：repr・typeName は Python と同じ文字列。利用者の __repr__ を呼んでも、トレースは変わらない。終わらない・例外の __repr__ は既定の表示`, () => {
    const r = L().run([
      'class P:', '    def __repr__(self):', '        print("side effect")', '        return "P!"',
      'class Loop:', '    def __repr__(self):', '        while True:', '            pass',
      'class Bad:', '    def __repr__(self):', '        raise ValueError("no")',
      'class BadE(Exception):', '    def __repr__(self):', '        raise ValueError("no")',
      'p = P()', 'lp = Loop()', 'bd = Bad()', 'be = BadE("x", 2)', 'x = [1.0, (2,), {"k": None}]',
    ].join('\n') + '\n');
    const g = r.trace.at(-1).env.at(-1);
    const n = r.trace.length;
    const logs = r.consoleLogs.length;
    assert.equal(L().repr(g.p), 'P!');
    assert.equal(L().repr(g.lp), '<__main__.Loop object>');
    assert.equal(L().repr(g.bd), '<__main__.Bad object>');
    assert.equal(L().repr(g.be), "BadE('x', 2)");
    assert.equal(L().repr([g.bd]), '<list object>');
    assert.equal(L().repr(g.x), "[1.0, (2,), {'k': None}]");
    assert.equal(r.trace.length, n);
    assert.equal(r.consoleLogs.length, logs);
    assert.equal(L().typeName(g.p), 'P');
    assert.equal(L().typeName(g.x), 'list');
    assert.equal(L().typeName(g.x[1]), 'tuple');
  });

  test(`ADR-019（${where}）：traceToJSON は約束した欄だけを書き、JSON にできる（全部の題材）。env: false で変数を省く`, () => {
    const keys = ['phase', 'nodeType', 'loc', 'end', 'depth', 'callDepth', 'callStack', 'matchIdx', 'env'];
    for (const p of samples()) {
      const r = L().run(p.src, { stdin: p.stdin });
      const t = JSON.parse(JSON.stringify(L().traceToJSON(r.trace)));
      assert.equal(t.length, r.trace.length, p.name);
      for (const ev of t) {
        for (const k of Object.keys(ev)) assert.ok([...keys, 'value', 'flow'].includes(k), `${p.name}: ${k}`);
        if ('value' in ev) assert.equal(ev.phase, 'exit', p.name);
      }
    }
    const r = L().run('def gen():\n    yield 1\n\nfor v in gen():\n    print(v)\n');
    const t = L().traceToJSON(r.trace, { env: false });
    assert.ok(t.every(ev => !('env' in ev)));
    assert.ok(t.some(ev => ev.flow != null), 'ジェネレーターの流れ（flow）がない');
    const call = L().traceToJSON(L().run('def f(n):\n    return n\nf([1])\n').trace).find(ev => ev.callStack.length);
    assert.deepEqual(call.callStack[0], { name: 'f', loc: { line: 3, column: 1 }, callId: 1, args: [{ type: 'list', items: [1] }] });
  });

}

// ── CLI ──

test('ADR-019：CLI（py-interpreter-cli.mjs）は出力・エラー・トレースの JSON を出す。終了コードは 0・1・2', () => {
  const prog = join(dir, 'prog.py');
  writeFileSync(prog, 'name = input()\nprint("hi", name)\nprint(1 / 0)\n');
  writeFileSync(join(dir, 'prog.stdin'), 'Ann\n');
  const runCli = (...args) => spawnSync(process.execPath, [files.cli, ...args], { encoding: 'utf8' });
  const r = runCli(prog, '--trace', join(dir, 'out.json'));
  assert.equal(r.status, 1);
  assert.equal(r.stdout, 'Ann\nhi Ann\n');
  assert.match(r.stderr, /^ZeroDivisionError: division by zero \(line 3\)\n\[trace \d+\]\n$/);
  const out = JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8'));
  assert.equal(out.version, VERSION);
  assert.equal(out.status, 'runtime-error');
  assert.ok(out.trace.length > 10 && 'env' in out.trace[0]);
  assert.match(runCli(prog, '--lang', 'ja').stderr, /^ZeroDivisionError: 0 で割ることはできません（3行目）/);
  writeFileSync(prog, 'print(1)\n');
  const ok = runCli(prog, '--no-env', '--trace', join(dir, 'out.json'));
  assert.equal(ok.status, 0);
  assert.ok(!('env' in JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')).trace[0]));
  assert.equal(runCli('--version').stdout.trim(), VERSION);
  assert.equal(runCli().status, 2);
  assert.equal(runCli(prog, '--lang', 'fr').status, 2);
  assert.equal(runCli(join(dir, 'none.py')).status, 2);
  // リポジトリの中の scripts/run.mjs も同じ（CLI の元）
  assert.equal(spawnSync(process.execPath, [join(ROOT, 'scripts/run.mjs'), prog], { encoding: 'utf8' }).stdout, '1\n');
});

// ── 版・Release ──

test('ADR-019：Release の前に、説明の「変更の記録」（どの深さの見出しでもよい）にその版の行があるかを確かめる', () => {
  const doc = (h) => `# t\n\n## 版と変更の記録\n\n${h} 変更の記録\n\n| 版 | 日付 | 内容 |\n|---|---|---|\n| 0.1.0 | 2026-12-11 | 最初 |\n\n## 作る人へ\n\n| 0.2.0 | x | 別の表 |\n`;
  assert.equal(changelogHas(doc('###'), '0.1.0'), true);
  assert.equal(changelogHas(doc('##'), '0.1.0'), true);
  assert.equal(changelogHas(doc('###'), '0.2.0'), false, '変更の記録の外の表の行を数えた');
  assert.equal(changelogHas(doc('###'), '0.1'), false);
  assert.equal(changelogHas('# t\n\n| 0.1.0 | x | y |\n', '0.1.0'), false, '変更の記録の見出しがない');
  assert.equal(changelogHas(read('docs/library.md'), VERSION), true, 'docs/library.md');
  assert.equal(changelogHas(read('docs/library.en.md').replace('### Change log', '### 変更の記録'), VERSION), true);
});

test('ADR-019：版を新しい順に並べる。Release に出していない変更の知らせ（doctor）', () => {
  assert.deepEqual(sortVersions(['0.1.0', '0.10.0', '0.2.1', '0.2.0', '1.0.0']), ['1.0.0', '0.10.0', '0.2.1', '0.2.0', '0.1.0']);
  const fakeGit = ({ tags = '', changed = '', coreThen = 'a', coreNow = 'a' }) => (args) => {
    if (args[0] === 'tag') return tags;
    if (args[0] === 'diff') return changed;
    if (args[0] === 'show') return `INTERP_CORE_REF: ${args[1].startsWith('HEAD') ? coreNow : coreThen}`;
    return null;
  };
  assert.match(unreleasedNote(fakeGit({})), /まだ Release を出していない/);
  assert.match(unreleasedNote(fakeGit({ tags: 'py-interpreter-v0.1.0' })), /py-interpreter-v0\.1\.0 の後、配布物の中身は変わっていない/);
  assert.match(unreleasedNote(fakeGit({ tags: 'py-interpreter-v0.2.0\npy-interpreter-v0.1.0', changed: 'src/engine/parse.js\nsrc/lib/to-json.js' })), /v0\.2\.0 の後に、Release に出していない変更がある（2 個のファイル）/);
  assert.match(unreleasedNote(fakeGit({ tags: 'py-interpreter-v0.1.0', coreNow: 'b' })), /（共通コアのタグ）/);
});

// ── 文書 ──

test('ADR-019：docs/library.md・library.en.md に、約束した export がすべて載り、Known Limitations の例は本当に扱えない', () => {
  const codesOf = (text) => {
    const sec = text.split(/\n## /).find(s => /^(Known Limitations|扱えないもの)/.test(s));
    assert.ok(sec, 'Known Limitations の節がない');
    return [...sec.matchAll(/^\|[^|\n]*\|\s*`([^`]+)`\s*\|/gm)].map(m => m[1].replace(/\\n/g, '\n'));
  };
  const ja = read('docs/library.md');
  const en = read('docs/library.en.md');
  for (const name of API) {
    assert.ok(ja.includes(`\`${name}`), `library.md に ${name} がない`);
    assert.ok(en.includes(`\`${name}`), `library.en.md に ${name} がない`);
  }
  const codes = codesOf(ja);
  assert.ok(codes.length >= 8, `例が少ない（${codes.length}）`);
  assert.deepEqual(codesOf(en), codes, '日英で Known Limitations の例の並びが違う');
  for (const code of codes) {
    const r = lib.run(code + '\n');
    assert.notEqual(r.status, 'ok', `扱えないと書いたのに動く：${code}`);
    assert.match(`${r.error.type} ${r.error.message}`, /not supported|No module named|is not defined/, code);
  }
  for (const text of [ja, en]) assert.match(text, new RegExp(`\\| ${VERSION.replace(/\./g, '\\.')} \\|`), '変更の記録に今の版がない');
});

// ── ブラウザ ──

test('ADR-019：ブラウザで配布物を import して、Node と同じ結果になる。利用例（lib/example.html）が表を出す', async () => {
  const { chromium } = await import('playwright');
  const { serveFree } = await import('../scripts/lib/serve-free.mjs');
  copyFileSync(join(ROOT, 'lib/example.html'), join(dir, 'example.html'));
  writeFileSync(join(dir, 'blank.html'), '<!DOCTYPE html><title>blank</title>');
  const srv = await serveFree({ servedir: dir, host: '127.0.0.1', port: 8171 });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`http://127.0.0.1:${srv.port}/blank.html`);
    const p = samples().find(s => s.name === '14_binary_tree.py') ?? samples()[0];
    const inBrowser = await page.evaluate(async ({ src, stdin }) => {
      const m = await import('./py-interpreter.js');
      const r = m.run(src, { stdin });
      const dbg = m.createDebugger(r);
      let stops = 0;
      for (dbg.humanStep(); !dbg.isDone(); dbg.humanStep()) stops++;
      return { status: r.status, output: r.output, events: r.trace.length, stops, json: JSON.stringify(m.traceToJSON(r.trace)).length, version: m.VERSION };
    }, p);
    const r = lib.run(p.src, { stdin: p.stdin });
    const dbg = lib.createDebugger(r);
    let stops = 0;
    for (dbg.humanStep(); !dbg.isDone(); dbg.humanStep()) stops++;
    assert.deepEqual(inBrowser, { status: r.status, output: r.output, events: r.trace.length, stops, json: JSON.stringify(lib.traceToJSON(r.trace)).length, version: VERSION });

    await page.goto(`http://127.0.0.1:${srv.port}/example.html`);
    await page.waitForFunction(() => document.querySelectorAll('#rows tr').length > 0);
    assert.equal(await page.textContent('#status'), 'ok');
    assert.equal(await page.textContent('#output'), '9');
    const rows = await page.locator('#rows tr').count();
    assert.ok(rows > 10, `表の行が少ない（${rows}）`);
    await page.fill('#code', 'x = int(input())\nprint(10 // x)\n');
    await page.fill('#stdin', '0');
    await page.click('#run');
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'runtime-error');
    assert.match(await page.textContent('#output'), /ZeroDivisionError: integer division or modulo by zero \(line 2\)/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await srv.ctx.dispose();
  }
});

test('ADR-019：サイトのビルドは web/lib/ に利用例と配布物を置く。公開のワークフローは、それを Release に出した版に置き換える', () => {
  const ci = read('.github/workflows/deploy.yml');
  const build = ci.indexOf('run: node scripts/build.mjs');
  const fetch = ci.indexOf('run: node scripts/lib-releases.mjs fetch web/lib');
  const upload = ci.indexOf('uses: actions/upload-pages-artifact');
  assert.ok(build > 0 && fetch > build && upload > fetch, '公開のワークフローが、ビルドのあと・アップロードの前に Release の版を取ってきていない');
  assert.match(ci.slice(build, upload), /if: github\.event_name == 'workflow_dispatch'\n\s+env:\n\s+GH_TOKEN: \$\{\{ github\.token \}\}/);
  assert.match(read('scripts/build.mjs'), /copyFileSync\(join\(ROOT, 'lib\/example\.html'\), join\(WEB, 'lib\/example\.html'\)\)/);
  // git に入らない（Release に付ける）
  assert.match(read('.gitignore'), /^dist\/$/m);
  assert.equal(execFileSync('git', ['-C', ROOT, 'check-ignore', 'dist/py-interpreter.js'], { encoding: 'utf8' }).trim(), 'dist/py-interpreter.js');
});

test('ADR-019：前の Release と比べる道具は、トレースをイベントごとにハッシュへ足す（全体を 1 つの文字列にしない。台帳 XR-058）', () => {
  const r = source.run('xs = []\nfor i in range(3):\n    xs.append(i)\nprint(xs)\n');
  const calls = [];
  const lib = { traceToJSON: (t) => { calls.push(t.length); return source.traceToJSON(t); } };
  const h = traceHash(lib, r.trace);
  assert.match(h, /^[0-9a-f]{16}$/);
  assert.ok(calls.length === r.trace.length && calls.every(n => n === 1), `traceToJSON に渡した長さ：${calls}`);
  assert.equal(traceHash(source, r.trace), h);
  const other = source.run('xs = []\nfor i in range(3):\n    xs.append(i * 2)\nprint(xs)\n');
  assert.notEqual(traceHash(source, other.trace), h);
});

test('トレースを比べる道具（compare-traces・compare-tracking）は、エラーで終わるプログラムの途中までのトレースと出力も比べる', () => {
  const before = runOne({ src: 'x = 1\nprint(x)\nprint(x // 0)\n', stdin: '' }, 'en');
  const after = runOne({ src: 'x = 2\nprint(x)\nprint(x // 0)\n', stdin: '' }, 'en');
  assert.equal(before.ok, false);
  assert.ok(before.events > 0 && before.each.length === before.events, `イベントの数：${before.events}`);
  assert.equal(before.error, after.error);
  assert.notEqual(before.hash, after.hash);   // エラーの文面が同じでも、途中のトレース・出力の違いが見える
  assert.notEqual(before.logs, after.logs);
  const out = execFileSync('node', ['scripts/compare-tracking.mjs', 'tests/cases/error_zero_division.py'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(out, /^1 本・[1-9]\d* イベントがすべて同じ$/m);
});
