/**
 * adr-examples.test.js — 利用者に見える ADR の例をそのままテストにしたもの
 *
 * ADR に書いた「入力のプログラム」と「表示される結果」を、PyDebugger で確かめる（テスト名に ADR 番号を入れる）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { joinConsoleLines } from 'js-interpreter/core';
import { PyDebugger } from '../src/engine/py-debugger.js';

const output = (src) => joinConsoleLines(new PyDebugger(src).consoleLogs).map(l => l.text);

test('ADR-002 例1：大きな整数を正確に計算して表示する', () => {
  assert.deepEqual(output('print(2 ** 64)\nprint(1 << 40)\n'), ['18446744073709551616', '1099511627776']);
});

test('ADR-002 例2：辞書のキーに数・タプル・None を使え、入れた順に表示される', () => {
  assert.deepEqual(output('d = {2: "two", "b": "bee", (1, 2): "pair", None: "none"}\nprint(d)\n'),
    ["{2: 'two', 'b': 'bee', (1, 2): 'pair', None: 'none'}"]);
});

test('ADR-002 例3：1 と 1.0 と True は同じキーで、最初に入れたキーのまま値が変わる', () => {
  assert.deepEqual(output('d = {}\nd[1] = "a"\nd[1.0] = "b"\nd[True] = "c"\nprint(d)\n'), ["{1: 'c'}"]);
});

test('ADR-003 例：for の各回で「人」のステップが止まり、ループ変数がその回の値になっている', () => {
  const dbg = new PyDebugger('total = 0\nfor i in range(3):\n    total += i\n');
  const stops = [];
  while (!dbg.humanStep().done) {
    const ev = dbg.getCurrentEvent();
    stops.push(`${ev.loc.line}行目 i=${ev.env[0].i ?? '-'} total=${ev.env[0].total}`);
  }
  assert.deepEqual(stops, [
    '1行目 i=- total=0',
    '2行目 i=0 total=0', '3行目 i=0 total=0',
    '2行目 i=1 total=0', '3行目 i=1 total=1',
    '2行目 i=2 total=1', '3行目 i=2 total=3',
  ]);
});

// ── ADR-004：JSVisualizer の画面での Python の値・行・出力の見せ方 ─────────────
import { setLanguage } from 'js-visualizer/src/lang/index.js';
import { formatValue } from 'js-visualizer/src/utils/format.js';
import { TraceBuilder } from 'js-visualizer/src/core/trace-builder.js';
import { joinConsoleLines as joinForView } from 'js-visualizer/src/utils/console-lines.js';
import { createPythonProfile } from '../src/lang/python.js';

setLanguage(createPythonProfile({}));

/** プログラムを最後まで実行したときの変数 name の、変数ビューでの表示（HTML のタグを除く） */
const shown = (src, name) => {
  const dbg = new PyDebugger(src);
  const last = dbg.trace[dbg.trace.length - 1];
  return formatValue(last.env[0][name]).replace(/<[^>]+>/g, '');
};

test('ADR-004 例1：小数は 79.0 と表示される', () => {
  assert.equal(shown('avg = sum([72, 88, 95, 61]) / 4\n', 'avg'), '79.0');
});

test('ADR-004 例2：真偽値・None・文字列は Python の書き方で表示される', () => {
  const src = 'found = 3 > 5\nx = None\ns = "the"\n';
  assert.deepEqual(['found', 'x', 's'].map(n => shown(src, n)), ['False', 'None', "'the'"]);
});

test('ADR-004 例3：辞書とタプルは中身が Python の書き方で表示される（かっこの内側の空白は ADR-009 でなくした）', () => {
  assert.equal(shown('d = {"a": 1, 2: None}\n', 'd'), "{'a': 1, 2: None}");
  assert.equal(shown('t = (1, "x")\n', 't'), "(1, 'x')");
});

test('ADR-004 例4：実行トレースに for の行が、range(3) を求める 1 回と各回の 3 回現れる', () => {
  const src = 'total = 0\nfor i in range(3):\n    total += i\n';
  const dbg = new PyDebugger(src);
  const rows = [...new TraceBuilder(dbg.trace, src, dbg.ast).buildHumanIndices()].sort((a, b) => a - b)
    .map(i => dbg.trace[i]).filter(ev => ev.loc.line === 2).map(ev => ev.env[0].i ?? '-');
  assert.deepEqual(rows, ['-', 0, 1, 2]);
});

test('ADR-004 例5：print(..., end=" ") の出力はコンソールで 1 行につながる', () => {
  const dbg = new PyDebugger('for i in range(3):\n    print(i, end=" ")\nprint()\n');
  dbg.cursor = dbg.trace.length;
  assert.deepEqual(joinForView(dbg.getConsoleOutput()).map(l => l.text), ['0 1 2 ']);
});

// ── ADR-005：Python の対象拡大（基本）で、CPython と違う・PyVisualizer 独自の見え方 ─────────────

test('ADR-005 例1：内包表記は「人」のステップで各回に止まり、終わるとループ変数は残らない', () => {
  const dbg = new PyDebugger('squares = [x * x for x in range(3)]\n');
  const xs = [];
  while (!dbg.humanStep().done) {
    const ev = dbg.getCurrentEvent();
    if (ev.nodeType === 'LoopBinding') xs.push(ev.env[0].x);
  }
  assert.deepEqual(xs, [0, 1, 2]);
  const last = dbg.trace[dbg.trace.length - 1];
  assert.equal('x' in last.env[0], false);
  assert.deepEqual([...last.env[0].squares], [0, 1, 4]);
});

test('ADR-005 例2：集合は入れた順に表示される（CPython の表示順とは違う）', () => {
  assert.deepEqual(output('s = {3, 1, 2}\ns.add(0)\nprint(s)\n'), ['{3, 1, 2, 0}']);
});

test('ADR-005 例3（ADR-018 で変えた）：ジェネレーター式はリストにせず、ジェネレーターになる。sum などの結果は同じ', () => {
  assert.deepEqual(output('g = (x * 2 for x in range(3))\nprint(g, sum(x for x in [1, 2, 3]))\n'), ['<generator object <genexpr>> 6']);
});

// ── ADR-006：クラスと例外 ─────────────────────────────────────────────

test('ADR-006 例1：PyVisualizer が出す例外のメッセージは日本語の説明になる（型の名前は CPython と同じ）', () => {
  assert.deepEqual(output('try:\n    int("x")\nexcept ValueError as e:\n    print(type(e).__name__, e)\n'),
    ["ValueError 'x' は整数に変換できません"]);
});

test('ADR-006 例2：raise で投げた例外のメッセージは、書いたとおりに出る', () => {
  assert.deepEqual(output('try:\n    raise ValueError("no scores")\nexcept ValueError as e:\n    print("error:", e, e.args)\n'),
    ["error: no scores ('no scores',)"]);
});

test('ADR-006 例3：例外を捕まえたとき、「人」のステップは except の行で止まり、e がその例外になる', () => {
  const dbg = new PyDebugger('try:\n    x = 1 // 0\nexcept ZeroDivisionError as e:\n    x = -1\n');
  const stops = [];
  while (!dbg.humanStep().done) {
    const ev = dbg.getCurrentEvent();
    stops.push(`${ev.loc.line}:${ev.nodeType}${ev.env[0].e ? `(e=${ev.env[0].e.cls.name})` : ''}`);
  }
  assert.deepEqual(stops, ['2:ExpressionStatement', '3:ExceptBinding(e=ZeroDivisionError)', '4:AssignmentExpression(e=ZeroDivisionError)']);
});

test('ADR-006 例4：__str__ も __repr__ もないインスタンスの表示には、アドレスを付けない', () => {
  assert.deepEqual(output('class Dog:\n    pass\nprint(Dog())\n'), ['<__main__.Dog object>']);
});

test('ADR-006 例5：インスタンスは、画面ではクラス名と属性で表示される', () => {
  const dbg = new PyDebugger('class Dog:\n    def __init__(self, name):\n        self.name = name\nd = Dog("Rex")\n');
  const d = dbg.trace[dbg.trace.length - 1].env[0].d;
  const m = createPythonProfile({}).valueModel;
  assert.equal(m.kind(d), 'object');
  assert.equal(m.label(d), 'Dog');
  assert.deepEqual(m.entries(d), [['name', 'Rex']]);
  assert.equal(formatValue(d).replace(/<[^>]+>/g, ''), "Dog{name: 'Rex'}");   // ADR-009 でクラス名を付けた
});

const COUNTDOWN = 'class Countdown:\n    def __init__(self, n):\n        self.n = n\n    def __iter__(self):\n        return self\n'
  + '    def __next__(self):\n        if self.n == 0:\n            raise StopIteration\n        self.n -= 1\n        return self.n + 1\n';

test('ADR-006 例6（追記）：__iter__ と __next__ を書いたクラスは、for・list()・sum()・next() で使える', () => {
  assert.deepEqual(output(COUNTDOWN + 'for x in Countdown(3):\n    print(x)\nprint(list(Countdown(2)), sum(Countdown(4)))\nit = iter(Countdown(1))\nprint(next(it), next(it, "end"))\n'),
    ['3', '2', '1', '[2, 1] 10', '1 end']);
});

test('ADR-006 例7（追記）：for の各回で、「人」のステップは __next__ の中の行に止まり、また for の行に戻る', () => {
  const dbg = new PyDebugger(COUNTDOWN + 'for x in Countdown(1):\n    print(x)\n');
  const stops = [];
  while (!dbg.humanStep().done) {
    const ev = dbg.getCurrentEvent();
    const top = ev.callStack?.at(-1)?.name ?? '';
    if (ev.loc.line >= 4) stops.push(`${ev.loc.line}行目${top ? ` ${top}` : ''}`);
  }
  // 最初の 2 つの 11 行目は、Countdown(1) を作る前と後（間の __init__ の 3 行目は数えない）
  assert.deepEqual(stops, ['11行目', '11行目', '5行目 __iter__', '7行目 __next__', '9行目 __next__', '10行目 __next__', '11行目', '12行目', '7行目 __next__', '8行目 __next__']);
});

// ── ADR-007：import math と input() ─────────────────────────────────────────────
import { DebuggerAdapter } from 'js-visualizer/src/core/debugger-adapter.js';

/** フロントエンドの DebuggerAdapter で、入力欄の内容を渡して実行し、最後の時点のコンソールの表示を返す */
const consoleWith = (src, stdin) => {
  const adapter = new DebuggerAdapter();
  let error = null;
  adapter.addEventListener('error', (e) => { error = e.detail.message; });
  adapter.load(src, { stdin });
  adapter.moveTo(adapter.getTrace().length);
  return { lines: adapter.getState().consoleOutput.map(l => l.text), error };
};

test('ADR-007 例1：input() は入力欄の行を読み、プロンプトの後に読んだ行が表示される', () => {
  const { lines } = consoleWith('name = input("名前: ")\nage = int(input("年齢: "))\nprint(name, age + 1)\n', '太郎\n20\n');
  assert.deepEqual(lines, ['名前: 太郎', '年齢: 20', '太郎 21']);
});

test('ADR-007 例2：入力欄の行が足りないと EOFError になり、入力欄に書くよう案内する', () => {
  const { lines, error } = consoleWith('a = input("1つ目: ")\nb = input("2つ目: ")\n', 'x');
  assert.deepEqual(lines, ['1つ目: x', '2つ目: ']);
  assert.match(error, /^EOFError: 入力が足りません（画面の「入力」の欄に/);
});

test('ADR-007 例3：import math が使え、用意していないモジュールは ModuleNotFoundError になる（使えるモジュールは ADR-013 で増やした）', () => {
  assert.deepEqual(output('import math\nfrom math import sqrt\nprint(math.floor(2.5), sqrt(2) ** 2 > 1.99)\n'), ['2 True']);
  assert.throws(() => new PyDebugger('import numpy\n'), (e) => {
    assert.match(e.message, /^ModuleNotFoundError: モジュール 'numpy' が見つかりません。つづりを確かめてください。別に入れて使うライブラリなら、まだ対応していません（PyVisualizer で import できるのは math・random・time・datetime・collections・copy・statistics・string・asyncio・enum・dataclasses・abc・heapq・itertools・functools・typing・json・re・sys・bisect・operator・threading・queue・concurrent\.futures です）/);   // asyncio は ADR-020、enum・dataclasses・abc は ADR-021、heapq は ADR-013 の追記、itertools・functools・typing は ADR-022、json は ADR-040、re は ADR-041、sys は ADR-044、bisect・operator は ADR-045、threading はスレッドの ADR（ADR-048）で足した
    return true;
  });
});

// ── ADR-008：コード表示のオレンジ（評価中の式）は式にだけ付ける ─────────────

/**
 * 式単位で最初から最後まで進め、各ステップでコード表示にオレンジで示される文字列を返す
 * （コード表示は、イベントに end があるときだけ loc〜end をオレンジにする。JSVisualizer の views/code-view）
 */
const orangeAtEachStep = (src) => {
  const lines = src.split('\n');
  const text = (loc, end) => loc.line === end.line
    ? lines[loc.line - 1].slice(loc.column - 1, end.column)
    : [lines[loc.line - 1].slice(loc.column - 1), ...lines.slice(loc.line, end.line - 1), lines[end.line - 1].slice(0, end.column)].join('\n');
  const dbg = new PyDebugger(src);
  const shown = [];
  for (;;) {
    const ev = dbg.getCurrentEvent();
    shown.push(ev?.loc && ev?.end ? text(ev.loc, ev.end) : null);
    if (dbg.cursor >= dbg.trace.length - 1) break;
    dbg.stepIn();
  }
  return shown;
};

const ADR008_SRC = 'total = 0\nfor i in range(2):\n    if i > 0:\n        total += i\nprint(total)\n';

test('ADR-008 例1：実行した直後は、コードにオレンジの範囲が表示されない', () => {
  assert.equal(orangeAtEachStep(ADR008_SRC)[0], null);
});

test('ADR-008 例2：for 文・if 文に止まっても、文全体はオレンジにならない（オレンジは式だけ）', () => {
  const shown = new Set(orangeAtEachStep(ADR008_SRC).filter(s => s !== null));
  assert.deepEqual([...shown].filter(s => s.includes('\n')), []);
  assert.deepEqual([...shown].sort(), [
    '0', '2', 'i', 'i > 0', 'print', 'print(total)', 'range', 'range(2)', 'total', 'total += i', 'total = 0',
  ]);
});

// ── ADR-009：値の表記の細部と、制御フローのループの else ─────────────

import { formatPlain, formatFrameLabel } from 'js-visualizer/src/utils/format.js';

test('ADR-009 例1：辞書はかっこの内側に空白を入れず、空の辞書は {}、空の集合は set() と表示される', () => {
  const src = 'd = {"a": 1}\ne = {}\ns = set()\n';
  assert.deepEqual(['d', 'e', 's'].map(n => shown(src, n)), ["{'a': 1}", '{}', 'set()']);
});

test('ADR-009 例2：1 要素のタプルは (5,) と表示される（変数のビューと式評価・置換の式の中）', () => {
  const dbg = new PyDebugger('t = (5,)\n');
  const t = dbg.trace[dbg.trace.length - 1].env[0].t;
  assert.equal(shown('t = (5,)\n', 't'), '(5,)');
  assert.equal(formatPlain(t), '(5,)');
});

test('ADR-009 例3：インスタンスはクラス名を付けて Dog{name: \'Rex\'} と表示され、コールスタックの見出しでは Dog{…} になる', () => {
  const src = 'class Dog:\n    def __init__(self, name):\n        self.name = name\nclass Cat:\n    pass\nd = Dog("Rex")\nc = Cat()\n';
  assert.deepEqual(['d', 'c'].map(n => shown(src, n)), ["Dog{name: 'Rex'}", 'Cat{}']);
  const d = new PyDebugger(src).trace.at(-1).env[0].d;
  assert.equal(formatFrameLabel({ name: 'bark', args: [d] }), 'bark(Dog{…})');
});

test('ADR-009 例4：制御フローのビューに for の else が表示され、break で抜けたときは else の中の行が実行されていない', () => {
  const src = 'for x in [1, 2, 3]:\n    if x == 2:\n        break\nelse:\n    print("not found")\nprint("done")\n';
  const dbg = new PyDebugger(src);
  const [global] = new TraceBuilder(dbg.trace, src, dbg.ast).buildCFG();
  const loop = global.items[0];
  assert.equal(loop.type, 'for');
  assert.deepEqual(loop.else_.map(it => [it.label, it.execCount]), [['print("not found")', 0]]);
});

// ── ADR-010：エラーメッセージを表示言語に合わせる（英語は CPython と同じ文面） ─────────────

/** エラーの表示欄に出る文字列（code-editor は言語プロファイルの localizeError で表示言語に合わせる） */
const errorBox = (src, lang, opts = {}) => {
  const profile = createPythonProfile({});
  try { new profile.Debugger(src, { lang, ...opts }); } catch (e) { return profile.localizeError(e.message, lang); }
  return null;
};

test('ADR-010 例1：英語表示では、実行時のエラーが CPython と同じ文面で表示される（日本語表示では従来どおり）', () => {
  const src = 'x = [1, 2, 3]\nprint(x[5])\n';
  assert.equal(errorBox(src, 'en'), 'IndexError: list index out of range (line 2)');
  assert.equal(errorBox(src, 'ja'), 'IndexError: list の範囲外の位置 5 を指定しています（長さ 3）（2行目）');
});

test('ADR-010 例2：英語表示では、構文エラーも英語で表示される', () => {
  assert.equal(errorBox('if x > 1\n    print(x)\n', 'en'), "SyntaxError (line 1): expected ':'");
});

test('ADR-010 例3：英語表示で実行すると、except で捕まえた例外を print した内容も英語になる', () => {
  const src = 'try:\n    int("x")\nexcept ValueError as e:\n    print(e)\n';
  const out = (lang) => joinConsoleLines(new (createPythonProfile({}).Debugger)(src, { lang }).consoleLogs).map(l => l.text);
  assert.deepEqual(out('en'), ["invalid literal for int() with base 10: 'x'"]);
  assert.deepEqual(out('ja'), ["'x' は整数に変換できません"]);
});

test('ADR-010 例4：表示言語を切り替えると、表示中のエラーはもう一度実行しなくても切り替わる', () => {
  const profile = createPythonProfile({});
  let message = null;
  try { new profile.Debugger('print(totl)\n', { lang: 'ja' }); } catch (e) { message = e.message; }
  assert.equal(profile.localizeError(message, 'ja'), "NameError: 'totl' という名前は定義されていません（1行目）");
  assert.equal(profile.localizeError(message, 'en'), "NameError: name 'totl' is not defined (line 1)");
});

test('ADR-010 例5：メソッドの引数の誤りは、CPython と同じくクラス名を付けて表示される', () => {
  const src = 'class A:\n    def __init__(self, x):\n        self.x = x\na = A()\n';
  assert.equal(errorBox(src, 'en'), "TypeError: A.__init__() missing 1 required positional argument: 'x' (line 4)");
  assert.equal(errorBox(src, 'ja'), "TypeError: A.__init__() の引数 'x' が渡されていません（4行目）");
});

test('ADR-010 例6：0 で割ったときの文面は、CPython と同じく演算と型で変わる（日本語にも演算と型を書く）', () => {
  assert.equal(errorBox('x = 0\nprint(7 // x)\n', 'en'), 'ZeroDivisionError: integer division or modulo by zero (line 2)');
  assert.equal(errorBox('x = 0\nprint(7 % x)\n', 'en'), 'ZeroDivisionError: integer modulo by zero (line 2)');
  assert.equal(errorBox('x = 0\nprint(7.0 / x)\n', 'en'), 'ZeroDivisionError: float division by zero (line 2)');
  assert.equal(errorBox('x = 0\nprint(7 // x)\n', 'ja'), 'ZeroDivisionError: 0 で割ることはできません（整数の切り捨て除算）（2行目）');
  assert.equal(errorBox('x = 0\nprint(7 % x)\n', 'ja'), 'ZeroDivisionError: 0 で割った余りは求められません（整数）（2行目）');
  assert.equal(errorBox('x = 0\nprint(7 / x)\n', 'ja'), 'ZeroDivisionError: 0 で割ることはできません（2行目）');
});

test('ADR-010 例7：bytes・except*・型引数は、英語表示でも「まだ対応していません」と英語で表示される', () => {
  assert.equal(errorBox('x = b"ab"\n', 'en'), 'NotImplemented: bytes is not supported yet (line 1)');
  assert.equal(errorBox('try:\n    pass\nexcept* ValueError:\n    pass\n', 'en'), "NotImplemented: 'except*' is not supported yet (line 3)");
  assert.equal(errorBox('def f[T](x):\n    return x\n', 'en'), 'NotImplemented: type parameters ([T]) is not supported yet (line 1)');
});

// ── ADR-011：入門でよく使う書き方 ─────────────

test('ADR-011 例1：型注釈を付けた関数・変数が、そのまま実行できる', () => {
  assert.deepEqual(output('def area(w: int, h: int = 2) -> int:\n    return w * h\nsize: int = area(3)\nprint(size)\n'), ['6']);
});

test('ADR-011 例2：* のアンパック・:=・f"{x=}" が使える', () => {
  const src = 'first, *rest = [1, 2, 3]\nif (n := len(rest)) > 1:\n    print(first, rest, n)\npi = 3.14159\nprint(f"{pi=} {pi = :.2f}")\n';
  assert.deepEqual(output(src), ['1 [2, 3] 2', 'pi=3.14159 pi = 3.14']);
});

test('ADR-011 例3：str.format・map・filter・any・divmod・hex・int(s, 16) などが使える', () => {
  const src = 'print("{} + {} = {:.1f}".format(1, 2, 3))\nprint(list(map(str, [1, 2])), list(filter(None, [0, 3])), any([0, 1]), divmod(7, 2), hex(255), int("ff", 16))\n';
  assert.deepEqual(output(src), ['1 + 2 = 3.0', "['1', '2'] [3] True (3, 1) 0xff 255"]);
});

test('ADR-011 例4：exit() を呼ぶと、エラーにならずにそこで終わる', () => {
  assert.deepEqual(output('print("start")\nexit()\nprint("not reached")\n'), ['start']);
});

test('ADR-011 例5（ADR-018 で変えた）：map に渡した関数は、値を取り出すときに呼ばれる（CPython と同じ）', () => {
  const src = 'def show(x):\n    print("call", x)\n    return x\nm = map(show, [1, 2])\nprint("made")\nprint(list(m))\n';
  assert.deepEqual(output(src), ['made', 'call 1', 'call 2', '[1, 2]']);
});

test('ADR-011 例6：大きな小数・小さな小数は CPython と同じく指数表記になり、書式の丸めも CPython と同じ', () => {
  assert.deepEqual(output('print(1e20, 0.00001, 2.0 ** 70)\nprint(f"{2.675:.2f} {2.5:.0f}")\n'), ['1e+20 1e-05 1.1805916207174113e+21', '2.67 2']);
});

// ── ADR-012：デコレーター・with・match ─────────────

test('ADR-012 例1：自作のデコレーターと、property・staticmethod・classmethod が使える', () => {
  const src = [
    'def loud(f):', '    def w(*a):', '        return f(*a).upper()', '    return w',
    '@loud', 'def greet(name):', '    return "hi " + name',
    'class C:', '    def __init__(self):', '        self._v = 1',
    '    @property', '    def v(self):', '        return self._v',
    '    @v.setter', '    def v(self, x):', '        self._v = x * 10',
    '    @staticmethod', '    def s():', '        return "s"',
    '    @classmethod', '    def k(cls):', '        return cls.__name__',
    'c = C()', 'c.v = 2', 'print(greet("ann"), c.v, C.s(), C.k())', '',
  ].join('\n');
  assert.deepEqual(output(src), ['HI ANN 20 s C']);
});

test('ADR-012 例2：with は __enter__ と __exit__ を呼び、__exit__ が True を返すと例外を止める', () => {
  const src = [
    'class Box:', '    def __enter__(self):', '        print("open")', '        return self',
    '    def __exit__(self, et, ev, tb):', '        print("close", et.__name__ if et else None)', '        return True',
    'with Box() as b:', '    print("inside")', '    1 / 0', 'print("after")', '',
  ].join('\n');
  assert.deepEqual(output(src), ['open', 'inside', 'close ZeroDivisionError', 'after']);
});

test('ADR-012 例3：match のいろいろなパターンが使える', () => {
  const src = [
    'def f(x):', '    match x:',
    '        case 0 | 1:', '            return "small"',
    '        case [a, *rest]:', '            return f"list {a} {rest}"',
    '        case {"name": n}:', '            return "name " + n',
    '        case str() as s if len(s) > 3:', '            return "long " + s',
    '        case _:', '            return "other"',
    'print(f(1), f([5, 6, 7]), f({"name": "ann"}), f("hello"), f("hi"))', '',
  ].join('\n');
  assert.deepEqual(output(src), ['small list 5 [6, 7] name ann long hello other']);
});

test('ADR-012 例4：「人」のステップは、当てはまった case と with … as の代入で止まる', () => {
  const src = [
    'class Box:', '    def __enter__(self):', '        return 7', '    def __exit__(self, *a):', '        return False',
    'with Box() as b:', '    pass',
    'match [1, 2]:', '    case [x]:', '        pass', '    case [x, y]:', '        pass', '',
  ].join('\n');
  const dbg = new PyDebugger(src);
  const stops = [];
  while (!dbg.humanStep().done) {
    const ev = dbg.getCurrentEvent();
    if (ev.nodeType === 'WithBinding' || ev.nodeType === 'CaseBinding') stops.push(`${ev.loc.line}:${ev.nodeType}`);
  }
  assert.deepEqual(stops, ['6:WithBinding', '11:CaseBinding']);
});

test('ADR-012 例5：制御フローのビューは、match の case を if … else の連なりとして描く', () => {
  const src = 'x = 2\nmatch x:\n    case 1:\n        print("one")\n    case 2:\n        print("two")\n';
  const dbg = new PyDebugger(src);
  const [global] = new TraceBuilder(dbg.trace, src, dbg.ast).buildCFG();
  const match = global.items.find(it => it.type === 'seq' && it.children[0].label === 'match x:');
  assert.ok(match, 'match の見出しがある');
  const chain = match.children[1];
  assert.deepEqual([chain.condLabel, chain.execCount, chain.else_[0].condLabel, chain.else_[0].execCount], ['case 1:', 1, 'case 2:', 1]);
  assert.deepEqual(chain.else_[0].then_.map(i => [i.label, i.execCount]), [['print("two")', 1]]);
});

test('ADR-012 例6：open() はまだ使えず、データをプログラムの中に書くよう案内する', () => {
  assert.throws(() => new PyDebugger('with open("data.txt") as f:\n    print(f.read())\n'),
    (e) => { assert.match(e.message, /open\(\) によるファイルの読み書きはまだ対応していません/); return true; });
});

// ── ADR-013：random・time・datetime・collections・copy・statistics・string ─────────────

test('ADR-013 例1：random.seed(整数) を使うと、CPython と同じ乱数の列になる', () => {
  const src = 'import random\nrandom.seed(2026)\nprint([random.randint(1, 6) for _ in range(5)], random.choice("ABC"))\n';
  const expected = execFileSync('python3', ['-I', '-c', src], { encoding: 'utf8' }).trim();
  assert.deepEqual(output(src), [expected]);
});

test('ADR-013 例2：time.sleep() は待たずに、time.time() の時計だけを進める', () => {
  const src = 'import time\nstart = time.time()\ntime.sleep(2)\nprint(round(time.time() - start))\n';
  const t0 = Date.now();
  assert.deepEqual(output(src), ['2']);
  assert.ok(Date.now() - t0 < 1500, '実際には待たない');
});

test('ADR-013 例3：date・timedelta が使え、変数のビューでは年・月・日が見える', () => {
  const src = 'from datetime import date, timedelta\nd = date(2026, 11, 25)\nlater = d + timedelta(days=10)\nprint(later, (later - d).days, later.strftime("%a %b %d"))\n';
  assert.deepEqual(output(src), ['2026-12-05 10 Sat Dec 05']);
  assert.equal(shown(src, 'd'), 'date{year: 2026, month: 11, day: 25}');
});

test('ADR-013 例4：Counter・defaultdict・deque が使え、ビューでもそれと分かる', () => {
  const src = [
    'from collections import Counter, defaultdict, deque',
    'c = Counter("banana")', 'g = defaultdict(list)', 'g["a"].append(1)', 'q = deque([1, 2])', 'q.appendleft(0)',
    'print(c.most_common(1), c["z"], dict(g), q)', '',
  ].join('\n');
  assert.deepEqual(output(src), ["[('a', 3)] 0 {'a': [1]} deque([0, 1, 2])"]);
  assert.deepEqual(['c', 'q'].map(n => shown(src, n)), ["Counter({'b': 1, 'a': 3, 'n': 2})", 'deque([0, 1, 2])']);
});

test('ADR-013 例5：copy.copy は中のリストを共有し、copy.deepcopy は中のリストもコピーする', () => {
  const src = 'import copy\ngrid = [[0], [1]]\na = copy.copy(grid)\nb = copy.deepcopy(grid)\ngrid[0][0] = 9\nprint(a, b, a[0] is grid[0], b[0] is grid[0])\n';
  assert.deepEqual(output(src), ['[[9], [1]] [[0], [1]] True False']);
});

test('ADR-013 例6：statistics・string が使え、import できないモジュールは使えるモジュールの一覧を案内する', () => {
  assert.deepEqual(output('import statistics, string\nprint(statistics.mean([72, 88, 95]), statistics.median([3, 1, 2]), string.digits)\n'), ['85 2 0123456789']);
  assert.throws(() => new PyDebugger('import numpy\n'), (e) => {
    assert.match(e.message, /import できるのは math・random・time・datetime・collections・copy・statistics・string・asyncio・enum・dataclasses・abc・heapq・itertools・functools・typing・json・re・sys・bisect・operator・threading・queue・concurrent\.futures です/);   // asyncio は ADR-020、enum・dataclasses・abc は ADR-021、heapq は ADR-013 の追記、itertools・functools・typing は ADR-022、json は ADR-040、re は ADR-041、sys は ADR-044、bisect・operator は ADR-045、threading はスレッドの ADR（ADR-048）で足した
    return true;
  });
});

test('ADR-013 例7（追記）：heapq でヒープに出し入れでき、リストはヒープの並びになる。空のヒープからは IndexError', () => {
  const src = 'import heapq\nh = []\nfor x in [5, 3, 8, 1]:\n    heapq.heappush(h, x)\nprint(h)\nprint(heapq.heappop(h), heapq.heappop(h), h)\n';
  assert.deepEqual(output(src), ['[1, 3, 8, 5]', '1 3 [5, 8]']);
  assert.equal(shown(src, 'h'), '[5, 8]');
  assert.throws(() => new PyDebugger('import heapq\nheapq.heappop([])\n'), (e) => {
    assert.match(e.message, /^IndexError: /);
    return true;
  });
});

test('ADR-013 例8（追記）：sorted(..., reverse=True) でも、同じ値の要素は元の順のまま', () => {
  const src = 'xs = [(1, "a"), (2, "b"), (1, "c")]\nprint(sorted(xs, key=lambda t: t[0], reverse=True))\n';
  assert.deepEqual(output(src), ["[(2, 'b'), (1, 'a'), (1, 'c')]"]);
});

test('ADR-014 例1：not は and・or より強い（not a and b は (not a) and b）', () => {
  assert.deepEqual(output('a = 0\nb = 5\nprint(not a and b)\nprint(not 1 < 0 and 0)\n'), ['5', '0']);
});

test('ADR-014 例2：小数の // と % は、CPython と同じく商が丸めでずれない', () => {
  assert.deepEqual(output('print(5 // 0.04, 5 % 0.04)\n'), ['124.0 0.0399999999999999']);
});

test('ADR-014 例3：-0.0 の符号を表示する', () => {
  assert.deepEqual(output('print(-(7 / 6 // 5), 0.0 % -5)\n'), ['-0.0 -0.0']);
});

test('ADR-014 例4：小数の整数乗は正確な値に最も近い小数になり、あふれたら OverflowError', () => {
  assert.deepEqual(output('print(144 ** -3)\n'), ['3.3489797668038406e-07']);
  assert.throws(() => new PyDebugger('print(10.0 ** 400)\n'), (e) => e.cause?.pyType === 'OverflowError');
});

// ADR-015：評価器をジェネレーター＋トランポリンにし、再帰の深さの上限を CPython と同じ 1000 段にした（台帳 XR-018）
test('ADR-015 例1：止まる再帰は CPython と同じ深さまで動く（total(998) は動き、total(999) は RecursionError）', () => {
  const src = 'def total(n):\n    if n == 0:\n        return 0\n    return n + total(n - 1)\n\n\nprint(total(998))\n'
    + 'try:\n    total(999)\nexcept RecursionError:\n    print("RecursionError")\n';
  assert.deepEqual(output(src), ['498501', 'RecursionError']);
});

test('ADR-015 例2：組み込み関数に渡した関数の中から呼び出しを重ねる再帰は浅い所で止まり、そのことを説明する', () => {
  // CPython では最後まで動く（900 段）。このツールでは、map が関数を呼び戻すたびに JS のスタックを使う
  const src = 'def f(n):\n    if n == 0:\n        return 0\n    return list(map(f, [n - 1]))[0]\n\n\nprint(f(900))\n';
  assert.throws(() => new PyDebugger(src), (e) => {
    assert.match(e.message, /^RecursionError: 関数の呼び出しが深くなりすぎたため停止しました（組み込み関数（map・sorted など）に渡した関数や/);
    return true;
  });
});

test('ADR-015 例3（追記）：メソッドの再帰も CPython と同じ深さまで動く（self.m(998) は動き、self.m(999) は RecursionError）', () => {
  const src = 'class A:\n    def m(self, n):\n        if n == 0:\n            return 0\n        return n + self.m(n - 1)\n\n\n'
    + 'print(A().m(998))\ntry:\n    A().m(999)\nexcept RecursionError:\n    print("RecursionError")\n';
  assert.deepEqual(output(src), ['498501', 'RecursionError']);
});

// ADR-016：書き込みを数えて、外側のフレームの写しを作らずに済ませる（台帳 XR-019。見える表示は変わらず、速さだけが変わる）
test('ADR-016 例：total(998) と無限の再帰が、すぐに終わる（前は約 5 秒・約 2.5 秒）', () => {
  const total = 'def total(n):\n    if n == 0:\n        return 0\n    return n + total(n - 1)\n\n\nprint(total(998))\n';
  let t = performance.now();
  assert.deepEqual(output(total), ['498501']);
  const ms1 = performance.now() - t;
  t = performance.now();
  assert.throws(() => new PyDebugger('def f(n):\n    return f(n + 1)\n\n\nf(0)\n'), /RecursionError/);
  const ms2 = performance.now() - t;
  // 手元の Node で 0.1 秒・0.06 秒（追跡なしでは 4.1 秒・1.6 秒）。CI やテストを並べて流すときの遅れを見込んで、ゆるく比べる
  assert.ok(ms1 < 2000 && ms2 < 1000, `total(998) ${ms1.toFixed(0)} ms・無限の再帰 ${ms2.toFixed(0)} ms`);
});

// ADR-017：利用者の __hash__・__eq__ を持つインスタンスを dict・set のキーにする（CPython と同じ）
const POINT = 'class Point:\n    def __init__(self, x, y):\n        self.x = x\n        self.y = y\n\n'
  + '    def __eq__(self, other):\n        return self.x == other.x and self.y == other.y\n\n'
  + '    def __hash__(self):\n        return hash((self.x, self.y))\n\n\n';

test('ADR-017 例1：__hash__ と __eq__ を書いたクラスのインスタンスは、別に作った等しいインスタンスでも同じキー', () => {
  assert.deepEqual(output(POINT + 'd = {Point(1, 2): "a"}\nprint(d[Point(1, 2)], Point(1, 2) in {Point(1, 2)}, len({Point(0, 0), Point(0, 0)}))\n'),
    ['a True 1']);
});

test('ADR-017 例2：__eq__ だけを書いたクラスは、辞書のキーにできない（unhashable）', () => {
  const src = 'class Card:\n    def __eq__(self, other):\n        return True\n\n\nd = {Card(): 1}\n';
  assert.throws(() => new PyDebugger(src), /TypeError: Card は辞書のキーに使えません（unhashable type: 'Card'）/);
});

test('ADR-017 例3：hash() は、書いた __hash__ の値を返す', () => {
  assert.deepEqual(output(POINT + 'print(hash(Point(1, 2)) == hash((1, 2)))\n'), ['True']);
});

// ── ADR-018：ジェネレーター（yield・next・ジェネレーター式）。ジェネレーター関数は実行の流れとして記録する ─────────────

const COUNT_UP = 'def count_up(n):\n    i = 0\n    while i < n:\n        yield i\n        i += 1\n\n\n';

test('ADR-018 例1：yield を書いた関数は、next() のたびに次の yield まで進み、その値を返す', () => {
  assert.deepEqual(output(COUNT_UP + 'g = count_up(3)\nprint(next(g), next(g))\nprint(list(g))\nprint(sum(count_up(4)))\n'), ['0 1', '[2]', '6']);
});

test('ADR-018 例2：「人」の単位で進めると、ジェネレーターの中の各行で止まり、その間はコールスタックの上にジェネレーターのフレームがある', () => {
  const dbg = new PyDebugger(COUNT_UP + 'g = count_up(2)\nprint(next(g))\nprint(next(g))\n');
  const stops = [];
  while (!dbg.humanStep().done) {
    const ev = dbg.getCurrentEvent();
    stops.push(`${ev.loc.line}${ev.callStack.length ? ' ' + ev.callStack.map(c => c.name).join('>') : ''}`);
  }
  assert.deepEqual([...new Set(stops)], ['8', '9', '2 count_up', '3 count_up', '4 count_up', '10', '5 count_up']);
  // 1 回目の next() の中で while の条件（3 行目）と yield（4 行目）でも止まる
  assert.deepEqual(stops.slice(stops.indexOf('2 count_up'), stops.indexOf('2 count_up') + 4), ['2 count_up', '2 count_up', '3 count_up', '4 count_up']);
});

test('ADR-018 例3：yield で止まっている間、ジェネレーターは止まっている流れとして、その時の変数を持つ', () => {
  const dbg = new PyDebugger(COUNT_UP + 'g = count_up(2)\nprint(next(g))\nprint("after")\n');
  const ev = dbg.trace.find(e => e.loc?.line === 10);
  const gen = ev.flows.find(f => f.kind === 'generator');
  assert.equal(gen.name, 'gen: count_up(2)');
  assert.equal(gen.state, 'waiting');
  assert.deepEqual({ n: gen.vars[0].n, i: gen.vars[0].i }, { n: 2, i: 0 });
});

test('ADR-018 例4：send() で値を送り、yield の式の値として受け取れる。終わったジェネレーターの next() は StopIteration', () => {
  const src = [
    'def acc():', '    total = 0', '    while True:', '        x = yield total', '        total += x', '',
    'a = acc()', 'next(a)', 'print(a.send(5), a.send(3))',
    'g = (c for c in "ab")', 'print(next(g), next(g))',
    'try:', '    next(g)', 'except StopIteration:', '    print("end")', '',
  ].join('\n');
  assert.deepEqual(output(src), ['5 8', 'a b', 'end']);
});

/** 「人」の単位で最後まで進めて、止まった行（ジェネレーターの中は「行 g」）を並べる */
function humanStops(src) {
  const dbg = new PyDebugger(src);
  const stops = [];
  while (!dbg.humanStep().done) {
    const ev = dbg.getCurrentEvent();
    stops.push(`${ev.loc.line}${ev.flow != null && ev.flow !== 1 ? ' g' : ''}`);
  }
  return stops;
}
const count = (xs, x) => xs.filter(v => v === x).length;
const GEN3 = 'def gen():\n    i = 0\n    while i < 3:\n        yield i\n        i += 1\n\n';

test('ADR-018 例7（台帳 XR-040）：for でジェネレーターを回すとき、本体の print(v) の行には 1 回に 1 度だけ止まる', () => {
  const stops = humanStops(GEN3 + 'for v in gen():\n    print(v)\n');
  assert.equal(count(stops, '8'), 3);
  assert.equal(count(stops, '3 g'), 4);   // while の条件には毎回止まる（最後の i < 3 が偽の回も）
});

test('ADR-018 例8（台帳 XR-040）：別の関数の中から next() で再開しても、ジェネレーターの while の条件に止まる', () => {
  const stops = humanStops(GEN3 + 'def f(g):\n    return next(g)\n\ng = gen()\na = next(g)\nb = f(g)\nc = next(g)\n');
  assert.equal(count(stops, '3 g'), 3);
  // f の中から再開した回：止まっていた yield（4 行目）から続き、i += 1（5 行目）の後に while の条件（3 行目）、yield（4 行目）
  const k = stops.indexOf('8');
  assert.deepEqual(stops.slice(k).filter(s => s.endsWith('g')).slice(0, 5), ['4 g', '5 g', '5 g', '3 g', '4 g']);
});

test('ADR-018 例9（台帳 XR-040）：yield from で内側のジェネレーターに任せて止まっている外側は、yield from の行で止まっている', () => {
  const src = 'def inner():\n    yield 1\n    yield 2\n\ndef outer():\n    yield from inner()\n    yield 3\n\ng = outer()\na = next(g)\nb = next(g)\nc = next(g)\n';
  const dbg = new PyDebugger(src);
  const outerLine = (line) => dbg.trace.find(e => e.phase === 'exit' && e.nodeType === 'AssignmentExpression' && e.loc.line === line)
    .flows.find(f => f.name === 'gen: outer()').loc.line;
  assert.deepEqual([outerLine(10), outerLine(11), outerLine(12)], [6, 6, 7]);
});

// ── ADR-020：async／await と asyncio ─────────────────────────────────────────

const WORK = 'import asyncio\n\nasync def work(name, n):\n    print("start", name)\n    await asyncio.sleep(n)\n    print("end", name)\n    return name * 2\n\n';
const RUN_MAIN = '\nasyncio.run(main())\n';

test('ADR-020 例1：gather で 2 つのコルーチンを同時に待つと、短い方が先に終わり、結果は渡した順のリスト', () => {
  const src = WORK + 'async def main():\n    r = await asyncio.gather(work("b", 0.1), work("c", 0))\n    print(r)\n' + RUN_MAIN;
  assert.deepEqual(output(src), ['start b', 'start c', 'end c', 'end b', "['bb', 'cc']"]);
});

test('ADR-020 例2：create_task で作ったタスクは、作った行ではまだ動かず、main が await で止まったときに動き始める', () => {
  const src = WORK + 'async def main():\n    t = asyncio.create_task(work("a", 0.2))\n    print("made")\n    await t\n' + RUN_MAIN;
  assert.deepEqual(output(src), ['made', 'start a', 'end a']);
});

test('ADR-020 例3：async 関数を呼んだだけでは本体は動かず、コルーチンができる。await で初めて動く', () => {
  const src = WORK + 'async def main():\n    c = work("x", 0)\n    print(c)\n    await c\n' + RUN_MAIN;
  assert.deepEqual(output(src), ['<coroutine object work>', 'start x', 'end x']);
});

test('ADR-020 例4：await で待っているタスクは、止まっている流れとして、その時の変数を持つ', () => {
  const src = WORK + 'async def main():\n    r = await asyncio.gather(work("b", 0.1), work("c", 0))\n    print(r)\n' + RUN_MAIN;
  const dbg = new PyDebugger(src);
  // c が終わって「end c」を出す所（6 行目）で、b のタスクは 5 行目の await で待っている
  const ev = dbg.trace.find(e => e.loc?.line === 6 && e.flows?.some(f => f.name === "task: work('c', 0)" && f.state === 'running') && e.callStack.at(-1)?.name === 'work');
  const b = ev.flows.find(f => f.name === "task: work('b', 0.1)");
  assert.equal(b.kind, 'async');
  assert.equal(b.state, 'waiting');
  assert.equal(b.wait, 'await');
  assert.equal(b.loc.line, 5);
  assert.equal(b.vars[0].name, 'b');
  assert.equal(String(b.vars[0].n), '0.1');
});

test('ADR-020 例5：「人」の単位で進めると、await で止まる直前にも止まり、次の 1 歩は待ち行列で次に動くタスクの行になる', () => {
  const src = WORK + 'async def main():\n    r = await asyncio.gather(work("b", 0.1), work("c", 0))\n    print(r)\n' + RUN_MAIN;
  const dbg = new PyDebugger(src);
  const stops = [];
  while (!dbg.humanStep().done) {
    const ev = dbg.getCurrentEvent();
    const flow = ev.flows?.find(f => f.id === ev.flow);
    stops.push(`${ev.loc.line}${flow && flow.kind === 'async' ? ` ${flow.name}` : ''}`);
  }
  const k = stops.indexOf("5 task: work('b', 0.1)");
  assert.ok(k >= 0, stops.join(' / '));
  assert.equal(stops[k + 1], "4 task: work('c', 0)");
});

test('ADR-020 例6：async でない関数の中の await は構文エラー（英語は CPython と同じ）', () => {
  const src = 'async def g():\n    pass\n\ndef h():\n    await g()\n';
  assert.equal(errorBox(src, 'ja'), '構文エラー（5行目）: await は async def の関数の中でだけ使えます');
  assert.equal(errorBox(src, 'en'), "SyntaxError (line 5): 'await' outside async function");
});

test('ADR-020 例7：誰も set() しない Event を待つと、進められるものがないエラーで止まる（CPython は終わらない）', () => {
  const src = 'import asyncio\n\nasync def main():\n    ev = asyncio.Event()\n    await ev.wait()\n' + RUN_MAIN;
  assert.throws(() => new PyDebugger(src), (e) => {
    assert.match(e.message, /^RuntimeError: すべてのタスクが待ったままで、進められるものがありません/);
    return true;
  });
});

test('ADR-020 例8：await しなかったコルーチンと、結果を取り出さなかったタスクの例外は、プログラムの終わりに CPython と同じ文で知らせる', () => {
  const src = 'import asyncio\n\nasync def bad():\n    raise ValueError("boom")\n\nasync def main():\n    bad()\n    asyncio.create_task(bad())\n    await asyncio.sleep(0)\n' + RUN_MAIN + 'print("end")\n';
  const logs = joinConsoleLines(new PyDebugger(src).consoleLogs);
  assert.deepEqual(logs.filter(l => l.level !== 'warn').map(l => l.text), ['end']);
  assert.deepEqual(logs.filter(l => l.level === 'warn').map(l => l.text), [
    'Task exception was never retrieved',
    "future: <Task finished name='Task-2' coro=<bad()> exception=ValueError('boom')>",
    '（タスク Task-2 の中で起きた例外 ValueError を、await も result() もしないまま、プログラムが終わりました）',
    "RuntimeWarning: coroutine 'bad' was never awaited",
    '（コルーチン bad() を作りましたが、await もタスクにもしなかったので、中身は動いていません）',
  ]);
});

// ── ADR-021：enum・dataclasses・abc ───────────────────────────────────────────

const COLOR = 'from enum import Enum\n\nclass Color(Enum):\n    RED = 1\n    GREEN = 2\n\n';
const DC_POINT = 'from dataclasses import dataclass\n\n@dataclass\nclass P:\n    x: int\n    y: int = 0\n\n';

test('ADR-021 例1：列挙型のメンバーは Color.RED と表示され、値からも名前からも引ける', () => {
  assert.deepEqual(output(COLOR + 'print(Color.RED, repr(Color.GREEN), Color(2).name, Color["RED"].value, len(Color))\n'),
    ['Color.RED <Color.GREEN: 2> GREEN 1 2']);
});

test('ADR-021 例2：変数のビューでは、列挙型のメンバーは name と value を持つ箱、dataclass のインスタンスはフィールドを持つ箱', () => {
  assert.equal(shown(COLOR + 'c = Color.RED\n', 'c'), "Color{name: 'RED', value: 1}");
  assert.equal(shown(DC_POINT + 'p = P(1)\n', 'p'), 'P{x: 1, y: 0}');
});

test('ADR-021 例3：@dataclass を付けたクラスは、型注釈を書いたフィールドから表示と比較ができる', () => {
  assert.deepEqual(output(DC_POINT + 'print(P(1), P(1, 2) == P(1, 2), P(y=3, x=0))\n'), ['P(x=1, y=0) True P(x=0, y=3)']);
});

test('ADR-021 例4：dataclass の __init__ はステップで止まらず（フレームを作らない）、__post_init__ は利用者の関数として止まる', () => {
  const src = DC_POINT.replace('    y: int = 0\n', '    y: int = 0\n\n    def __post_init__(self):\n        self.y = self.x * 2\n') + 'p = P(3)\nprint(p)\n';
  const dbg = new PyDebugger(src);
  const stops = [];
  while (!dbg.humanStep().done) {
    const ev = dbg.getCurrentEvent();
    stops.push(`${ev.loc.line}${ev.callStack.length ? ' ' + ev.callStack.map(c => c.name).join('>') : ''}`);
  }
  assert.ok(stops.includes('9 __post_init__'), stops.join(' / '));
  assert.ok(!stops.some(s => s.includes('__init__ ') || s.endsWith(' __init__')), stops.join(' / '));
  assert.deepEqual(output(src), ['P(x=3, y=6)']);
});

test('ADR-021 例5：抽象メソッドを実装していないクラスのインスタンスを作るとエラー（英語は CPython 3.12 と同じ）', () => {
  const src = 'from abc import ABC, abstractmethod\n\nclass Shape(ABC):\n    @abstractmethod\n    def area(self): ...\n\ns = Shape()\n';
  assert.equal(errorBox(src, 'ja'), 'TypeError: 抽象クラス Shape はインスタンスを作れません（抽象メソッド \'area\' を実装していません）（7行目）');
  assert.equal(errorBox(src, 'en'), "TypeError: Can't instantiate abstract class Shape without an implementation for abstract method 'area' (line 7)");
});

test('ADR-021 例6：... は本体に書けて、変数に入れると変数のビューで Ellipsis と表示される', () => {
  assert.equal(shown('def f():\n    ...\n\nf()\nx = ...\n', 'x'), 'Ellipsis');
});

test('ADR-021 例7：Flag などまだ扱わない列挙型を基底にすると「まだ対応していません」（IntEnum・StrEnum は ADR-024 で入れた）', () => {
  const src = 'from enum import Flag\n\nclass N(Flag):\n    ONE = 1\n';
  assert.equal(errorBox(src, 'ja'), 'NotImplemented: enum.Flag はまだ対応していません（3行目）');
  assert.equal(errorBox(src, 'en'), 'NotImplemented: enum.Flag is not supported yet (line 3)');
});

// ── ADR-022：itertools・functools・typing ─────────────

test('ADR-022 例1：itertools の combinations・groupby が使え、結果は CPython と同じ', () => {
  const src = 'from itertools import combinations, groupby\nprint(list(combinations("abc", 2)))\nprint([(k, len(list(g))) for k, g in groupby("aaabcc")])\n';
  assert.deepEqual(output(src), ["[('a', 'b'), ('a', 'c'), ('b', 'c')]", "[('a', 3), ('b', 1), ('c', 2)]"]);
});

test('ADR-022 例2：@lru_cache を付けた fib(30) は、キャッシュに当たった呼び出しには入らない（fib のフレームは 31 個）', () => {
  const src = 'from functools import lru_cache\n@lru_cache(maxsize=None)\ndef fib(n):\n    if n < 2:\n        return n\n    return fib(n - 1) + fib(n - 2)\nprint(fib(30))\n';
  assert.deepEqual(output(src), ['832040']);
  const dbg = new PyDebugger(src);
  const frames = new Set();
  for (const ev of dbg.trace) for (const f of ev.callStack ?? []) if (f.name === 'fib') frames.add(f.callId);
  assert.equal(frames.size, 31);
});

test('ADR-022 例3：typing の型を値として使え（型の別名・Optional）、型注釈は評価しない', () => {
  const src = 'from typing import Optional\nVector = list[float]\ndef mean(xs: Vector) -> Optional[float]:\n    return sum(xs) / len(xs) if xs else None\nprint(Vector, Optional[float], mean([1.0, 2.0]))\n';
  assert.deepEqual(output(src), ['list[float] typing.Optional[float] 1.5']);
  assert.equal(shown(src, 'Vector'), 'list[float]');
});

// ── ADR-023：名前付きタプル（collections.namedtuple・typing.NamedTuple） ─────────────
import { pythonValueModel } from '../src/lang/python.js';

test('ADR-023 例1：namedtuple で作った値は、フィールドの名前で読め、print では Point(x=3, y=4) と出る', () => {
  const src = 'from collections import namedtuple\nPoint = namedtuple("Point", "x y")\np = Point(3, 4)\nprint(p, p.x + p.y, p[0])\n';
  assert.deepEqual(output(src), ['Point(x=3, y=4) 7 3']);
});

test('ADR-023 例2：class Employee(NamedTuple) に既定値とメソッドを書ける', () => {
  const src = 'from typing import NamedTuple\nclass Employee(NamedTuple):\n    name: str\n    dept: str = "dev"\n    def title(self):\n        return self.name + "/" + self.dept\ne = Employee("ann")\nprint(e, e.title())\n';
  assert.deepEqual(output(src), ["Employee(name='ann', dept='dev') ann/dev"]);
});

test('ADR-023 例3：変数のビューでは Point(3, 4)、メモリのビューではクラスの名前 Point とフィールドの名前 x・y で見せる（1 つだけのフィールドに , を付けない）', () => {
  const src = 'from collections import namedtuple\nPoint = namedtuple("Point", "x y")\np = Point(3, 4)\none = namedtuple("One", "v")(7)\n';
  assert.equal(shown(src, 'p'), 'Point(3, 4)');
  assert.equal(shown(src, 'one'), 'One(7)');
  const dbg = new PyDebugger(src);
  const p = dbg.trace[dbg.trace.length - 1].env[0].p;
  assert.equal(pythonValueModel.label(p), 'Point');
  assert.deepEqual(pythonValueModel.entries(p), [['x', 3], ['y', 4]]);
});

// ── ADR-024：IntEnum・StrEnum ─────────────
test('ADR-024 例1：IntEnum のメンバーは整数として計算・比較・添字に使え、print では値（3）が出る', () => {
  const src = 'from enum import IntEnum\nclass Priority(IntEnum):\n    LOW = 1\n    HIGH = 3\nh = Priority.HIGH\nprint(h, repr(h), h + 1, h > Priority.LOW, ["a", "b", "c", "d"][h], sorted([2, h, Priority.LOW]))\n';
  assert.deepEqual(output(src), ['3 <Priority.HIGH: 3> 4 True d [<Priority.LOW: 1>, 2, <Priority.HIGH: 3>]']);
});

test('ADR-024 例2：StrEnum の auto() は名前を小文字にした文字列で、文字列のメソッドと == "red" が使える', () => {
  const src = 'from enum import StrEnum, auto\nclass Color(StrEnum):\n    RED = auto()\n    GREEN = auto()\nprint(Color.RED, Color.RED == "red", Color.GREEN.upper(), "/".join(Color))\n';
  assert.deepEqual(output(src), ['red True GREEN red/green']);
});

test('ADR-024 例3：IntEnum のメンバーに整数にできない値を書くと ValueError（CPython と同じ）', () => {
  const src = 'from enum import IntEnum\nclass Size(IntEnum):\n    SMALL = "s"\n';
  assert.equal(errorBox(src, 'en'), "ValueError: invalid literal for int() with base 10: 's' (line 2)");
});

// ── ADR-025：int・float のメソッドと属性 ─────────────
test('ADR-025 例1：int の bit_length()・bit_count() と、属性 real・numerator・denominator が使える', () => {
  const src = 'n = 13\nprint(n.bit_length(), n.bit_count(), (2 ** 100).bit_length(), n.real, n.numerator, n.denominator)\n';
  assert.deepEqual(output(src), ['4 3 101 13 13 1']);
});

test('ADR-025 例2：float の is_integer() と as_integer_ratio()（ちょうどの分数）', () => {
  const src = 'print((2.0).is_integer(), (2.5).is_integer(), (0.75).as_integer_ratio(), (0.1).as_integer_ratio())\n';
  assert.deepEqual(output(src), ['True False (3, 4) (3602879701896397, 36028797018963968)']);
});

test('ADR-025 例3：int のメソッドに引数を渡すと TypeError（CPython と同じ文面）', () => {
  const src = 'n = 5\nprint(n.bit_length(2))\n';
  assert.equal(errorBox(src, 'en'), 'TypeError: int.bit_length() takes no arguments (1 given) (line 2)');
});

// ── ADR-026：functools.cached_property ─────────────
test('ADR-026 例1：cached_property のメソッドは初めて引いたときだけ呼ばれ、2 回目からは入れておいた値が出る', () => {
  const src = 'from functools import cached_property\nclass Circle:\n    def __init__(self, r):\n        self.r = r\n    @cached_property\n    def area(self):\n        print("計算")\n        return 3 * self.r * self.r\nc = Circle(2)\nprint(c.area)\nprint(c.area)\n';
  assert.deepEqual(output(src), ['計算', '12', '12']);
});

test('ADR-026 例2：初めて引いた後は、結果がインスタンスの属性（__dict__）に入り、del で消すと次に引いたとき計算し直す', () => {
  const src = 'from functools import cached_property\nclass Circle:\n    def __init__(self, r):\n        self.r = r\n    @cached_property\n    def area(self):\n        return 3 * self.r * self.r\nc = Circle(2)\nprint(c.__dict__)\nc.area\nprint(c.__dict__)\nc.r = 10\ndel c.area\nprint(c.area)\n';
  assert.deepEqual(output(src), ["{'r': 2}", "{'r': 2, 'area': 12}", '300']);
});

// ── ADR-027：vars() とインスタンスの __dict__ ─────────────
test('ADR-027 例1：vars(p) はインスタンスの属性の辞書で、その辞書を書き換えるとインスタンスの属性も変わる', () => {
  const src = 'class Point:\n    def __init__(self, x, y):\n        self.x = x\n        self.y = y\np = Point(1, 2)\nprint(vars(p))\nd = vars(p)\nd["z"] = 3\nprint(p.z, vars(p) is p.__dict__)\n';
  assert.deepEqual(output(src), ["{'x': 1, 'y': 2}", '3 True']);
});

test('ADR-027 例2：self.__dict__.update(options) で、キーワード引数をまとめて属性にできる', () => {
  const src = 'class Config:\n    def __init__(self, **options):\n        self.__dict__.update(options)\nc = Config(debug=True, level=3)\nprint(c.debug, c.level)\n';
  assert.deepEqual(output(src), ['True 3']);
});

test('ADR-027 例3：クラスを渡す vars() は「まだ対応していません」（引数のない vars() は ADR-032 で入れた）', () => {
  assert.equal(errorBox('class A:\n    pass\nprint(vars(A))\n', 'en'), 'NotImplemented: vars() of a class is not supported yet (line 3)');
});

// ── ADR-028：itertools.tee ─────────────
test('ADR-028 例1：tee で分けた 2 つのイテレーターは、それぞれ先頭から全部の値を読める', () => {
  const src = 'from itertools import tee\na, b = tee(iter([1, 2, 3]))\nprint(next(a), list(b), list(a))\n';
  assert.deepEqual(output(src), ['1 [1, 2, 3] [2, 3]']);
});

test('ADR-028 例2：元のジェネレーターは、どちらかが初めて読む値のところで 1 回だけ進む', () => {
  const src = 'from itertools import tee\ndef gen():\n    for k in range(2):\n        print("make", k)\n        yield k\na, b = tee(gen())\nprint(list(a))\nprint(list(b))\n';
  assert.deepEqual(output(src), ['make 0', 'make 1', '[0, 1]', '[0, 1]']);
});

test('ADR-028 例3：組み込みの型の __name__ はモジュールの名前を除く（type(chain(...)).__name__ は chain）', () => {
  const src = 'import itertools, functools\nprint(type(itertools.tee([1])[0]).__name__, type(itertools.chain([1])).__name__, type(functools.partial(print)).__name__)\n';
  assert.deepEqual(output(src), ['_tee chain partial']);
});

// ── ADR-029：class C(str, Enum)・class N(int, Enum) ─────────────
test('ADR-029 例1：class Color(str, Enum) のメンバーは文字列として比べ・メソッドが使え、print では Color.RED と出る', () => {
  const src = 'from enum import Enum\nclass Color(str, Enum):\n    RED = "red"\nprint(Color.RED, Color.RED == "red", Color.RED.upper(), repr(Color.RED))\n';
  assert.deepEqual(output(src), ["Color.RED True RED <Color.RED: 'red'>"]);
});

test('ADR-029 例2：class Level(int, Enum) のメンバーは整数として計算でき、MRO に int が入る', () => {
  const src = 'from enum import Enum\nclass Level(int, Enum):\n    LOW = 1\n    HIGH = 3\nprint(Level.HIGH + 1, Level.HIGH > Level.LOW, Level.__mro__)\n';
  assert.deepEqual(output(src), ["4 True (<enum 'Level'>, <class 'int'>, <enum 'Enum'>, <class 'object'>)"]);
});

test('ADR-029 例3：列挙型のない class MyInt(int) は「まだ対応していません」', () => {
  assert.equal(errorBox('class MyInt(int):\n    pass\n', 'en'), 'NotImplemented: a class with the built-in type int as a base is not supported yet (line 1)');
});

// ── ADR-030：functools.singledispatch ─────────────
test('ADR-030 例1：最初の引数の型で呼ぶ関数が選ばれ、型注釈（x: int）でも register(str) でも登録できる', () => {
  const src = 'from functools import singledispatch\n@singledispatch\ndef show(x):\n    return "other"\n@show.register\ndef _(x: int):\n    return "int"\n@show.register(str)\ndef _(x):\n    return "str"\nprint(show(1), show("a"), show(1.5), show(True))\n';
  assert.deepEqual(output(src), ['int str other int']);
});

test('ADR-030 例2：自分のクラスは継承をたどって選ばれる（Circle は Shape に登録した関数）', () => {
  const src = 'from functools import singledispatch\nclass Shape:\n    pass\nclass Circle(Shape):\n    pass\n@singledispatch\ndef name(s):\n    return "?"\n@name.register\ndef _(s: Shape):\n    return "shape"\nprint(name(Circle()), name(3))\n';
  assert.deepEqual(output(src), ['shape ?']);
});

test('ADR-030 例3：型注釈のない関数に @register を付けると TypeError', () => {
  const src = 'from functools import singledispatch\n@singledispatch\ndef show(x):\n    return x\n@show.register\ndef _(x):\n    return x\n';
  assert.equal(errorBox(src, 'en'), 'TypeError: Invalid first argument to `register()`: <function _>. Use either `@register(some_class)` or plain `@register` on an annotated function. (line 5)');
});

// ── ADR-031：dict.update のキーワード引数・組の並び ─────────────
test('ADR-031 例1：d.update にキーワード引数と (キー, 値) の組の並びを渡せる', () => {
  const src = 'd = {"a": 1}\nd.update(b=2)\nd.update([("c", 3)], a=0)\nprint(d)\n';
  assert.deepEqual(output(src), ["{'a': 0, 'b': 2, 'c': 3}"]);
});

test('ADR-031 例2：keys() と __getitem__ を持つ自作のクラスは辞書として読む', () => {
  const src = 'class Pairs:\n    def keys(self):\n        return ["u"]\n    def __getitem__(self, k):\n        return k * 2\nd = {}\nd.update(Pairs())\nprint(d)\n';
  assert.deepEqual(output(src), ["{'u': 'uu'}"]);
});

test('ADR-031 例3：組の長さが 2 でないと、何番目の要素かを書いた ValueError', () => {
  assert.equal(errorBox('d = {}\nd.update([("a", 1), ("b", 2, 3)])\n', 'en'), 'ValueError: dictionary update sequence element #1 has length 3; 2 is required (line 2)');
});

// ── ADR-032：locals()・globals()・引数のない vars()・dir()、__name__ ─────────────
test('ADR-032 例1：関数の中の locals() は引数とローカル変数の辞書（format(**locals()) が使える）', () => {
  const src = 'def describe(name, age=20):\n    label = "adult"\n    return "{name} ({age}, {label})".format(**locals())\nprint(describe("Ann"), sorted(vars()))\n';
  assert.deepEqual(output(src), ["Ann (20, adult) ['describe']"]);
});

test('ADR-032 例2：globals() に書くとモジュールの変数が変わる', () => {
  const src = 'def bump():\n    globals()["counter"] = globals().get("counter", 0) + 1\nbump()\nbump()\nprint(counter, "bump" in dir())\n';
  assert.deepEqual(output(src), ['2 True']);
});

test('ADR-032 例3：if __name__ == "__main__": の中が実行される', () => {
  assert.deepEqual(output('if __name__ == "__main__":\n    print("main", __name__)\n'), ['main __main__']);
});

test('ADR-032 例4（ADR-035・036 で変更）：dir() に組み込みの関数を渡す形は「まだ対応していません」', () => {
  assert.equal(errorBox('print(dir(print))\n', 'en'), "NotImplemented: dir() of a built-in value ('builtin_function_or_method') is not supported yet (line 1)");
});

// ── ADR-033：functools.singledispatchmethod ─────────────
test('ADR-033 例1：メソッドの self の次の引数の型で、呼ぶ関数が選ばれる', () => {
  const src = 'from functools import singledispatchmethod\nclass Fmt:\n    @singledispatchmethod\n    def show(self, x):\n        return "other"\n    @show.register\n    def _(self, x: int):\n        return "int"\n    @show.register(list)\n    def _(self, x):\n        return "list"\nf = Fmt()\nprint(f.show(1), f.show([1]), f.show("a"))\n';
  assert.deepEqual(output(src), ['int list other']);
});

test('ADR-033 例2：派生クラスの本体で @Base.show.register と書くと、基底のクラスにも効く', () => {
  const src = 'from functools import singledispatchmethod\nclass Base:\n    @singledispatchmethod\n    def show(self, x):\n        return "other"\nclass Sub(Base):\n    @Base.show.register\n    def _(self, x: str):\n        return "str"\nprint(Sub().show("a"), Base().show("b"))\n';
  assert.deepEqual(output(src), ['str str']);
});

test('ADR-033 例3：classmethod に重ねる形は「まだ対応していません」', () => {
  const src = 'from functools import singledispatchmethod\nclass A:\n    @singledispatchmethod\n    @classmethod\n    def make(cls, x):\n        return x\n';
  assert.equal(errorBox(src, 'en'), 'NotImplemented: singledispatchmethod over classmethod or staticmethod is not supported yet (line 3)');
});

// ── ADR-034：辞書の ** 展開 ─────────────
test('ADR-034 例1：{**defaults, **options} で辞書をまとめられ、後に書いたキーが勝つ', () => {
  const src = 'defaults = {"color": "red", "size": 1}\noptions = {"size": 3}\nprint({**defaults, **options}, {**defaults, "size": 0})\n';
  assert.deepEqual(output(src), ["{'color': 'red', 'size': 3} {'color': 'red', 'size': 0}"]);
});

test('ADR-034 例2：keys() と __getitem__ を持つ自作のクラスも ** で展開できる（関数の呼び出しの ** も）', () => {
  const src = 'class Pairs:\n    def keys(self):\n        return ["u"]\n    def __getitem__(self, k):\n        return k * 2\ndef show(**kw):\n    return kw\nprint({**Pairs()}, show(**Pairs()))\n';
  assert.deepEqual(output(src), ["{'u': 'uu'} {'u': 'uu'}"]);
});

test('ADR-034 例3：** の後ろが辞書でないと TypeError', () => {
  assert.equal(errorBox('pairs = [("a", 1)]\nd = {**pairs}\n', 'en'), "TypeError: 'list' object is not a mapping (line 2)");
});

// ── ADR-035：dir(obj) ─────────────
test('ADR-035 例1：自作のクラスのインスタンスの属性とメソッドの名前が並ぶ', () => {
  const src = 'class Point:\n    def __init__(self):\n        self.x = 1\n        self.y = 2\n    def move(self):\n        pass\np = Point()\nprint([n for n in dir(p) if not n.startswith("_")], dir(p)[:2])\n';
  assert.deepEqual(output(src), ["['move', 'x', 'y'] ['__class__', '__delattr__']"]);
});

test('ADR-035 例2：クラスに __dir__ があれば、その結果を並べ替えたもの', () => {
  const src = 'class Box:\n    def __dir__(self):\n        return ["size", "open"]\nprint(dir(Box()))\n';
  assert.deepEqual(output(src), ["['open', 'size']"]);
});

test('ADR-035 例3（ADR-036 で変更）：組み込みの関数を渡す形は「まだ対応していません」', () => {
  assert.equal(errorBox('print(dir(len))\n', 'en'), "NotImplemented: dir() of a built-in value ('builtin_function_or_method') is not supported yet (line 1)");
});

test('ADR-035 例4（ADR-036 で変更）：__slots__ のあるクラスを渡す形は「まだ対応していません」', () => {
  const src = 'class S:\n    __slots__ = ("a",)\nprint(dir(S()))\n';
  assert.equal(errorBox(src, 'en'), "NotImplemented: dir() of class 'S' or its instances is not supported yet (enums mixed with int or str, named tuples, classes with __slots__, etc.) (line 3)");
});

// ── ADR-036：dir() の組み込みの値・例外・dataclass・列挙型 ─────────────
test('ADR-036 例1：組み込みの値を渡すと、CPython と同じメソッドの名前が並ぶ', () => {
  const src = 's = "abc"\nprint([n for n in dir(s) if not n.startswith("_")][:5])\n';
  assert.deepEqual(output(src), ["['capitalize', 'casefold', 'center', 'count', 'encode']"]);
});

test('ADR-036 例2：自作の例外のインスタンスには args・with_traceback と、足した属性が並ぶ', () => {
  const src = 'class AppError(ValueError):\n    pass\ne = AppError("x")\ne.code = 3\nprint([n for n in dir(e) if not n.startswith("_")])\n';
  assert.deepEqual(output(src), ["['add_note', 'args', 'code', 'with_traceback']"]);
});

test('ADR-036 例3：dataclass には __dataclass_fields__ が並ぶ', () => {
  const src = 'from dataclasses import dataclass\n@dataclass\nclass P:\n    x: int\nprint([n for n in dir(P(1)) if n.startswith("__d") or not n.startswith("_")])\n';
  assert.deepEqual(output(src), ["['__dataclass_fields__', '__dataclass_params__', '__delattr__', '__dict__', '__dir__', '__doc__', 'x']"]);
});

test('ADR-036 例4：列挙型のクラスにはメンバー、メンバーには name・value・メソッドが並ぶ', () => {
  const src = 'from enum import Enum\nclass Color(Enum):\n    RED = 1\n    GREEN = 2\n    def describe(self):\n        return 1\nprint([n for n in dir(Color) if not n.startswith("_")], [n for n in dir(Color.RED) if not n.startswith("_")])\n';
  assert.deepEqual(output(src), ["['GREEN', 'RED'] ['describe', 'name', 'value']"]);
});

test('ADR-036 例5：int を混ぜた列挙型は「まだ対応していません」', () => {
  const src = 'from enum import IntEnum\nclass P(IntEnum):\n    A = 1\nprint(dir(P.A))\n';
  assert.equal(errorBox(src, 'en'), "NotImplemented: dir() of class 'P' or its instances is not supported yet (enums mixed with int or str, named tuples, classes with __slots__, etc.) (line 4)");
});

// ── ADR-037：% 書式の名前付きの形 %(名前)s ─────────────
test('ADR-037 例1：%(名前)s で辞書の値を名前で埋め込める（幅・精度も）', () => {
  const src = 'user = {"name": "Ann", "score": 87.456}\nprint("%(name)s: %(score).1f" % user)\n';
  assert.deepEqual(output(src), ['Ann: 87.5']);
});

test('ADR-037 例2：辞書にない名前は KeyError', () => {
  assert.equal(errorBox('print("%(name)s %(age)d" % {"name": "Ann"})\n', 'en'), "KeyError: 'age' (line 1)");
});

test('ADR-037 例3：辞書でない値を渡すと TypeError', () => {
  assert.equal(errorBox('print("%(name)s" % ("Ann",))\n', 'en'), 'TypeError: format requires a mapping (line 1)');
});

// ── ADR-038：slice と、自作のクラスの添字の特殊メソッド ─────────────
test('ADR-038 例1：slice() で作ったスライスを添字に使える', () => {
  const src = 'items = list(range(10))\nevens = slice(None, None, 2)\nprint(items[evens], evens)\n';
  assert.deepEqual(output(src), ['[0, 2, 4, 6, 8] slice(None, None, 2)']);
});

test('ADR-038 例2：自作のクラスの __getitem__ が添字で呼ばれ、a[1:5:2] には slice が渡る', () => {
  const src = 'class Show:\n    def __getitem__(self, key):\n        return key\ns = Show()\nprint(s[4], s[1:5:2], s[1:2, 3])\n';
  assert.deepEqual(output(src), ['4 slice(1, 5, 2) (slice(1, 2, None), 3)']);
});

test('ADR-038 例3：__setitem__・__delitem__ が代入・del・複合代入で呼ばれる', () => {
  const src = 'class Store:\n    def __init__(self):\n        self.data = {}\n    def __getitem__(self, k):\n        return self.data.get(k, 0)\n    def __setitem__(self, k, v):\n        self.data[k] = v\n    def __delitem__(self, k):\n        del self.data[k]\ns = Store()\ns["a"] = 1\ns["a"] += 5\ns["b"] = 2\ndel s["b"]\nprint(s.data)\n';
  assert.deepEqual(output(src), ["{'a': 6}"]);
});

test('ADR-038 例4：スライスの位置が整数でないと TypeError', () => {
  assert.equal(errorBox('letters = ["a", "b"]\nprint(letters["a":])\n', 'en'), 'TypeError: slice indices must be integers or None or have an __index__ method (line 2)');
});

// ── ADR-039：frozenset ─────────────
test('ADR-039 例1：frozenset は辞書のキー・集合の要素にでき、要素の順によらず同じキー', () => {
  const src = 'pairs = {frozenset([1, 2]): "a-b"}\nprint(pairs[frozenset([2, 1])], frozenset([1, 2]))\n';
  assert.deepEqual(output(src), ['a-b frozenset({1, 2})']);
});

test('ADR-039 例2：集合の演算の結果は左の値と同じ種類', () => {
  const src = 'f = frozenset([1, 2])\nprint(f | {3}, type({3} | f).__name__, f.union([4]))\n';
  assert.deepEqual(output(src), ['frozenset({1, 2, 3}) set frozenset({1, 2, 4})']);
});

test('ADR-039 例3：frozenset に add すると AttributeError', () => {
  assert.equal(errorBox('f = frozenset([1])\nf.add(2)\n', 'en'), "AttributeError: 'frozenset' object has no attribute 'add' (line 2)");
});

test('ADR-040 例1：json.dumps で辞書を JSON の文字列にし、json.loads で読み戻す', () => {
  const src = 'import json\nuser = {"name": "Alice", "langs": ["Python"], "admin": False}\ntext = json.dumps(user)\nprint(text)\nprint(json.loads(text) == user)\n';
  assert.deepEqual(output(src), ['{"name": "Alice", "langs": ["Python"], "admin": false}', 'True']);
});

test('ADR-040 例2：indent・sort_keys・ensure_ascii=False で整えて書く', () => {
  const src = 'import json\nprint(json.dumps({"b": 1, "a": "東京"}, indent=2, sort_keys=True, ensure_ascii=False))\n';
  assert.deepEqual(output(src), ['{', '  "a": "東京",', '  "b": 1', '}']);
});

test('ADR-040 例3：読めない JSON は JSONDecodeError（CPython と同じ文面と位置）', () => {
  const src = 'import json\ntry:\n    json.loads(\'{"a": 1,}\')\nexcept json.JSONDecodeError as e:\n    print(e.msg, e.pos, e.lineno, e.colno)\n';
  assert.deepEqual(output(src), ['Expecting property name enclosed in double quotes 8 1 9']);
  assert.equal(errorBox('import json\njson.loads("[1, 2")\n', 'en'), "JSONDecodeError: Expecting ',' delimiter: line 1 column 6 (char 5) (line 2)");
});

test('ADR-040 例4：JSON にできない値は TypeError', () => {
  assert.equal(errorBox('import json\njson.dumps({1, 2})\n', 'en'), 'TypeError: Object of type set is not JSON serializable (line 2)');
});

test('ADR-040 例5：括弧で次の行に続く for の見出しの行が書ける', () => {
  assert.deepEqual(output('for n in [1,\n          2]:\n    print(n)\n'), ['1', '2']);
});

test('ADR-040 例6：印字できない文字の repr は \\x・\\u の形', () => {
  assert.deepEqual(output('print(repr("a\\x00\\ufeff"), "\\U0001F600")\n'), ["'a\\x00\\ufeff' 😀"]);
});

test('ADR-041 例1：re.search で探し、グループを番号と名前で取り出す', () => {
  const src = 'import re\nm = re.search(r"(?P<date>\\d{4}-\\d\\d-\\d\\d) (\\w+)", "log: 2026-12-14 ERROR")\nprint(m)\nprint(m.group("date"), m.group(2), m.span())\n';
  assert.deepEqual(output(src), ["<re.Match object; span=(5, 21), match='2026-12-14 ERROR'>", '2026-12-14 ERROR (5, 21)']);
});

test('ADR-041 例2：findall・sub・split', () => {
  const src = 'import re\nprint(re.findall(r"\\d+", "a1 b22 c333"))\nprint(re.sub(r"(\\w+)@(\\w+)", r"\\2: \\1", "joe@example"))\nprint(re.split(r"[,;]\\s*", "a, b;c"))\n';
  assert.deepEqual(output(src), ["['1', '22', '333']", 'example: joe', "['a', 'b', 'c']"]);
});

test('ADR-041 例3：パターンの誤りは re.error（CPython と同じ文面と位置）', () => {
  assert.equal(errorBox('import re\nre.compile("(a")\n', 'en'), 'error: missing ), unterminated subpattern at position 0 (line 2)');
});

test('ADR-041 例4：長い文字列の (?:ab)* も最後まで照合する', () => {
  assert.deepEqual(output('import re\nprint(re.match(r"(?:ab)*", "ab" * 5000).end())\n'), ['10000']);
});

// ── ADR-042：f 文字列の入れ子の書式指定 ─────────────
test('ADR-042 例1：書式指定の中に {変数} を書くと、その値で幅・桁数が決まる', () => {
  const src = 'width = 8\ndigits = 2\nprint(f"[{3.14159:{width}.{digits}f}]")\n';
  assert.deepEqual(output(src), ['[    3.14]']);
});

test('ADR-042 例2：計算した幅で表をそろえられる', () => {
  const src = 'rows = [("apple", 120), ("kiwi", 1500)]\nw = max(len(name) for name, _ in rows)\nfor name, price in rows:\n    print(f"{name:<{w}} | {price:>6,}")\n';
  assert.deepEqual(output(src), ['apple |    120', 'kiwi  |  1,500']);
});

test('ADR-042 例3：作った書式指定が値に合わなければ、CPython と同じ ValueError', () => {
  assert.equal(errorBox('width = 8\nprint(f"{42:>{width}.2d}")\n', 'en'), 'ValueError: Precision not allowed in integer format specifier (line 2)');
});

// ── ADR-043：書式化の __format__・datetime の書式・書式指定を受け付けない値 ─────────────
test('ADR-043 例1：自作のクラスの __format__ が f 文字列・format() で呼ばれる', () => {
  const src = 'class Money:\n    def __init__(self, amount):\n        self.amount = amount\n    def __format__(self, spec):\n        if spec == "yen":\n            return f"{self.amount:,}円"\n        return format(self.amount, spec)\nm = Money(1234567)\nprint(f"{m:yen}", f"[{m:>10}]")\n';
  assert.deepEqual(output(src), ['1,234,567円 [   1234567]']);
});

test('ADR-043 例2：日付の書式指定は strftime の書式', () => {
  const src = 'import datetime\nd = datetime.date(2026, 12, 14)\nprint(f"{d:%Y/%m/%d}", "{:%m月%d日}".format(d))\n';
  assert.deepEqual(output(src), ['2026/12/14 12月14日']);
});

test('ADR-043 例3：None に書式指定を付けると、CPython と同じ TypeError', () => {
  assert.equal(errorBox('result = None\nprint(f"[{result:>8}]")\n', 'en'), 'TypeError: unsupported format string passed to NoneType.__format__ (line 2)');
});

test('ADR-043 例4：型に合わない書式は、CPython と同じ文面の ValueError', () => {
  assert.equal(errorBox('price = 1.5\nprint(f"{price:d}")\n', 'en'), "ValueError: Unknown format code 'd' for object of type 'float' (line 2)");
});

// ── ADR-044：sys ─────────────────────────────────────────────
test('ADR-044 例1：sys.stdin.readline() で入力欄の行を読める（読んだ行も表示される）', () => {
  const src = 'import sys\nn = int(sys.stdin.readline())\nnums = list(map(int, sys.stdin.readline().split()))\nprint(n, sum(nums))\n';
  const { lines } = consoleWith(src, '3\n1 2 3\n');
  assert.deepEqual(lines, ['3', '1 2 3', '3 6']);
});

test('ADR-044 例2：sys.setrecursionlimit() で呼び出しの深さの上限を上げられる', () => {
  const src = 'import sys\nsys.setrecursionlimit(3000)\ndef depth(k):\n    if k == 0:\n        return 0\n    return 1 + depth(k - 1)\nprint(depth(2000), sys.getrecursionlimit())\n';
  assert.deepEqual(output(src), ['2000 3000']);
});

test('ADR-044 例3：sys.stdout.write() は改行を足さずに書き、sys.exit() でプログラムを終える', () => {
  const src = 'import sys\nsys.stdout.write("a")\nsys.stdout.write("b\\n")\nsys.exit(0)\nprint("ここは動かない")\n';
  assert.deepEqual(output(src), ['ab']);
});

test('ADR-044 例4：今は扱わないと決めた aiter・anext・functools.partialmethod は「まだ対応していません」', () => {
  assert.equal(errorBox('anext(iter([]))\n', 'en'), 'NotImplemented: anext() is not supported yet (line 1)');
  assert.equal(errorBox('from functools import partialmethod\nclass A:\n    f = partialmethod(print, 1)\n', 'en'), 'NotImplemented: functools.partialmethod is not supported yet (line 3)');
});

// ── ADR-045：bisect・operator ─────────────────────────────────────────────
test('ADR-045 例1：bisect で並んだリストの位置を探し、insort で並びを保ったまま入れる', () => {
  const src = 'import bisect\nscores = [10, 20, 20, 30]\nprint(bisect.bisect_left(scores, 20), bisect.bisect_right(scores, 20))\nbisect.insort(scores, 25)\nprint(scores)\n';
  assert.deepEqual(output(src), ['1 3', '[10, 20, 20, 25, 30]']);
});

test('ADR-045 例2：operator.itemgetter・attrgetter を sorted の key に使える', () => {
  const src = 'from operator import itemgetter, attrgetter\nrows = [("b", 2), ("a", 3), ("c", 1)]\nprint(sorted(rows, key=itemgetter(1)))\nclass P:\n    def __init__(self, age):\n        self.age = age\nprint([p.age for p in sorted([P(30), P(20)], key=attrgetter("age"))])\n';
  assert.deepEqual(output(src), ["[('c', 1), ('b', 2), ('a', 3)]", '[20, 30]']);
});

test('ADR-045 例3：operator の演算子の関数を reduce に渡せる', () => {
  assert.deepEqual(output('import operator\nfrom functools import reduce\nprint(reduce(operator.mul, range(1, 6)))\n'), ['120']);
});

// ── ADR-046：datetime.time ─────────────────────────────────────────────
test('ADR-046 例1：datetime.time で時刻を作り、比べ・書式化できる', () => {
  const src = 'from datetime import time\nopen_at = time(9, 30)\nprint(open_at, repr(open_at), open_at < time(10), f"{open_at:%H時%M分}")\n';
  assert.deepEqual(output(src), ['09:30:00 datetime.time(9, 30) True 09時30分']);
});

test('ADR-046 例2：datetime の time() と combine()', () => {
  const src = 'from datetime import date, time, datetime\ndt = datetime.combine(date(2026, 12, 14), time(18, 30))\nprint(dt, dt.time())\n';
  assert.deepEqual(output(src), ['2026-12-14 18:30:00 18:30:00']);
});

test('ADR-046 例3：範囲外の時は CPython と同じ ValueError', () => {
  assert.equal(errorBox('from datetime import time\nt = time(24, 0)\n', 'en'), 'ValueError: hour must be in 0..23 (line 2)');
});

// ── ADR-047：exit() の文と、C で書かれた型の名前 ─────────────
import { run as runLib, typeName as libTypeName } from '../src/lib/py-interpreter.js';
import { DateClass } from '../src/engine/lib/datetime.js';
import { makeInstance } from '../src/engine/objects.js';

test('ADR-047 例1：exit("文") は、文を表示して終わる（CPython は標準エラーに出す）', () => {
  const r = runLib('print("start")\nexit("設定ファイルがありません")\nprint("ここは動かない")\n');
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.consoleLogs.map(l => [l.text, l.level]), [['start', 'log'], ['設定ファイルがありません', 'warn']]);
});

test('ADR-047 例2：エラーの文面の型の名前は、CPython と同じく datetime.date など', () => {
  assert.equal(errorBox('import datetime\nd = datetime.date(2026, 12, 14)\nprint(len(d))\n', 'en'), "TypeError: object of type 'datetime.date' has no len() (line 3)");
});

test('ADR-047 例3：type(x).__name__ とライブラリの typeName() は、モジュールの名前を付けない date のまま', () => {
  assert.deepEqual(output('import datetime\nprint(type(datetime.date(2026, 12, 14)).__name__)\n'), ['date']);
  const d = makeInstance(DateClass);
  d.attrs = { year: 2026, month: 12, day: 14 };
  assert.equal(libTypeName(d), 'date');
});

// ADR-048：スレッド（threading）の段階 1（Thread・Lock・RLock）。★1〜★8 は案 a（田中さん 2026-12-14）
const THREADS_TWO = (body) => `import threading\nimport time\n\ncount = 0\nsafe = 0\nlock = threading.Lock()\nresults = []\n\n\n${body}`;

test('ADR-048 例1：start() では切り替えず、main が join() で止まったときに、作った順にスレッドが動く', () => {
  const src = 'import threading\n\n\ndef say(s):\n    print(s)\n\n\na = threading.Thread(target=say, args=("A",))\nb = threading.Thread(target=say, args=("B",))\n'
    + 'a.start()\nb.start()\nprint("main waits")\na.join()\nb.join()\nprint("done")\n';
  assert.deepEqual(output(src), ['main waits', 'A', 'B', 'done']);
});

test('ADR-048 例2：同期なしの count += 1 には競合の候補の印が付き、with lock の safe と append には付かない（値は失われない）', () => {
  const src = THREADS_TWO('def work(n):\n    global count, safe\n    for _ in range(3):\n        count += 1\n        with lock:\n            safe += 1\n        results.append(n)\n\n\n'
    + 'ts = [threading.Thread(target=work, args=(i,)) for i in range(2)]\nfor t in ts:\n    t.start()\nfor t in ts:\n    t.join()\nprint(count, safe, len(results))\n');
  const dbg = new PyDebugger(src);
  assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), ['6 6 6']);
  const races = dbg.trace.flatMap(ev => ev.races ?? []);
  assert.deepEqual(races.map(r => [r.name, r.line, r.prev.line]), [['count', 13, 13]]);
  assert.notEqual(races[0].flow, races[0].prev.flow);
});

test('ADR-048 例3：読んでから time.sleep(0) をはさんで書くと、ほかのスレッドに譲るので、値が半分失われる', () => {
  const src = THREADS_TWO('def work():\n    global count\n    for _ in range(3):\n        tmp = count\n        time.sleep(0)\n        count = tmp + 1\n\n\n'
    + 'ts = [threading.Thread(target=work) for _ in range(2)]\nfor t in ts:\n    t.start()\nfor t in ts:\n    t.join()\nprint(count)\n');
  assert.deepEqual(output(src), ['3']);
});

test('ADR-048 例4：デッドロックは、どのスレッドが何を待っているかの説明で止まる。自分が持っている Lock をもう一度取ると、その説明も出る', () => {
  const cross = 'import threading\nimport time\n\na = threading.Lock()\nb = threading.Lock()\n\n\n'
    + 'def t1():\n    with a:\n        time.sleep(0.1)\n        with b:\n            print("t1")\n\n\n'
    + 'def t2():\n    with b:\n        time.sleep(0.1)\n        with a:\n            print("t2")\n\n\n'
    + 'x = threading.Thread(target=t1)\ny = threading.Thread(target=t2)\nx.start()\ny.start()\nx.join()\ny.join()\n';
  assert.throws(() => new PyDebugger(cross), (e) => {
    assert.equal(e.cause.pyType, 'Deadlock');
    assert.match(e.message, /^Deadlock: どのスレッドも進めません（デッドロック）。待っているもの：MainThread → join Thread-1 \(t1\)、Thread-1 \(t1\) → Lock held by Thread-2 \(t2\)、Thread-2 \(t2\) → Lock held by Thread-1 \(t1\)/);
    return true;
  });
  assert.equal(errorBox(cross, 'en').replace(/ \(line \d+\)$/, ''),
    'Deadlock: no thread can proceed (MainThread waits for join Thread-1 (t1); Thread-1 (t1) waits for Lock held by Thread-2 (t2); Thread-2 (t2) waits for Lock held by Thread-1 (t1))');
  assert.throws(() => new PyDebugger('import threading\n\nlock = threading.Lock()\nlock.acquire()\nlock.acquire()\n'),
    /自分が持っている Lock をもう一度 acquire\(\) しました（Lock は入り直せないので、同じスレッドで何度も取るなら RLock を使います）/);
  // 持ち主が終わった Lock を待つ
  const forgot = 'import threading\n\nlock = threading.Lock()\n\n\ndef w():\n    lock.acquire()\n\n\nt = threading.Thread(target=w)\nt.start()\nt.join()\nlock.acquire()\n';
  assert.throws(() => new PyDebugger(forgot), /待っているもの：MainThread → Lock held by Thread-1 \(w\)。Thread-1 \(w\) は Lock を持ったまま終わりました（with を使うと release\(\) を忘れません）/);
  assert.equal(errorBox(forgot, 'en').replace(/ \(line \d+\)$/, ''),
    "Deadlock: no thread can proceed (MainThread waits for Lock held by Thread-1 (w)). Thread-1 (w) finished while holding the Lock (a 'with' statement releases it for you)");
  assert.match(errorBox('import threading\n\nlock = threading.Lock()\nlock.acquire()\nlock.acquire()\n', 'en'),
    /MainThread tried to acquire a Lock it already holds \(a Lock is not reentrant; use RLock to acquire it again in the same thread\)/);
});

test('ADR-048 例5：main とほかのスレッドが終わると、daemon のスレッドは途中で打ち切られ、そのことを知らせる', () => {
  const src = 'import threading\nimport time\n\n\ndef tick():\n    for i in range(5):\n        print("tick", i)\n        time.sleep(0.02)\n\n\n'
    + 'threading.Thread(target=tick, daemon=True).start()\ntime.sleep(0.05)\nprint("main done")\n';
  const logs = joinConsoleLines(new PyDebugger(src).consoleLogs);
  assert.deepEqual(logs.map(l => [l.text, l.level]), [
    ['tick 0', 'log'], ['tick 1', 'log'], ['tick 2', 'log'], ['main done', 'log'],
    ['（daemon のスレッド Thread-1 (tick) は、main とほかのスレッドが終わったので、途中で止まりました）', 'warn'],
  ]);
});

test('ADR-048 例6：スレッドの中の捕まえなかった例外は、標準エラーと同じ形で知らせ、そのスレッドだけが終わる', () => {
  const src = 'import threading\n\n\ndef bad():\n    raise ValueError("boom")\n\n\nt = threading.Thread(target=bad)\nt.start()\nt.join()\nprint("after", t.is_alive())\n';
  const logs = joinConsoleLines(new PyDebugger(src).consoleLogs);
  assert.deepEqual(logs.map(l => [l.text, l.level]), [['Exception in thread Thread-1 (bad):', 'warn'], ['ValueError: boom', 'warn'], ['after False', 'log']]);
});

test('ADR-048 例7：スレッドの流れは種類 thread で本物の名前、asyncio のタスクは今までどおり（箱の見出しは「スレッド」「タスク」）', async () => {
  const src = 'import threading\n\n\ndef work(n):\n    total = n * 2\n    return total\n\n\nt = threading.Thread(target=work, args=(3,))\nt.start()\nt.join()\n';
  const dbg = new PyDebugger(src);
  const flows = dbg.trace.find(ev => ev.flows?.some(f => f.kind === 'thread')).flows;
  assert.deepEqual(flows.map(f => [f.id, f.kind, f.name]), [[1, 'main', 'main'], [2, 'thread', 'Thread-1 (work)']]);
  // main が join で待つ間の待ちの説明と、スレッドの中の変数
  const ev = dbg.trace.find(e => e.flow === 2 && e.env[0]?.total === 6);
  assert.equal(ev.flows.find(f => f.id === 1).wait, 'join Thread-1 (work)');
  const { createPythonProfile } = await import('../src/lang/python.js');
  const profile = createPythonProfile({});
  assert.deepEqual(profile.generatorFlows.words.thread, { ja: 'スレッド', en: 'thread' });
  assert.deepEqual(profile.generatorFlows.words.async, { ja: 'タスク', en: 'task' });
  assert.equal(profile.flowLabel({ kind: 'thread', id: 2, name: 'Thread-1 (work)' }), 'Thread-1 (work)');
  assert.equal(profile.flowStacks, true);   // 最後に実行したプログラムが threading を使う
  new PyDebugger('def g():\n    yield 1\n\n\nprint(next(g()))\n');
  assert.equal(profile.flowStacks, false);   // ジェネレーターだけのプログラムは今までどおり
});

test('ADR-048 例8：組み込みの関数が呼ぶ関数の中では、まだスレッドを止められない（for 文なら動く）', () => {
  const head = 'import threading\n\n\ndef work():\n    print("w")\n\n\nts = [threading.Thread(target=work) for _ in range(2)]\nfor t in ts:\n    t.start()\n';
  assert.throws(() => new PyDebugger(`${head}list(map(lambda t: t.join(), ts))\n`), (e) => {
    assert.match(e.message, /^NotImplementedError: 組み込みの関数（map・sorted など）が呼ぶ関数や、ジェネレーター・コルーチンの中では、まだスレッドを止められません（for 文で書き直します）（11行目）$/);
    return true;
  });
  assert.deepEqual(output(`${head}for t in ts:\n    t.join()\nprint("done")\n`), ['w', 'w', 'done']);
});

test('ADR-048（ライブラリ）：デッドロックは runtime-error・Deadlock、スレッドの例外は status ok のまま', () => {
  const r = runLib('import threading\n\nlock = threading.Lock()\nlock.acquire()\nlock.acquire()\n', { lang: 'en' });
  assert.equal(r.status, 'runtime-error');
  assert.equal(r.error.type, 'Deadlock');
  assert.match(r.error.message, /^no thread can proceed \(MainThread waits for Lock held by MainThread\)/);
  const ok = runLib('import threading\n\n\ndef bad():\n    raise ValueError("boom")\n\n\nt = threading.Thread(target=bad)\nt.start()\nt.join()\nprint("after")\n');
  assert.equal(ok.status, 'ok');
  assert.deepEqual(ok.consoleLogs.map(l => [l.text, l.level]), [['Exception in thread Thread-1 (bad):', 'warn'], ['ValueError: boom', 'warn'], ['after', 'log']]);
});

// ADR-048 の段階 2：Event・Condition・Semaphore・queue・concurrent.futures（★9・★10 は案 a。田中さん 2026-12-15）
test('ADR-048 例9：Queue の生産者と消費者は、満杯で put が待ち、空で get が待つので、いつも同じ順に交ざる', () => {
  const src = 'import threading\nimport queue\n\nq = queue.Queue(maxsize=2)\n\n\n'
    + 'def producer():\n    for i in range(4):\n        q.put(i)\n        print("put", i)\n    q.put(None)\n\n\n'
    + 'def consumer():\n    while True:\n        x = q.get()\n        if x is None:\n            break\n        print("got", x)\n\n\n'
    + 'p = threading.Thread(target=producer)\nc = threading.Thread(target=consumer)\np.start()\nc.start()\np.join()\nc.join()\n';
  const dbg = new PyDebugger(src);
  assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), ['put 0', 'put 1', 'got 0', 'got 1', 'put 2', 'put 3', 'got 2', 'got 3']);
  // 満杯で待つ生産者の待ちの説明
  assert.ok(dbg.trace.some(ev => ev.flows?.some(f => f.name === 'Thread-1 (producer)' && f.wait === 'Queue.put')));
});

test('ADR-048 例10：ThreadPoolExecutor のスレッドは本物と同じ名前の流れになり、main は Future.result で待つ', () => {
  const src = 'from concurrent.futures import ThreadPoolExecutor\n\n\ndef square(x):\n    y = x * x\n    return y\n\n\n'
    + 'with ThreadPoolExecutor(max_workers=2) as ex:\n    f = ex.submit(square, 3)\n    print(f.result())\n';
  const dbg = new PyDebugger(src);
  assert.deepEqual(joinConsoleLines(dbg.consoleLogs).map(l => l.text), ['9']);
  const flows = dbg.trace.find(ev => ev.flows?.some(f => f.kind === 'thread')).flows;
  assert.deepEqual(flows.map(f => [f.kind, f.name]), [['main', 'main'], ['thread', 'ThreadPoolExecutor-0_0']]);
  assert.ok(dbg.trace.some(ev => ev.flows?.find(f => f.id === 1)?.wait === 'Future.result'));
});

test('ADR-048 例11（★9 案 a）：ex.map は list() でも動き、as_completed は for 文の各回で待つ。組み込みの関数で回すと、まだ終わっていなければ ★8 のエラー', () => {
  const head = 'from concurrent.futures import ThreadPoolExecutor, as_completed\n\n\ndef square(x):\n    return x * x\n\n\nex = ThreadPoolExecutor(2)\n';
  assert.deepEqual(joinConsoleLines(new PyDebugger(`${head}print(list(ex.map(square, [1, 2, 3])))\n`).consoleLogs).map(l => l.text), ['[1, 4, 9]']);
  const loop = new PyDebugger(`${head}fs = [ex.submit(square, n) for n in [4, 5]]\nfor f in as_completed(fs):\n    print(f.result())\n`);
  assert.deepEqual(joinConsoleLines(loop.consoleLogs).map(l => l.text), ['16', '25']);
  assert.ok(loop.trace.some(ev => ev.flows?.find(f => f.id === 1)?.wait === 'as_completed'));
  assert.throws(() => new PyDebugger(`${head}fs = [ex.submit(square, n) for n in [4, 5]]\nprint(list(as_completed(fs)))\n`),
    /NotImplementedError: 組み込みの関数（map・sorted など）が呼ぶ関数や、ジェネレーター・コルーチンの中では、まだスレッドを止められません/);
});

test('ADR-048 例12：Event・Queue を待ったまま進めないときも、デッドロックの説明で止まる', () => {
  const src = 'import threading\nimport queue\n\nq = queue.Queue()\nev = threading.Event()\n\n\ndef w():\n    ev.wait()\n\n\nt = threading.Thread(target=w)\nt.start()\nq.get()\n';
  assert.throws(() => new PyDebugger(src), /どのスレッドも進めません（デッドロック）。待っているもの：MainThread → Queue\.get、Thread-1 \(w\) → Event\.wait/);
  assert.equal(errorBox(src, 'en').replace(/ \(line \d+\)$/, ''),
    'Deadlock: no thread can proceed (MainThread waits for Queue.get; Thread-1 (w) waits for Event.wait)');
});

test('ADR-048 例13：add_done_callback の関数の例外は、本物と同じく知らせて続ける。shutdown していない Executor もプログラムの終わりで終わる', () => {
  const src = 'from concurrent.futures import ThreadPoolExecutor\n\n\ndef boom(f):\n    raise ValueError("cb")\n\n\n'
    + 'ex = ThreadPoolExecutor(1)\nf = ex.submit(pow, 2, 5)\nf.add_done_callback(boom)\nprint(f.result())\n';
  const logs = joinConsoleLines(new PyDebugger(src).consoleLogs);
  assert.deepEqual(logs.map(l => [l.text, l.level]), [
    ['exception calling callback for <Future state=finished returned int>', 'warn'], ['ValueError: cb', 'warn'], ['32', 'log'],
  ]);
});

// ── ADR-049：組み込み関数の引数を黙って捨てない ─────────────

test('ADR-049 例1：split・rsplit は、分ける回数の引数を使う', () => {
  assert.deepEqual(output('print("a-b-c".split("-", 1))\nprint("a-b-c".rsplit("-", 1))\nprint("a-b-c".split("-", maxsplit=0))\n'),
    ["['a', 'b-c']", "['a-b', 'c']", "['a-b-c']"]);
});

test('ADR-049 例2：大きな整数の pow() と round() は、桁を落とさない', () => {
  assert.deepEqual(output('print(pow(12345678901234567890, 2, 10**25+13))\nprint(round(12345678901234567890, -2))\n'),
    ['8367501905001734495260006', '12345678901234567900']);
});

test('ADR-049 例3：知らない名前の引数は、捨てずに TypeError にする', () => {
  assert.equal(errorBox('print("a", ends="")\n', 'ja'), "TypeError: print() に 'ends' という名前付きの引数は使えません（1行目）");
});

test('ADR-049 例4・5：本物にはあるが使わない引数は「まだ対応していません」。None・False は省いたときと同じなので通す', () => {
  const seed = (v) => `import random\nrandom.seed(1, version=${v})\n`;
  for (const v of ['1', '2']) assert.throws(() => new PyDebugger(seed(v)), /seed\(\) の引数 version はまだ対応していません/);
  assert.deepEqual(output(`${seed('None')}print("ok")\n`), ['ok']);
});

test('ADR-049：例外の、まだ使わない名前付きの引数（AttributeError の name など）も「まだ対応していません」', () => {
  assert.throws(() => new PyDebugger('raise AttributeError("x", name="y")\n'), /AttributeError\(\) の引数 name はまだ対応していません/);
});

// ── ADR-050：__call__ を持つクラスのインスタンスを、関数のように呼ぶ ─────────────

const CALL_COUNTER = 'class Counter:\n    def __init__(self, step):\n        self.step = step\n        self.total = 0\n\n'
  + '    def __call__(self, n):\n        self.total += self.step * n\n        return self.total\n\n\nc = Counter(2)\n';

/** 「人」のステップで止まった「行番号:実行中の関数」の並び */
const stopsWithFrame = (src) => {
  const dbg = new PyDebugger(src), out = [];
  while (!dbg.humanStep().done) {
    const ev = dbg.getCurrentEvent();
    out.push(`${ev.loc.line}:${ev.callStack?.at(-1)?.name ?? '-'}`);
  }
  return out;
};

test('ADR-050 例1：c(3) は __call__ の本体に 1 段入り、名前は __call__、c.__call__(3) と同じ止まり方をする', () => {
  assert.deepEqual(output(`${CALL_COUNTER}print(c(3))\n`), ['6']);
  const stops = stopsWithFrame(`${CALL_COUNTER}print(c(3))\n`);
  assert.ok(stops.includes('7:__call__'), stops.join(' '));
  assert.deepEqual(stops, stopsWithFrame(`${CALL_COUNTER}print(c.__call__(3))\n`));
});

test('ADR-050 例2：sorted の key に渡しても、要素ごとに __call__ の本体に入る', () => {
  const stops = stopsWithFrame(`${CALL_COUNTER}print(sorted([3, 1, 2], key=c))\n`);
  assert.equal(stops.filter(s => s === '8:__call__').length, 3, stops.join(' '));
  // 普通の関数を key にしたときと同じ止まり方（行と関数の名前だけが違う）
  const plain = stopsWithFrame('def f(n):\n    x = n\n    return x\n\n\nprint(sorted([3, 1, 2], key=f))\n');
  const callable = stopsWithFrame('class K:\n    def __call__(self, n):\n        x = n\n        return x\n\n\nprint(sorted([3, 1, 2], key=K()))\n');
  assert.deepEqual(callable, plain.map(s => s.replace(/^(\d+):(.*)$/, (_, n, f) => `${+n + 1}:${f === 'f' ? '__call__' : f}`)));
});

test('ADR-050 例3・4：callable() はクラスに __call__ があれば True。なければ、呼ぶと今までどおりのエラー', () => {
  assert.deepEqual(output(`${CALL_COUNTER}class Plain:\n    pass\n\n\nprint(callable(c), callable(Plain()))\n`), ['True False']);
  assert.throws(() => new PyDebugger('class Plain:\n    pass\n\n\nPlain()()\n'), /Plain は関数ではないので呼び出せません/);
});

// ── ADR-051：まだ対応していない名前・書き方を、書き間違いと言わない ─────────────

const bothBoxes = (src) => [errorBox(src, 'ja'), errorBox(src, 'en')];

test('ADR-051 例1：Python にあるメソッドは「まだ対応していません」、つづりの間違いは今までどおり', () => {
  assert.deepEqual(bothBoxes('"abc".encode()\n'),
    ['NotImplemented: str.encode は Python にはありますが、まだ対応していません（1行目）', "NotImplemented: 'str.encode' exists in Python, but it is not supported yet (line 1)"]);
  assert.deepEqual(bothBoxes('int.from_bytes(1)\n'),
    ['NotImplemented: int.from_bytes は Python にはありますが、まだ対応していません（1行目）', "NotImplemented: 'int.from_bytes' exists in Python, but it is not supported yet (line 1)"]);
  assert.deepEqual(bothBoxes('"abc".uper()\n'),
    ['AttributeError: str に uper という属性はありません（1行目）', "AttributeError: 'str' object has no attribute 'uper' (line 1)"]);
  assert.deepEqual(bothBoxes('str.uper("a")\n'),
    ['AttributeError: クラス str に uper という属性はありません（1行目）', "AttributeError: type object 'str' has no attribute 'uper' (line 1)"]);
  // クラス・関数・super()・例外
  assert.match(errorBox('class A:\n    pass\nA.__subclasses__()\n', 'ja'), /^NotImplemented: type\.__subclasses__ は/);
  assert.match(errorBox('def f():\n    pass\nf.__doc__\n', 'ja'), /^NotImplemented: function\.__doc__ は/);
  assert.match(errorBox('class A:\n    def f(self):\n        super().__reduce__()\nA().f()\n', 'ja'), /^NotImplemented: object\.__reduce__ は/);
  assert.match(errorBox('try:\n    1 / 0\nexcept ZeroDivisionError as e:\n    e.__traceback__\n', 'ja'), /^NotImplemented: ZeroDivisionError\.__traceback__ は/);
  assert.match(errorBox('from abc import ABC\nclass A(ABC):\n    pass\nA().nmae\n', 'ja'), /^AttributeError: A に nmae という属性はありません（4行目）$/);
});

test('ADR-051 例2：組み込みの名前も同じ。hasattr は、Python にある名前なら True', () => {
  assert.deepEqual(bothBoxes('ascii("a")\n'),
    ['NotImplemented: 組み込みの ascii は Python にはありますが、まだ対応していません（1行目）', "NotImplemented: the built-in 'ascii' exists in Python, but it is not supported yet (line 1)"]);
  assert.match(errorBox('print(__file__)\n', 'ja'), /^NotImplemented: __file__ は Python には/);
  assert.equal(errorBox('asci("a")\n', 'ja'), "NameError: 'asci' という名前は定義されていません（1行目）");
  assert.deepEqual(output('print(hasattr([], "__iter__"), hasattr(3, "__iter__"), hasattr("a", "encode"), hasattr("a", "encod"))\n'), ['True False True False']);
});

test('ADR-051 例3：モジュールとその中の名前。except ImportError で代わりの処理を書く形は動く', () => {
  const [ja, en] = bothBoxes('import decimal\n');
  assert.match(ja, /^ModuleNotFoundError: モジュール 'decimal' は Python にはありますが、まだ対応していません（PyVisualizer で import できるのは math・/);
  assert.match(en, /^ModuleNotFoundError: No module named 'decimal' \(it exists in Python, but it is not supported yet; PyVisualizer can import only math, /);
  const [ja2, en2] = bothBoxes('import mathh\n');
  assert.match(ja2, /^ModuleNotFoundError: モジュール 'mathh' が見つかりません。つづりを確かめてください。別に入れて使うライブラリなら、まだ対応していません（/);
  assert.match(en2, /^ModuleNotFoundError: No module named 'mathh' \(check the spelling; third-party libraries are not supported yet; /);
  assert.deepEqual(bothBoxes('import math\nmath.gamma([1])\n'),
    ['NotImplemented: math.gamma は Python にはありますが、まだ対応していません（2行目）', "NotImplemented: 'math.gamma' exists in Python, but it is not supported yet (line 2)"]);
  assert.deepEqual(bothBoxes('from math import gamma\n'),
    ['ImportError: math.gamma は Python にはありますが、まだ対応していません（1行目）', "ImportError: 'math.gamma' exists in Python, but it is not supported yet (line 1)"]);
  assert.equal(errorBox('import math\nmath.gama([1])\n', 'ja'), "AttributeError: モジュール 'math' に gama はありません（2行目）");
  assert.deepEqual(output('try:\n    from math import gamma\nexcept ImportError:\n    gamma = len\nprint(gamma([1, 2]))\n'), ['2']);
});

test('ADR-051 例4：まだ対応していない構文は「構文エラー」と言わない', () => {
  assert.deepEqual(bothBoxes('x = 3j\n'), ['NotImplemented: 複素数 はまだ対応していません（1行目）', 'NotImplemented: complex numbers is not supported yet (line 1)']);
  assert.deepEqual(bothBoxes('type X = int\n'), ['NotImplemented: type 文 はまだ対応していません（1行目）', "NotImplemented: the 'type' statement is not supported yet (line 1)"]);
  assert.match(errorBox('"""It\'s a doc."""\nwith f() as (a, b):\n    pass\n', 'ja'), /^NotImplemented: with の as に \( \) で複数の名前を書く形 はまだ対応していません（2行目）$/);
  assert.match(errorBox('if x > 1\n    pass\n', 'ja'), /^構文エラー（1行目）/);
  const r = runLib('x = 3j\n');
  assert.deepEqual([r.status, r.error.type, r.error.message], ['syntax-error', 'NotImplemented', 'complex numbers is not supported yet']);
});

test('ADR-051 例5：自作のクラスの、まだ呼ばない特殊メソッドは、黙って無視せずに知らせる', () => {
  const box = (method, use) => errorBox(`class A:\n    def ${method}(self, *a):\n        return 1\n${use}\n`, 'ja');
  const at = (m, line) => `NotImplemented: クラス A の特殊メソッド ${m} はまだ対応していません（${line}行目）`;
  for (const m of ['__del__', '__getattribute__']) assert.equal(box(m, ''), at(m, 2));
  assert.equal(errorBox('class A:\n    def __del__(self):\n        pass\n', 'en'), 'NotImplemented: the special method A.__del__ is not supported yet (line 2)');
  assert.equal(errorBox('from enum import Enum\nclass A(Enum):\n    def __new__(cls, v):\n        return object.__new__(cls)\n    X = 1\n', 'ja'), at('__new__', 3));
  // ほかの書き方
  assert.match(errorBox('class A(type):\n    pass\n', 'ja'), /^NotImplemented: 組み込みの型 type を基底にするクラスはまだ/);
  assert.match(errorBox('def f():\n    pass\nf.n = 1\n', 'ja'), /^NotImplemented: 関数に属性を付ける書き方はまだ/);
  assert.match(errorBox('import math\nmath.x = 1\n', 'ja'), /^NotImplemented: モジュールの属性への代入はまだ/);
});

test('ADR-051 例6：どちらか分からないときは、つづりの注意と「まだ対応していないだけかもしれません」の両方', () => {
  assert.deepEqual(bothBoxes('map(str, []).foo\n'),
    ['AttributeError: map に foo という属性はありません（つづりを確かめてください。まだ対応していないだけかもしれません）（1行目）',
      "AttributeError: 'map' object has no attribute 'foo' (check the spelling; it may also just not be supported yet) (line 1)"]);
  assert.match(errorBox('import json\ntry:\n    json.loads("[")\nexcept json.JSONDecodeError as e:\n    e.linno\n', 'ja'), /^AttributeError: JSONDecodeError に linno という属性はありません（つづりを確かめて/);
  assert.match(errorBox('import concurrent.futures\nconcurrent.foo\n', 'ja'), /^AttributeError: モジュール 'concurrent' に foo はありません（つづりを確かめて/);
});

test('ADR-051 例7：正しい書き方を書き間違いと言わず、書き間違いは見逃さない', () => {
  assert.deepEqual(output("x = '%#x' % \\\n    255\nprint(x)\n"), ['0xff']);
  assert.deepEqual(bothBoxes('print "a"\n'), ['構文エラー（1行目）: print の後に ( ) がありません（print(…) と書きます）', "SyntaxError (line 1): Missing parentheses in call to 'print'. Did you mean print(...)?"]);
  assert.equal(errorBox("s = 'abc\nprint(1)\n", 'ja'), '構文エラー（1行目）: 文字列の引用符が閉じていません');
  assert.equal(errorBox('s = """it\'s\na"""\ny = (1\n', 'ja'), '構文エラー（3行目）: 括弧が閉じていません');
  assert.equal(errorBox('x = 1\ns = """abc\n', 'ja'), '構文エラー（2行目）: 文字列の引用符が閉じていません');
});

test('ADR-051 例8：|= や *= は、同じ物を指す別の名前からも変化が見える', () => {
  assert.deepEqual(output('a = {1}\nb = a\na |= {2}\nprint(b)\nx = [[1]]\ny = x[0]\nx[0] += [2]\nprint(y)\nprint({"a": 1} | {"b": 2})\n'), ['{1, 2}', '[1, 2]', "{'a': 1, 'b': 2}"]);
});

// ── ADR-052：自作のクラスの特殊メソッドと、str・dict・math の関数 ─────────────

test('ADR-052 例1：a += 1 は __iadd__ を呼び、同じ物を指す別の名前からも変化が見える。ステップ実行は本体に入る', () => {
  const src = 'class A:\n    def __init__(self):\n        self.n = 0\n\n    def __iadd__(self, k):\n        self.n += k\n        return self\n\n\na = A()\nb = a\na += 5\nprint(b.n, a is b)\n';
  assert.deepEqual(output(src), ['5 True']);
  assert.ok(stopsWithFrame(src).includes('6:__iadd__'), stopsWithFrame(src).join(' '));
});

test('ADR-052 例2：__getattr__ は、属性がないときだけ呼ばれる', () => {
  assert.deepEqual(output('class A:\n    x = 1\n\n    def __getattr__(self, name):\n        return name + "?"\n\n\nprint(A().x, A().y)\n'), ['1 y?']);
});

test('ADR-052 例3：__new__ が同じ物を返せば、インスタンスは 1 つだけになる', () => {
  const src = 'class One:\n    only = None\n\n    def __new__(cls):\n        if cls.only is None:\n            cls.only = super().__new__(cls)\n        return cls.only\n\n\nprint(One() is One())\n';
  assert.deepEqual(output(src), ['True']);
  assert.ok(stopsWithFrame(src).includes('6:__new__'), stopsWithFrame(src).join(' '));
});

test('ADR-052 例4：int()・添字・range は __int__・__index__ を使う。整数でないものを返せば TypeError', () => {
  assert.deepEqual(output('class N:\n    def __int__(self):\n        return 7\n\n    def __index__(self):\n        return 1\n\n\nprint(int(N()), [10, 20][N()], list(range(N())))\n'), ['7 20 [0]']);
  assert.deepEqual(bothBoxes('class N:\n    def __int__(self):\n        return "7"\nint(N())\n'),
    ['TypeError: __int__ は整数を返さなければなりません（str が返されました）（4行目）', 'TypeError: __int__ returned non-int (type str) (line 4)']);
});

test('ADR-052 例5：基底を書かないクラスでも super().__init__() を呼べる', () => {
  assert.deepEqual(output('class A:\n    def __init__(self):\n        super().__init__()\n        self.x = 1\n\n\nprint(A().x)\n'), ['1']);
});

test('ADR-052 例6：map(str.upper, …)・key=str.lower・translate', () => {
  assert.deepEqual(output('print(list(map(str.upper, ["a", "b"])), sorted(["b", "A"], key=str.lower))\nprint("abc".translate(str.maketrans("ab", "xy", "c")))\n'), ["['A', 'B'] ['A', 'b']", 'xy']);
  assert.match(errorBox('from collections import defaultdict\n"a".translate(defaultdict(int))\n', 'ja'), /^NotImplemented: str\.translate\(\) に dict 以外の表を渡す形はまだ対応していません/);
  assert.match(errorBox('from collections import Counter\n"a".format_map(Counter())\n', 'en'), /^NotImplemented: passing something other than a dict to str\.format_map\(\) is not supported yet/);
});

test('ADR-052 例7：int(None) は TypeError、a += の誤りは「+=」と書く', () => {
  assert.deepEqual(bothBoxes('int(None)\n'), ['TypeError: int() には数か文字列を渡します（NoneType が渡されました）（1行目）', "TypeError: int() argument must be a string, a bytes-like object or a real number, not 'NoneType' (line 1)"]);
  assert.deepEqual(bothBoxes('n = 1\nn += "a"\n'), ['TypeError: 「+=」は int と str の組み合わせには使えません（2行目）', "TypeError: unsupported operand type(s) for +=: 'int' and 'str' (line 2)"]);
});

// ── ADR-053：書式の 0 埋めとそろえ方、title・capitalize・swapcase、sum の初めの値、from __future__（台帳 XR-081） ──

test('ADR-053 例1：そろえ方と 0 埋めを両方書くと、0 で埋まる', () => {
  assert.deepEqual(output('print(f"{5:>05b}", f"{5:<05d}", format(5, \'>05\'), f"{-5:06d}")\n'), ['00101 50000 00005 -00005']);
});

test('ADR-053 例2：f 文字列の書式指定が = で始まっても、代入式とは読まない', () => {
  assert.deepEqual(output('n = 5\nprint(f"{n:=05d}", f"{n:=+5}")\n'), ['00005 +   5']);
});

test('ADR-053 例3：0 で埋めるときは、埋めた 0 にも桁区切りが入る', () => {
  assert.deepEqual(output('print(f"{1234:09,}", f"{7:04,}")\n'), ['0,001,234 0,007']);
});

test('ADR-053 例4：title・capitalize・swapcase は CPython と同じ決まり', () => {
  assert.deepEqual(output('print("o’hare".title(), "they\'re".title(), \'ǆ\'.capitalize(), \'ǅ\'.swapcase(), \'straße\'.title())\n'), ["O’Hare They'Re ǅ ǅ Straße"]);
});

test('ADR-053 例5：sum の初めの値にリスト・タプルを渡せる。文字列は TypeError', () => {
  assert.deepEqual(output('print(sum([[1], [2]], []), sum(((1,), (2,)), ()), sum([1, 2], 10))\n'), ['[1, 2] (1, 2) 13']);
  assert.deepEqual(bothBoxes("print(sum(['a', 'b'], ''))\n"),
    ["TypeError: sum() では文字列を足せません（''.join(並び) を使います）（1行目）", "TypeError: sum() can't sum strings [use ''.join(seq) instead] (line 1)"]);
});

test('ADR-053 例6：from __future__ import print_function, division は何もしない', () => {
  assert.deepEqual(output('from __future__ import print_function, division\nprint(7 / 2)\n'), ['3.5']);
});
