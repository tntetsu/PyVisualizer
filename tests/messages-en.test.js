/**
 * messages-en.test.js — エラーメッセージの英語化（src/engine/messages-en.js。ADR-010）
 *
 * エンジンのメッセージが増えたり変わったりしたときに英訳の漏れに気づけるよう、エンジンのソースから
 * 日本語のメッセージを集めて、すべて英語になることを確かめる（JSVisualizer の tests/utils/error-message.test.js と同じ方式）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { bodyToEnglish, messageToEnglish } from '../src/engine/messages-en.js';
import { localizePythonError } from '../src/lang/python.js';
import { execFileSync } from 'node:child_process';
import { PyDebugger } from '../src/engine/py-debugger.js';
import { joinConsoleLines } from 'js-interpreter/core';

const JAPANESE = /[぀-ヿ一-鿿]/;
const ENGINE = new URL('../src/engine/', import.meta.url).pathname;

/** メッセージを組み立てる枠（本文ではない）や、メッセージの部品。これらは集めない */
const NOT_MESSAGES = new Set([
  '構文エラー（1行目）: 1',            // parse.js の PySyntaxError（枠）
  '1 はまだ対応していません',           // parse.js の PyUnsupportedError（枠。中身の名前は下で確かめる）
  '1: 1（1行目）',                      // values.js の PyError（枠）
  '1: 11行目）',                        // interpreter.js の raise（枠。入れ子のテンプレート文字列を行単位で抜き出すとこうなる）
  '1 個', '1〜1 個',                    // builtins.js の argCount（部品）
]);

/**
 * エンジンのソースから、メッセージの日本語の文字列リテラルを集める。
 * エラーを作る行（PyError・PySyntaxError・unsupported・構文エラーの説明の return [..]）と、その引数の続きの行が対象。
 * ${...} は 1 に置き換える（日本語を含む ${...} は空にする。キーワード専用引数の「キーワード専用」など）
 */
function collect() {
  const messages = new Set();
  const unsupportedNames = new Set();
  const files = [
    ...readdirSync(ENGINE).filter(f => f.endsWith('.js') && f !== 'messages-en.js'),
    ...readdirSync(join(ENGINE, 'lib')).filter(f => f.endsWith('.js')).map(f => join('lib', f)),   // モジュール（ADR-013）
  ];
  for (const f of files) {
    for (const line of readFileSync(join(ENGINE, f), 'utf8').split('\n')) {
      if (/^\s*(\/\/|\*)/.test(line)) continue;
      const code = line.replace(/\s\/\/ .*$/, '');   // 行末のコメントを除く
      if (!/PyError\(|PySyntaxError\(|statError\(|unsupported\(|return \[|^\s*[?:] `|^\s*`|super\(`/.test(code)) continue;
      for (const [, lit] of code.matchAll(/(`(?:[^`$]|\$\{[^}]*\})*`|'[^']*'|"[^"]*")/g)) {
        const text = lit.slice(1, -1)
          .replace(/\$\{([^}]*)\}/g, (_, expr) => (expr === 'want' ? '1 個' : JAPANESE.test(expr) ? '' : '1'));
        if (!JAPANESE.test(text) || NOT_MESSAGES.has(text)) continue;
        if (/unsupported\(/.test(code)) unsupportedNames.add(text); else messages.add(text);
      }
    }
  }
  return { messages: [...messages], unsupportedNames: [...unsupportedNames] };
}

const { messages, unsupportedNames } = collect();

test('メッセージを集められている', () => {
  assert.ok(messages.length > 80, `${messages.length} 件`);
  assert.ok(unsupportedNames.length > 15, `${unsupportedNames.length} 件`);
});

for (const msg of messages) {
  test(`英訳される：${msg}`, () => {
    const en = bodyToEnglish(/モジュール '1' に 1 はありません/.test(msg) ? 'ImportError' : 'TypeError', msg);
    assert.doesNotMatch(en, JAPANESE, en);
  });
}

for (const name of unsupportedNames) {
  test(`未対応の構文の名前が英訳される：${name}`, () => {
    const en = bodyToEnglish(null, `${name} はまだ対応していません`);
    assert.doesNotMatch(en, JAPANESE, en);
    assert.match(en, /is not supported yet$/);
  });
}

// ── 表示欄の文字列の形 ─────────────────────────────────────────────

test('構文エラー・実行時の例外の枠を英語にし、行番号を残す', () => {
  assert.equal(messageToEnglish('構文エラー（3行目）: 行末に「:」がありません'), "SyntaxError (line 3): expected ':'");
  assert.equal(messageToEnglish("NameError: 'totl' という名前は定義されていません（2行目）"), "NameError: name 'totl' is not defined (line 2)");
  assert.equal(messageToEnglish('ValueError（4行目）'), 'ValueError (line 4)');
});

test('raise で書いたメッセージはそのまま残す（枠の行番号だけ英語にする）', () => {
  assert.equal(messageToEnglish('ValueError: 点数がありません（5行目）'), 'ValueError: 点数がありません (line 5)');
});

test('日本語表示では何もしない。共通コアのメッセージは JS 用の英語化に任せる', () => {
  const msg = "NameError: 'x' という名前は定義されていません（1行目）";
  assert.equal(localizePythonError(msg, 'ja'), msg);
  assert.equal(localizePythonError('実行が最大ステップ数 50,000 を超えたため停止しました', 'en'),
    'Execution stopped because it exceeded the maximum of 50,000 steps');
});

test('同じ日本語でも、ImportError と AttributeError で英語を分ける', () => {
  assert.equal(bodyToEnglish('ImportError', "モジュール 'math' に tau2 はありません"), "cannot import name 'tau2' from 'math'");
  assert.equal(bodyToEnglish('AttributeError', "モジュール 'math' に tau2 はありません"), "module 'math' has no attribute 'tau2'");
});

// ── 実行時の str(e) ───────────────────────────────────────────────

const output = (src, lang) => joinConsoleLines(new PyDebugger(src, { lang }).consoleLogs).map(l => l.text);

test('英語表示で実行すると、except で捕まえた例外の str(e) が英語になる（日本語表示では日本語）', () => {
  const src = 'try:\n    [1, 2][5]\nexcept IndexError as e:\n    print(e)\n';
  assert.deepEqual(output(src, 'en'), ['list index out of range']);
  assert.deepEqual(output(src, 'ja'), ['list の範囲外の位置 5 を指定しています（長さ 2）']);
});

test('ADR-022：typing の型に添字・呼び出しができないときの文面と、partial にない属性の文面が、英語表示で CPython と同じ', () => {
  const src = `import typing
from functools import partial
T2 = typing.TypeVar("T2")
U2 = typing.NewType("U2", int)
bad = [
    lambda: typing.Any[int],
    lambda: typing.NoReturn[int],
    lambda: typing.Any(),
    lambda: typing.Optional(),
    lambda: typing.Optional[int](),
    lambda: typing.Annotated(),
    lambda: typing.Annotated[int],
    lambda: typing.Concatenate[int],
    lambda: T2(),
    lambda: T2[int],
    lambda: U2[int],
    lambda: (int | None)(),
    lambda: partial(max, 1).missing,
]
for make in bad:
    try:
        make()
    except (TypeError, AttributeError) as e:
        print(type(e).__name__, e)
`;
  const expected = execFileSync('python3', ['-'], { input: src, encoding: 'utf8' }).trimEnd().split('\n');
  assert.equal(expected.length, 13);
  assert.deepEqual(output(src, 'en'), expected);
});

test('ADR-023：名前付きタプルの誤りの文面が、英語表示で CPython と同じ', () => {
  const src = `from collections import namedtuple
P = namedtuple("P", "x y")
p = P(1, 2)
bad = [
    lambda: P(1, 2, 3),
    lambda: P(1, z=3),
    lambda: P(1, x=3),
    lambda: p.z,
    lambda: setattr(p, "z", 1),
    lambda: p._replace(z=1),
    lambda: P._make([1]),
    lambda: namedtuple("Q", "a 1b"),
    lambda: namedtuple("Q", "a class"),
    lambda: namedtuple("Q", "a _b"),
    lambda: namedtuple("Q", "a a"),
    lambda: namedtuple("Q", "a b", defaults=[1, 2, 3]),
    lambda: namedtuple("1Q", "a"),
    lambda: namedtuple(5, "a"),
]
for make in bad:
    try:
        make()
    except (TypeError, AttributeError, ValueError) as e:
        print(type(e).__name__, e)
`;
  const expected = execFileSync('python3', ['-'], { input: src, encoding: 'utf8' }).trimEnd().split('\n');
  assert.equal(expected.length, 14);
  assert.deepEqual(output(src, 'en'), expected);
});

// ── CPython と、文面をまとめて比べる（tests/messages/ の .py は、例外の文面を print する） ──

for (const f of readdirSync(new URL('./messages/', import.meta.url))) {
  test(`例外の文面が CPython と同じ：${f}（ADR-052）`, () => {
    const file = new URL(`./messages/${f}`, import.meta.url).pathname;
    const expected = execFileSync('python3', [file], { encoding: 'utf8' }).trimEnd().split('\n');
    const dbg = new PyDebugger(readFileSync(file, 'utf8'), { lang: 'en' });
    assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), expected);
    const ja = joinConsoleLines(new PyDebugger(readFileSync(file, 'utf8'), { lang: 'ja' }).consoleLogs).map(l => l.text);
    assert.deepEqual(ja.map(l => l.match(/\w*Error/)?.[0]), expected.map(l => l.match(/\w*Error/)?.[0]));   // 日本語でも種類は同じ
  });
}
