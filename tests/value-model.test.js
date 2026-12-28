/**
 * value-model.test.js — CPython と比べられない所のテスト（カバレッジの確認で、テストが通っていないと分かった所。2026-11-30）
 *
 * 1. 画面への値の見せ方（言語プロファイルの pythonValueModel）：値の種類ごとに、ビューが使う kind・label・shortLabel・
 *    brackets・entries・length を決めた形で確かめる（ADR-004・009・013）。画面の HTML そのものは
 *    scripts/capture-dom.mjs（npm run test:dom）で変更の前後を比べる
 * 2. CPython と値が違うことにしているもの：id() の数、今の日付・時刻、種を指定しない random。
 *    値は比べられないので、形と、成り立つべき関係を確かめる
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { joinConsoleLines } from 'js-interpreter/core';
import { PyDebugger, runPython } from '../src/engine/py-debugger.js';
import { pythonValueModel as m } from '../src/lang/python.js';
import { AVAILABLE_MODULES, importModule } from '../src/engine/modules.js';
import { MODULE_NAMES, COMMON_MODULE_NAMES } from '../src/engine/known-names.js';

const output = (src) => joinConsoleLines(new PyDebugger(src).consoleLogs).map(l => l.text);

/** プログラムを最後まで実行し、最後の時点のグローバル変数を返す */
const lastVars = (src) => {
  const dbg = new PyDebugger(src);
  return dbg.trace[dbg.trace.length - 1].env[0];
};

/** ビューが使う書き方をまとめる */
const view = (v) => ({
  kind: m.kind(v), label: m.label(v), shortLabel: m.shortLabel(v), brackets: m.brackets(v).join(''), length: m.length(v),
  entries: m.entries(v).map(([k, x]) => `${k}: ${m.literal(x)}`),
});

test('値の見せ方：list・tuple・set・dict・Counter・defaultdict・deque', () => {
  const v = lastVars(`from collections import Counter, defaultdict, deque
xs = [1, 'a']
t = (1, 2)
s = {3}
d = {'k': 1}
c = Counter('aab')
dd = defaultdict(int, {'x': 2})
q = deque([7, 8])
`);
  assert.deepEqual(view(v.xs), { kind: 'sequence', label: 'list[2]', shortLabel: 'list', brackets: '[]', length: 2, entries: ['0: 1', "1: 'a'"] });
  assert.deepEqual(view(v.t), { kind: 'sequence', label: 'tuple[2]', shortLabel: 'tuple', brackets: '()', length: 2, entries: ['0: 1', '1: 2'] });
  assert.deepEqual(view(v.s), { kind: 'sequence', label: 'set[1]', shortLabel: 'set', brackets: '{}', length: 1, entries: ['0: 3'] });
  assert.deepEqual(view(v.d), { kind: 'mapping', label: 'dict[1]', shortLabel: 'dict', brackets: '{}', length: 1, entries: ["'k': 1"] });
  assert.deepEqual(view(v.c), { kind: 'mapping', label: 'Counter[2]', shortLabel: 'Counter', brackets: 'Counter({})', length: 2, entries: ["'a': 2", "'b': 1"] });
  assert.deepEqual(view(v.dd), { kind: 'mapping', label: 'defaultdict[1]', shortLabel: 'defaultdict', brackets: '{}', length: 1, entries: ["'x': 2"] });
  assert.deepEqual(view(v.q), { kind: 'sequence', label: 'deque[2]', shortLabel: 'deque', brackets: 'deque([])', length: 2, entries: ['0: 7', '1: 8'] });
});

test('値の見せ方：インスタンスと例外（例外は args も見せる）', () => {
  const v = lastVars(`class Dog:
    def __init__(self, name):
        self.name = name
d = Dog('Rex')
e = ValueError('bad')
`);
  assert.deepEqual(view(v.d), { kind: 'object', label: 'Dog', shortLabel: 'Dog', brackets: 'Dog{}', length: 1, entries: ["name: 'Rex'"] });
  assert.equal(m.label(v.e), 'ValueError');
  assert.equal(m.length(v.e), 1);
  assert.deepEqual(m.entries(v.e).map(([k]) => k), ['args']);
});

test('値の見せ方：どの種類でもない値は object として、__ で始まる印を除いて見せる（守り）', () => {
  const v = { a: 1, __pymark__: true };
  assert.deepEqual(view(v), { kind: 'object', label: 'object', shortLabel: 'object', brackets: '{}', length: 1, entries: ['a: 1'] });
});

test('staticmethod・classmethod の表示は、中の関数の表示（CPython と違いアドレスを付けない。ADR-006）を包む', () => {
  assert.deepEqual(output('def f():\n    pass\nprint(staticmethod(f))\nprint(classmethod(f))\n'),
    ['<staticmethod(<function f>)>', '<classmethod(<function f>)>']);
});

test('id()：CPython と同じくらいの大きさの数で、同じものは同じ数・違うものは違う数', () => {
  const [a, b, c] = output('xs = [1]\nys = xs\nprint(id(xs))\nprint(id(ys))\nprint(id([1]))\n').map(Number);
  assert.ok(a > 4_000_000_000);
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('id()：同じプログラムは何度実行しても同じ数（実行ごとに数え直す。台帳 XR-017）', () => {
  const src = 'xs = [1]\nprint(id(xs))\nprint(id(3))\nprint(id([2]))\n';
  const first = output(src);
  assert.deepEqual(output(src), first);
  assert.equal(Number(first[0]), 4_300_000_000);
});

test('date.today()・datetime.now() は今の日付・時刻で、time.sleep() の分だけ進む（ADR-013）', () => {
  const now = new Date();
  const [today, nowText, diff] = output(`import time
from datetime import date, datetime
print(date.today())
a = datetime.now()
time.sleep(90)
b = datetime.now()
print(a)
print((b - a).seconds)
`);
  const pad = (n) => String(n).padStart(2, '0');
  assert.equal(today, `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
  assert.match(nowText, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d{6})?$/);
  assert.equal(diff, '90');
});

test('datetime.timestamp() はローカル時刻の 1970-01-01 からの秒数', () => {
  const [t] = output('from datetime import datetime\nprint(datetime(2026, 11, 30, 9, 15, 30).timestamp())\n');
  assert.equal(Number(t), new Date(2026, 10, 30, 9, 15, 30).getTime() / 1000);
});

test('random は、種を指定しなければ実行ごとに違う列になる（ADR-013）', () => {
  const run = () => output('import random\nrandom.seed()\nprint(random.random(), random.random())\n')[0];
  assert.notEqual(run(), run());
});

test('hash()：ふつうのインスタンスの hash は、同じプログラムを何度実行しても同じ数（実行ごとに数え直す。ADR-017・台帳 XR-017 と同じ）', () => {
  const src = 'class A:\n    pass\n\n\nprint(hash(A()))\n';
  assert.deepEqual(output(src), output(src));
});

test('async のまだ対応していない使い方（as_completed の timeout・__await__ を持つ自作のクラスの await）は、TypeError で知らせる（ADR-020）', () => {
  const src = `import asyncio

class Waitable:
    def __await__(self):
        return iter([])


async def main():
    try:
        asyncio.as_completed([], timeout=1)
    except TypeError as e:
        print(e)
    try:
        await Waitable()
    except TypeError as e:
        print(e)


asyncio.run(main())
`;
  assert.deepEqual(output(src), [
    'asyncio.as_completed() の timeout は、まだ対応していません',
    'Waitable は await できません（__await__ を持つ自作のクラスの await は、まだ対応していません）',
  ]);
});

// ── enum・dataclasses・abc（ADR-021）：CPython と表示が違う所・まだ扱わない書き方 ──

test('ADR-021：__members__ は辞書で、Field は名前だけを表示する（CPython は mappingproxy と長い表示）', () => {
  const src = `from enum import Enum
from dataclasses import dataclass, fields


class C(Enum):
    A = 1
    B = 1


@dataclass
class P:
    x: int


print(C.__members__, fields(P(1)))
`;
  assert.deepEqual(output(src), ["{'A': <C.A: 1>, 'B': <C.A: 1>} (Field(name='x'),)"]);
});

test('ADR-021：CPython と例外の種類が違う誤り（@unique・@dataclass を付ける先、asdict・fields に渡す物）は TypeError', () => {
  const src = `from enum import unique
from dataclasses import dataclass, asdict, fields


def f():
    pass


for t in [lambda: unique(f), lambda: dataclass(f), lambda: asdict(3), lambda: fields(3)]:
    try:
        t()
    except TypeError as e:
        print(e)
`;
  assert.deepEqual(output(src), [
    '@unique は列挙型のクラスに付けます（function に付いています）',
    '@dataclass はクラスに付けます（function に付いています）',
    'asdict() には dataclass のインスタンスを渡します（int が渡されました）',
    'fields() には dataclass かそのインスタンスを渡します（int が渡されました）',
  ]);
});

/** 実行が止まったときのメッセージ */
const stopMessage = (src) => { try { new PyDebugger(src); } catch (e) { return e.message; } return null; };

test('ADR-021：まだ扱わない書き方は「まだ対応していません」で止まる（except では捕まえない）', () => {
  assert.equal(stopMessage('from enum import Enum\n\nC = Enum("C", "A B")\n'), 'NotImplemented: Enum(…) で列挙型を作る書き方 はまだ対応していません（3行目）');
  assert.equal(stopMessage('class M:\n    pass\n\n\nclass A(metaclass=M):\n    pass\n'), 'NotImplemented: ABCMeta 以外の metaclass はまだ対応していません（5行目）');
  assert.equal(stopMessage('from dataclasses import dataclass\n\n\n@dataclass(slots=True)\nclass P:\n    x: int\n'), 'NotImplemented: dataclass() の引数 slots はまだ対応していません（4行目）');
  assert.equal(stopMessage('from dataclasses import dataclass, field\n\nf = field(kw_only=True)\n'), 'NotImplemented: field() の引数 kw_only はまだ対応していません（3行目）');
  assert.equal(stopMessage('from dataclasses import field\n\nf = field(1)\n'), 'TypeError: field() の引数はキーワードで渡します（3行目）');
});

test('ADR-022：typing の型・lru_cache・partial・count は、ビューでは中を見せずに repr で書く', () => {
  const v = lastVars(`from typing import Optional
from functools import lru_cache, partial
from itertools import count
T = Optional[int]
@lru_cache
def f(x):
    return x
p = partial(f, 1)
c = count(3)
next(c)
`);
  assert.deepEqual(['T', 'f', 'p', 'c'].map(n => [m.kind(v[n]), m.literal(v[n])]), [
    ['other', 'typing.Optional[int]'], ['other', '<functools._lru_cache_wrapper object>'],
    ['other', 'functools.partial(<functools._lru_cache_wrapper object>, 1)'], ['other', 'count(4)'],
  ]);
});

test('ADR-023：NamedTuple とほかの基底・NamedTuple() のキーワード引数・namedtuple() の rename はまだ対応していない（CPython では動くので、比べるテストにはできない）', () => {
  assert.equal(stopMessage('from typing import NamedTuple, Generic, TypeVar\nT = TypeVar("T")\n\n\nclass P(NamedTuple, Generic[T]):\n    x: int\n'), 'NotImplemented: NamedTuple とほかの基底クラスを一緒に書く形 はまだ対応していません（5行目）');
  assert.equal(stopMessage('from typing import NamedTuple\n\nP = NamedTuple("P", x=int)\n'), 'NotImplemented: NamedTuple(名前, [(フィールド, 型), …]) 以外の呼び方 はまだ対応していません（3行目）');
  assert.equal(stopMessage('from collections import namedtuple\n\nP = namedtuple("P", "x def", rename=True)\n'), 'NotImplemented: namedtuple() の引数 rename はまだ対応していません（3行目）');
});

test('ADR-023：namedtuple() の引数の誤り（CPython の文面と同じ形は tests/messages-en.test.js）', () => {
  assert.equal(stopMessage('from collections import namedtuple\n\nnamedtuple("P")\n'), 'TypeError: namedtuple() の位置引数は 2 個ですが、1 個渡されました（3行目）');
  assert.equal(stopMessage('from collections import namedtuple\n\nnamedtuple("P", "x", default=1)\n'), 'TypeError: namedtuple() に default という引数はありません（3行目）');
  assert.equal(stopMessage('from typing import NamedTuple\n\nNamedTuple("P", [("x", int, 0)])\n'), 'TypeError: NamedTuple() のフィールドは (名前, 型) の組で書きます（3行目）');
});

test('ADR-049：itertools の引数の数の誤りの日本語の文面', () => {
  assert.equal(stopMessage('import itertools\n\nitertools.pairwise()\n'), 'TypeError: pairwise の引数は 1 個です（0 個渡されました）（3行目）');
  assert.equal(stopMessage('import itertools\n\nitertools.islice([1])\n'), 'TypeError: islice の引数は 2 個以上です（1 個渡されました）（3行目）');
});

test('ADR-022：組み込みの型に対応しない typing の型（Iterable・Deque）は呼び出せない（CPython は抽象クラスの文面や deque を作るので、比べるテストにはできない）', () => {
  assert.equal(stopMessage('import typing\n\ntyping.Iterable()\n'), 'TypeError: typing.Iterable からはインスタンスを作れません（3行目）');
});

test('同じプログラムを何度実行しても、組み込みのクラスと自分のクラスを辞書のキーにしたときにぶつからない（ADR-030 で見つけた）', () => {
  const src = 'class MyErr(Exception):\n    pass\nd = {ValueError: 1, MyErr: 2, object: 3}\nprint(len(d))\n';
  for (let i = 0; i < 3; i++) {
    assert.deepEqual(runPython(src).consoleLogs.map(l => l.text), ['3'], `${i + 1} 回目`);
  }
});

test('re：中身が 1 文字の物の並びでない繰り返しが深すぎると RecursionError、\\N{名前} は NotImplemented（ADR-041。CPython は照合できる）', () => {
  assert.match(stopMessage('import re\nre.match(r"(?:ab|c)*", "abc" * 3000)\n'), /^RecursionError: 正規表現の照合が深くなりすぎました/);
  assert.match(stopMessage('import re\nre.compile(r"\\N{EM DASH}")\n'), /^NotImplemented: 正規表現の \\N\{…\} はまだ対応していません/);
});

test('ADR-051：対応しているモジュールは名前の表にあり、その中の名前も表にある', () => {
  assert.deepEqual(AVAILABLE_MODULES.filter(m => !MODULE_NAMES[m]), []);
  for (const m of AVAILABLE_MODULES) {
    const names = Object.keys(importModule(m, null, {}).attrs);
    assert.deepEqual(names.filter(n => !MODULE_NAMES[m].has(n) && !COMMON_MODULE_NAMES.has(n)), [], m);
  }
});

test('ADR-051：名前の表は、CPython から作り直したものと同じ（表を作ったときと同じ版の python3 があるとき）', (t) => {
  const file = readFileSync(new URL('../src/engine/known-names.js', import.meta.url), 'utf8');
  const made = execFileSync('python3', [new URL('./tools/known_names.py', import.meta.url).pathname], { encoding: 'utf8' });
  const version = (s) => s.match(/作ったときの版：(.*)/)[1];
  if (version(file) !== version(made)) return t.skip(`${version(made)} で動かしています`);
  assert.equal(file, made);
});

test('ADR-051：hasattr() は、AttributeError 以外の例外をそのまま通す。コメントの中の引用符・括弧は、構文エラーの説明で数えない', () => {
  const src = 'class A:\n    @property\n    def x(self):\n        raise ValueError("bad")\n\n\ntry:\n    hasattr(A(), "x")\nexcept ValueError as e:\n    print(e)\n';
  assert.deepEqual(output(src), ['bad']);
  assert.throws(() => new PyDebugger("x = 1  # it's (\ny = (2\n"), { message: '構文エラー（2行目）: 括弧が閉じていません' });
});
