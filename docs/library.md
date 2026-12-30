# py-interpreter：Python のインタープリター単体（ライブラリ・CLI）

> [English](library.en.md)

PyVisualizer のエンジンを、画面とは別に「Python のインタープリター単体」として配るもの（[ADR-019](adr/ADR-019-interpreter-library.md)）。Python のプログラムを**ブラウザだけで**実行し、実行の過程（トレース）を**式の評価の単位で**返す。自分の可視化・自動採点・学習ログの分析に組み込める。

- Pyodide・Skulpt はブラウザで Python を動かすが、実行の過程を出さない。Python Tutor はサーバーの CPython が要り、記録は行ごとで、ライブラリとして組み込めない
- 中身は PyVisualizer の画面と同じエンジン（CPython 3.12 と出力・例外・変数の状態の変化を比べるテストで確かめている）。ステップ実行の「人」の単位の止まる所も画面と同じ
- **0.x の版では、トレースの形式は変わりうる**。研究で結果を再現したいときは、版を固定した URL を使う

## 使い方

### ブラウザ

1 つの ES モジュールで、ほかに何も要らない（共通コアと `@lezer/python` を中に含めている）。

```html
<script type="module">
  import { run, createDebugger, toJSON } from 'https://tntetsu.github.io/PyVisualizer/lib/py-interpreter-0.1.27.js';

  const result = run('x = 1 + 2 * 3\nprint(x)\n');
  console.log(result.status);        // 'ok'
  console.log(result.output);        // ['7']
  console.log(result.trace.length);  // 24（式の評価の単位のイベント）
</script>
```

| URL | 中身 |
|---|---|
| `https://tntetsu.github.io/PyVisualizer/lib/py-interpreter-X.Y.Z.js` | その版（変わらない。研究にはこちら） |
| `https://tntetsu.github.io/PyVisualizer/lib/py-interpreter.js` | 出した最新の版（版を上げると中身が変わる） |
| `https://tntetsu.github.io/PyVisualizer/lib/example.html` | 最小の利用例（コードを書いて実行し、トレースを表にする。HTML 1 枚） |

### Node

[GitHub の Release](https://github.com/tntetsu/PyVisualizer/releases) から `py-interpreter-X.Y.Z.js` を取ってきて import する（npm にはまだ出していない。Node 22 以上）。

```js
import { run } from './py-interpreter-0.1.27.js';
const { status, output, error } = run(source, { stdin: '3\n4\n' });
```

### CLI

Release の `py-interpreter-cli-X.Y.Z.mjs`（ライブラリを中に含めた 1 ファイル）。

```bash
node py-interpreter-cli-0.1.27.mjs program.py                  # 出力を表示する
node py-interpreter-cli-0.1.27.mjs program.py input.txt        # input() が input.txt を 1 行ずつ読む
node py-interpreter-cli-0.1.27.mjs program.py --trace out.json # トレースを JSON で書く（traceToJSON の形）
```

| 選択肢 | 意味 |
|---|---|
| `--lang en\|ja` | エラーメッセージの言語（既定 `en`） |
| `--max-steps N` | 記録するイベントの数の上限（既定 2,000,000） |
| `--trace FILE` | `{ version, status, output, error, trace }` を JSON で書く |
| `--no-env` | `--trace` で、各イベントの変数（`env`）を省く |
| `--version` | 版を表示する |

入力のファイルを省くと、`program.stdin` があれば読む。プログラムの出力は標準出力、エラーとイベントの数は標準エラーに出す。終了コードは、0 が正常、1 が Python のエラー・上限、2 が使い方の誤り。リポジトリの中では `node scripts/run.mjs` が同じもの。

## API

約束するのは、次の export だけ。エンジンの内部（値の内部の表現・AST の中身・`_` で始まるもの）は約束しない。

| export | 内容 |
|---|---|
| `run(source, options?)` | 実行して結果を返す。**Python のエラーでは投げない** |
| `createDebugger(result)` | `run` の結果からステップ実行の道具を作る（エラーで止まったトレースでも作れる） |
| `toJSON(value)` | トレースの値を、JSON にできる決まった形にする（下の「値の JSON の形」） |
| `repr(value)` | Python の `repr()` と同じ文字列 |
| `typeName(value)` | Python の `type(x).__name__` と同じ文字列 |
| `traceToJSON(trace, options?)` | トレース全体を JSON にできる形にする（学習ログの保存用） |
| `VERSION` | 版（`'0.1.27'`） |
| `BUILD` | 作ったときの情報 `{ version, core, coreCommit, commit, source }`（共通コアのタグとコミット、PyVisualizer のコミット） |

### run(source, options?)

| 選択肢 | 既定 | 意味 |
|---|---|---|
| `maxSteps` | 100,000 | 記録するイベントの数の上限（止まったときのトレースは、ちょうど上限か 1 つ多い）。超えたら `status: 'step-limit'` で止まる（無限ループの対策） |
| `stdin` | `''` | `input()` が 1 行ずつ読む文字列（足りなければ `EOFError`）。読んだ行は、端末で打ったときと同じく出力にも入る（`output` に出る） |
| `lang` | `'en'` | エラーメッセージの言語。`'en'` は CPython と同じ文面、`'ja'` は初学者向けの日本語の説明。`except` で捕まえた例外の `str(e)` もこの言語になる |

結果 `{ status, source, trace, output, consoleLogs, error }`：

| 欄 | 内容 |
|---|---|
| `status` | `'ok'`・`'syntax-error'`・`'runtime-error'`（捕まえられなかった例外）・`'step-limit'`・`'internal-error'`（エンジンの誤り。見つけたら知らせてほしい） |
| `trace` | イベントの配列（下の「トレースの形式」）。エラーのときも止まるまでのものを返す。構文エラーでは空 |
| `output` | 出力の行の配列（`print(..., end="")` の断片は行にまとめる） |
| `consoleLogs` | 出力の断片 `{ atIndex, text, eol }`。`atIndex` は出力したイベントの位置、`eol: false` は行の途中で終わる断片 |
| `error` | `null`、または `{ type, message, line, column }`。`type` は Python の例外の名前（`'ZeroDivisionError'`・`'SyntaxError'`・利用者が定義した例外のクラスの名前）。`step-limit`・`internal-error` では `null`。`message` は本文だけ（型と行を含まない。文面は版で変わりうる）。まだ対応していない書き方は `'NotImplemented'`（構文なら `status` は `'syntax-error'`）。インデントの誤りも `'SyntaxError'` になる（CPython は `IndentationError`） |

`exit()`・`quit()` は、その時点で正常に終わる（`status: 'ok'`）。使い方の誤り（`source` が文字列でない、`lang` が違う）だけは `TypeError` を投げる。

### createDebugger(result)

`run` の結果を、前にも後ろにも 1 つずつたどる道具（トレースはもうできているので、戻るのも一瞬）。

| 操作 | 内容 |
|---|---|
| `stepIn()`・`stepBack()` | イベントを 1 つ進む・戻る |
| `stepOver()`・`stepOut()` | 今のノードの中を飛ばす・今の関数を出るまで進む |
| `humanStep()`・`humanStepBack()` | 「人」が読む単位（代入・条件・ループの各回・関数の呼び出しと戻り）で進む・戻る。PyVisualizer の画面のステップのボタンと同じ所で止まる。止まる所は版で変わりうる |
| `continue(breakpoints)` | `[{ line: 3 }]` のような行に当たるまで進む |
| `getCurrentEvent()` | 今のイベント（終わっていれば `null`） |
| `getVariables('local' \| 'all')` | 今の変数（名前 → 値。値は `toJSON`・`repr` で読む） |
| `getCallStack()` | 今のコールスタック |
| `getConsoleOutput()` | 今までの出力の断片 |
| `isDone()` | 最後まで進んだか |
| `cursor`・`trace` | 今の位置・トレース（読むだけ） |

```js
const dbg = createDebugger(run('total = 0\nfor i in range(3):\n    total += i\n'));
for (dbg.humanStep(); !dbg.isDone(); dbg.humanStep()) {
  const ev = dbg.getCurrentEvent();
  console.log(ev.loc.line, repr(dbg.getVariables('all').total));
}
// 1 0 → 2 0 → 3 0 → 2 0 → 3 1 → 2 1 → 3 3（for の各回で止まる）
```

### repr・typeName

`repr` は、利用者のクラスの `__repr__` を呼ぶ。呼んでも、実行の記録（`trace`・`output`）は変わらない（使い捨ての記録器の上で呼ぶ）。`__repr__` が例外を投げた・10,000 ステップで終わらないときは、既定の表示（`<__main__.P object>`）を返す。

## トレースの形式

`trace` はイベントの配列。式や文の評価を始めるとき（`enter`）と終えたとき（`exit`）に 1 つずつ記録する。各イベントは、その時点の変数の写し（スナップショット）を持つので、どの時点にも戻れる（オムニシェント・デバッグ）。

| 欄 | 内容 |
|---|---|
| `phase` | `'enter'`（評価を始める）・`'exit'`（終える） |
| `nodeType` | ノードの種類（下の表） |
| `loc`・`end` | ソースの位置 `{ line, column }`（どちらも 1 始まり。`end` は最後の文字を含む）。`end` は式のノードだけで、文では `null`。ノードの文字列は、ソースを `loc` から `end` まで切り出す |
| `depth` | ノードの入れ子の深さ |
| `callDepth` | 関数の呼び出しの深さ |
| `callStack` | コールスタック `[{ name, loc, args, callId }]`（`callId` は呼び出しごとの通し番号。同じ関数の呼び出しを区別する） |
| `env` | 変数の写し。内側のスコープから順の、名前 → 値の配列（最後がモジュールの変数） |
| `value` | 評価の結果（`exit` のときだけ。値は `toJSON`・`repr` で読む） |
| `matchIdx` | 対になる `enter`／`exit` の位置 |
| `flow` | 実行の流れの番号（ジェネレーター・asyncio のタスク・スレッドのあるプログラムだけ。1 がプログラムの本体） |

ほかの欄（`frameEnvs`・`globalBlockVars` など）は画面の都合のもので、約束しない（`traceToJSON` は書かない）。

### 例：`x = 1 + 2 * 3`

16 個のイベントになる。

| 位置 | phase | nodeType | value |
|---|---|---|---|
| 0 | enter | Program | |
| 1 | enter | ExpressionStatement | |
| 2 | enter | AssignmentExpression | |
| 3 | enter | BinaryExpression（`1 + 2 * 3`） | |
| 4 | enter | Literal | |
| 5 | exit | Literal | `1` |
| 6 | enter | BinaryExpression（`2 * 3`） | |
| 7 | enter | Literal | |
| 8 | exit | Literal | `2` |
| 9 | enter | Literal | |
| 10 | exit | Literal | `3` |
| 11 | exit | BinaryExpression | `6` |
| 12 | exit | BinaryExpression | `7` |
| 13 | exit | AssignmentExpression | `7` |
| 14 | exit | ExpressionStatement | `7` |
| 15 | exit | Program | `7` |

### ノードの種類

意味が同じ構文には JavaScript（ESTree）の名前を流用し、Python 固有の構文には新しい名前を足している。

| nodeType | Python |
|---|---|
| `Program` | プログラム全体 |
| `ExpressionStatement` | 式文・代入文の外側 |
| `AssignmentExpression` | 代入（`=`・`+=` など。アンパック・連続代入も） |
| `NamedExpression` | `:=` |
| `Identifier`・`Literal`・`TemplateLiteral` | 名前・リテラル・f 文字列 |
| `BinaryExpression`・`UnaryExpression`・`LogicalExpression` | 二項演算・単項演算・`and`／`or` |
| `CompareChain` | 比較の連鎖（`1 < x <= 3`） |
| `ConditionalExpression` | 条件式（`a if c else b`） |
| `CallExpression`・`MemberExpression` | 呼び出し・属性と添字とスライス |
| `ArrayExpression`・`TupleExpression`・`DictExpression`・`SetExpression` | list・tuple・dict・set の表示 |
| `ListComprehension`・`DictComprehension`・`SetComprehension`・`GeneratorExpression` | 内包表記・ジェネレーター式 |
| `ArrowFunctionExpression` | `lambda` |
| `YieldExpression` | `yield`・`yield from` |
| `AwaitExpression` | `await` |
| `IfStatement`・`WhileStatement`・`ForOfStatement` | `if`・`while`・`for` |
| `BreakStatement`・`ContinueStatement`・`ReturnStatement`・`EmptyStatement` | `break`・`continue`・`return`・`pass` |
| `FunctionDeclaration`・`ClassDeclaration`・`DecoratedStatement` | `def`・`class`・デコレーター |
| `BlockStatement` | 関数の本体 |
| `TryStatement`・`RaiseStatement`・`AssertStatement` | `try`・`raise`・`assert` |
| `WithStatement`・`MatchStatement`・`DeleteStatement`・`GlobalStatement` | `with`・`match`・`del`・`global`／`nonlocal` |
| `ImportStatement`・`ImportFromStatement` | `import`・`from … import` |
| `LoopBinding` | `for`・内包表記の各回のループ変数への代入（AST にはなく、記録するときだけ作る。[ADR-003](adr/ADR-003-python-trace-additions.md)） |
| `ExceptBinding` | `except` で例外を捕まえたところ（[ADR-006](adr/ADR-006-classes-and-exceptions.md)） |
| `CaseTest`・`CaseBinding` | `match` の `case` を試すところ・当てはまったところ（[ADR-012](adr/ADR-012-decorators-with-match.md)） |
| `WithBinding` | `with … as` の代入 |

## 値の JSON の形

トレースの値はエンジンの内部の表現のままで、それは約束しない。`toJSON`・`traceToJSON` で、次の形にして読む（この形は約束する）。

| Python | JSON |
|---|---|
| `int`（±(2^53−1) の範囲） | 数（`3`） |
| `int`（それより大きい） | `{"type": "int", "value": "1180591620717411303424"}` |
| `float` | `{"type": "float", "value": 2.5}`（`inf`・`-inf`・`nan` は文字列） |
| `str`・`bool`・`None` | 文字列・真偽値・`null` |
| `list`・`tuple`・`set`・`frozenset`・`deque` | `{"type": "list", "items": [...]}`（`type` だけ違う。`deque` は `maxlen` も） |
| 名前付きタプル（`namedtuple`・`NamedTuple`） | `{"type": "tuple", "class": "Point", "fields": ["x", "y"], "items": [...]}`（tuple の形に `class`・`fields` を足したもの。ADR-023） |
| `dict`・`Counter`・`defaultdict` | `{"type": "dict", "entries": [[key, value], ...]}`（`Counter` などは `"subtype": "Counter"`） |
| インスタンス | `{"type": "object", "class": "Dog", "attrs": {...}}`（`datetime` などは `"module"` も） |
| 例外のインスタンス | `{"type": "exception", "class": "ValueError", "args": [...], "attrs": {...}}` |
| 関数・`lambda` | `{"type": "function", "name": "f"}`（`lambda` は `"<lambda>"`） |
| 組み込み関数 | `{"type": "builtin_function", "name": "len"}` |
| クラス（`int` などの組み込みの型も） | `{"type": "class", "name": "Dog"}` |
| モジュール | `{"type": "module", "name": "math"}` |
| `range` | `{"type": "range", "start": 0, "stop": 5, "step": 1}` |
| `slice` | `{"type": "slice", "repr": "slice(1, 5, None)"}`（ADR-038） |
| イテレーター・ジェネレーター | `{"type": "generator", "repr": "<generator object gen>"}` など |
| コルーチン・asyncio のタスクなど | `{"type": "coroutine", "repr": "<coroutine object f>"}`・`{"type": "Task", "repr": "<Task pending name='Task-2' coro=<f()>>"}` など（`Task`・`Future`・`Queue`・`Lock`・`Event`・`TaskGroup` は、その時の状態の `repr`） |

同じオブジェクトを 2 か所から指す所（循環を含む）は、初めの所に `"id": n` を付け、2 回目からは `{"type": "ref", "id": n}` と書く。`traceToJSON` では、1 つのイベントの中で番号をそろえる（イベントをまたいだ同じオブジェクトは書かない）。

`traceToJSON(trace, { env: false })` は各イベントの `env` を省く。`env` を含めると、イベントの数 × 変数の量だけ大きくなる（10 万イベントなら数百 MB になりうる）。

## 扱えないもの（Known Limitations）

### 構文・組み込み関数・モジュール

次の例は、エラーになる（`tests/library.test.js` が、ここの例が本当に扱えないことを確かめる。扱えるようにしたら、この表から外す）。

| もの | 例 | 結果 |
|---|---|---|
| async ジェネレーター（`async def` の中の `yield`） | `async def f():\n    yield 1` | NotImplemented（not supported） |
| async の内包表記 | `async def f(y):\n    return [x async for x in y]` | NotImplemented（not supported） |
| 複素数 | `x = 1j` | NotImplemented（not supported） |
| `@` 演算子 | `x = a @ b` | NotImplemented（not supported） |
| ドットを含むモジュール名 | `import os.path` | ModuleNotFoundError（not supported） |
| `ABCMeta` 以外の `metaclass` | `class A(metaclass=M): pass` | NotImplemented（not supported） |
| `Flag`・`IntFlag`、`Enum("C", "A B")` の形 | `from enum import Flag\nclass N(Flag):\n    ONE = 1` | NotImplemented（not supported） |
| `dataclass` の `slots`・`kw_only` など、`field` の `kw_only`・`metadata` など | `from dataclasses import dataclass\n@dataclass(slots=True)\nclass P:\n    x: int` | NotImplemented（not supported） |
| `type` 文 | `type X = int` | NotImplemented（not supported） |
| ファイルの読み書き | `open("a.txt")` | NotImplemented（not supported） |
| ファイルを使う `json.dump`・`json.load`、`json` の `cls=` | `import json\njson.dump([1], None)` | NotImplemented（not supported） |
| 次の 24 個（と `__future__`）以外のモジュール：`math`・`random`・`time`・`datetime`・`collections`・`copy`・`statistics`・`string`・`asyncio`・`threading`・`queue`・`concurrent.futures`・`enum`・`dataclasses`・`abc`・`heapq`・`itertools`・`functools`・`typing`・`json`・`re`・`sys`・`bisect`・`operator` | `import os` | ModuleNotFoundError |
| 正規表現の `\N{名前}` | `import re\nre.compile(r"\N{EM DASH}")` | NotImplemented（not supported） |
| `eval`・`exec`・`compile` | `eval("1")` | NotImplemented（not supported） |
| `complex` | `complex(1, 2)` | NotImplemented（not supported） |
| `bytes` のリテラル | `x = b"ab"` | NotImplemented（not supported） |
| `bytearray`・`memoryview` | `bytearray(2)` | NotImplemented（not supported） |
| 例外のグループ（`except*`） | `try:\n    pass\nexcept* ValueError:\n    pass` | NotImplemented（not supported） |
| 型引数（Python 3.12） | `def f[T](x): return x` | NotImplemented（not supported） |
| 関数・`int`・`str` を混ぜた列挙型・名前付きタプル・`__slots__` のあるクラスなどを渡す `dir()` | `dir(print)` | NotImplemented（not supported） |
| クラス・モジュールを渡す `vars()` | `class A:\n    pass\nvars(A)` | NotImplemented（not supported） |
| `ascii` | `ascii("a")` | NotImplemented（not supported） |
| `aiter`・`anext` | `anext(iter([]))` | NotImplemented（not supported） |

Python にあるのにまだ対応していない名前（組み込みの名前、メソッドや属性、使えるモジュールの中の名前）を使うと、`… exists in Python, but it is not supported yet` で止まる（種類は `NotImplemented` で、プログラムの `except` では捕まらない。`from … import` は `ImportError`）。Python にない名前は、つづりの間違いとして `AttributeError`・`NameError` になる（[ADR-051](adr/ADR-051-unsupported-names.md)）。

自作のクラスの特殊メソッドのうち、`__del__`・`__getattribute__` と列挙型の `__new__` は、クラスを定義したときに `NotImplemented` で止まる（ほかは [ADR-052](adr/ADR-052-special-methods.md)）。

ほかに、`breakpoint`・`help` などの対話用の組み込み関数もない。使えるモジュールの中でも、`functools.partialmethod` は使うと NotImplemented、`sys.stdin.buffer`・`sys.path`・`sys.version_info` などはない。

扱いが CPython と違うもの：

- `input()`・`sys.stdin` で読んだ行が出力に入る（CPython に標準入力をパイプで渡したときは入らない。自動採点で CPython の出力と比べるときは、読んだ行を除く）。`sys.stderr` に書いたものは出力に `level: 'warn'` で入る。`sys.argv` は `['main.py']`（[ADR-044](adr/ADR-044-sys.md)）
- `exit("文")`・`sys.exit("文")` の文は、出力に `level: 'warn'` で入る（CPython は標準エラーに出して終了コード 1。PyVisualizer の `status` は `'ok'`。[ADR-047](adr/ADR-047-exit-message-and-c-type-names.md)）
- モジュールの最上位の `globals()`・`locals()`・`vars()`・`dir()` には、プログラムで定義した名前だけが入る（CPython は `__name__`・`__builtins__` などのモジュールの名前も入る）
- モジュールを渡す `dir(math)` には、エンジンにある名前だけが入る（CPython は `__doc__`・`__loader__` などと、エンジンにまだない関数も入る）。`dir()` に出る名前（`__sizeof__`・例外の `__traceback__` など）には、`getattr()` で引けないものがある。組み込みの値・例外の名前は CPython 3.12 のもの（[ADR-035](adr/ADR-035-dir-object.md)・[ADR-036](adr/ADR-036-dir-builtins.md)）
- 列挙型の `__members__` は辞書（CPython は `mappingproxy`）、`dataclasses.fields()` の `Field` は名前だけを持つ（`Field(name='x')`）。dataclass の作った `__init__` はトレースにフレームを作らない（[ADR-021](adr/ADR-021-enum-dataclasses-abc.md)）

- 型注釈は評価しない（`def f(x: Undefined)` の注釈の名前が定義されていなくても動く。CPython で `from __future__ import annotations` を書いたときと同じ）。typing の型は実行時に検査しない（CPython と同じ）。[ADR-022](adr/ADR-022-itertools-functools-typing.md)

使える範囲の全体は [README の「使える Python の範囲」](../README.md#使える-python-の範囲) と同じ。

### 実行

| 事柄 | 内容 |
|---|---|
| 呼び出しの深さ | CPython と同じ 1000 段で `RecursionError`（`sys.setrecursionlimit()` で変えられる）。ただし、組み込み関数（`map`・`sorted` など）に渡した関数や特殊メソッド（`__str__` など）の中から呼び出しを重ねる再帰は、ホストの JavaScript のスタックで止まる（Node で約 500 段） |
| 実行の長さ | `maxSteps`（既定 100,000 イベント）で止まる。トレースはすべてメモリに持つので、大きくすると多くのメモリを使う |
| 決まらない値 | 種のない `random`、`time.time()`・`datetime.now()` は実行ごとに変わる。同じ結果がほしいときは `random.seed(整数)` を使う（CPython と同じ乱数の列になる） |
| `time.sleep()` | 待たずに、時刻だけを進める |
| `asyncio` | イベントループは仮の時計で動く（`asyncio.sleep()` は待たずに時刻だけを進める。順は CPython と同じ。ただし長い計算をはさむと、CPython では計算の間も時計が進むので、タイマーの順が変わることがある）。待っているタスクがあるのに進められるものがないときは、CPython のように止まったままにならず `RuntimeError` で止まる。結果を取り出さなかったタスクの例外・`await` しなかったコルーチンの知らせ（CPython の標準エラーの文）は、プログラムの終わりに出力に書く（`consoleLogs` の `level` が `'warn'`）。asyncio の範囲は [ADR-020](adr/ADR-020-async-await-asyncio.md) |
| `threading` | スレッドはステップ実行で止まる所でだけ切り替わり、順は決まっている（何度実行しても同じ。CPython は変わる）。`time.sleep()` は仮の時計で、0 秒なら次のスレッドに譲る。どのスレッドも進めないときは、CPython のように止まったままにならず、`error.type` が `'Deadlock'` のエラーで止まる（Python の例外ではないので `try` で捕まえられない）。スレッドの中の捕まえなかった例外は、`Exception in thread 名前:` と最後の行（`ValueError: boom`）を `level` が `'warn'` で出力に書く（CPython のトレースバックの中の行は書かない）。`map`・`sorted` などに渡した関数やジェネレーターの中では、スレッドを待たせられない（`NotImplementedError`）。`ThreadPoolExecutor.map()` は呼んだ所ですべての仕事が終わるまで待つ。`max_workers` の既定は 8（CPython は CPU の数 + 4）。同期なしの共有の読み書きは、イベントの `races` に入る（画面の「データ競合の候補」。約束する欄ではない）。範囲は [ADR-048](adr/ADR-048-threads.md) |
| 表示 | 集合は入れた順に表示する（CPython はハッシュ値の順）。インスタンスの既定の表示（`<__main__.Dog object>`）・`<generator object f>` にアドレスを付けない |
| `re` | フラグ（`re.I` など）はただの `int`（`print(re.I)` は CPython の `re.IGNORECASE` ではなく `2`）。照合はバックトラックで、中身が 1 文字の物の並びでない繰り返し（`(?:ab|c)*` など）が数百回を超えると、ホストのスタックで `RecursionError` になる（`\w+`・`(?:ab)*`・`(\d,)*`・`(?:a|b)*` は長い文字列でもよい）。範囲は [ADR-041](adr/ADR-041-re.md) |
| 実行の並行 | 実行は同期的に最後まで行う（`run` は返るまで止まる）。長い実行で画面を止めたくないときは、Web Worker の中で呼ぶ |

## 版と変更の記録

版は `0.MINOR.PATCH`。PyVisualizer の画面の公開とは別に数える。

- **MINOR**：約束した API・トレースの欄・値の JSON の形を、前と合わない形に変えたとき
- **PATCH**：形は同じで、同じプログラムのトレースの中身（止まる所・エラーの文面・新しく扱える構文）が変わるとき（共通コアを新しくしたときを含む）

古い版は直さない（バグを直したら新しい PATCH を出す）。版を固定した URL の中身は変わらない。

### 変更の記録

| 版 | 日付 | 内容 |
|---|---|---|
| 0.1.27 | 2026-12-30 | CPython と違っていた所を直した（[ADR-053](adr/ADR-053-format-zero-fill-title-sum-future.md)）：そろえ方と 0 埋めを両方書いた書式（`f"{5:>05b}"` は `00101`。前は空白で埋めた）、`=` で始まる書式指定（`f"{n:=05d}"`。前は `SyntaxError`）、0 埋めと桁区切り（`f"{1234:09,}"` は `0,001,234`）、`str.title()`・`capitalize()`・`swapcase()`（`"o’hare".title()` は `O’Hare`、`'ǆ'.capitalize()` は `ǅ`）、`sum()` の初めの値にリスト・タプル・自作のクラス（前は `TypeError`。足せないときの文面は `+` と同じになった）、`from __future__ import print_function, division` など（前は `ImportError`） |
| 0.1.26 | 2026-12-29 | 自作のクラスの特殊メソッドを増やした（[ADR-052](adr/ADR-052-special-methods.md)）：`__iadd__` などの複合代入、`__and__`・`__or__`・`__xor__`・`__lshift__`・`__rshift__` と `__r…__`、`__invert__`、`__int__`・`__float__`・`__index__`・`__round__`・`__trunc__`・`__floor__`・`__ceil__`、`__divmod__`、`__reversed__`、`__copy__`・`__deepcopy__`、`__getattr__`・`__setattr__`・`__delattr__`、`__new__`、`__init_subclass__`（`class A(Base, flag=True)` も）、`__set_name__` とディスクリプター（`__get__`・`__set__`・`__delete__`）、`__class_getitem__`。基底を書かないクラスの `super().__init__()`、`object.__new__`・`object.__setattr__` など。`str.upper` のように型から取り出したメソッド（`map(str.upper, xs)`・`key=str.lower`）。`str` の `translate`・`maketrans`・`casefold`・`expandtabs`・`format_map`・`istitle`・`isascii`・`isidentifier`・`isprintable`、`dict` の `fromkeys`・`popitem`、`math` の `prod`・`lcm`・`dist`・`fmod`・`copysign`・`modf`・`sinh`・`tanh`・`asinh`・`acosh`・`atanh`・`log1p`・`expm1`。直した誤り：`int(None)`・`float([1])` は `TypeError`（前は `ValueError`）、`reversed(集合)` などは `TypeError`、`round("a")` がエンジンの誤りになっていた、`+=` のエラーの文面、派生クラスの `__r…__` を先に呼ぶ、`raise AttributeError` を投げる property の `hasattr` |
| 0.1.25 | 2026-12-29 | まだ対応していない名前や書き方を、書き間違いのように知らせないようにした（[ADR-051](adr/ADR-051-unsupported-names.md)）：Python にある名前（`str.encode`・`ascii`・`math.prod` など）は `NotImplemented: … exists in Python, but it is not supported yet`（前は `AttributeError`・`NameError`）。まだ対応していない構文の `error.type` は `'NotImplemented'`（前は `'SyntaxError'`。`status` は `'syntax-error'` のまま）。import できないモジュールの文面を、標準ライブラリとそれ以外で分けた。自作のクラスの、まだ呼ばない特殊メソッド（`__getattr__`・`__iadd__`・`__int__` など）を黙って無視せずに知らせる。`hasattr` は Python にある名前なら `True`。直した誤り：`|=`・`&=`・`-=`・`^=`・`*=`、`a[i] += [...]`、`deque`・`Counter` の複合代入が、同じ物を指す別の名前から見えなかった。辞書の `|`・`|=`、`Counter` の `&`・`|`。`%#x`・`%.3d` などの書式。文字列の中に `#` のある行の行継続。閉じていない引用符（`s = 'abc`）を見逃していた |
| 0.1.24 | 2026-12-28 | 組み込みの関数・メソッドが、受け取った引数を黙って捨てないようにした（[ADR-049](adr/ADR-049-builtin-arguments.md)）：`split` の回数・`splitlines(keepends)`・`find` や `startswith` の範囲・`min`／`max` の `default`・`zip(strict=True)`・`print(file=…)` などに対応し、CPython にない引数は同じ `TypeError`、まだ使わない引数は `NotImplemented` にする。`str.rsplit`。`__call__` を持つクラスのインスタンスを関数のように呼べる（[ADR-050](adr/ADR-050-call-dunder.md)）。大きな整数の `pow`（3 引数）・`round`・`range`・`enumerate`・`math.log`・小数との比較を正確にした。小数にできないほど大きな整数の計算は `inf` ではなく `OverflowError`。`90.` のような小数点で終わる小数。関数ごとに字下げがタブと空白で違うプログラム。値の JSON の `range` の端は、安全な整数の範囲を超えたら `{"type": "int", "value": "…"}` |
| 0.1.23 | 2026-12-15 | `threading` に `Event`・`Condition`・`Semaphore`・`BoundedSemaphore`、`queue`（`Queue`・`LifoQueue`・`PriorityQueue`・`Empty`・`Full`）、`concurrent.futures`（`ThreadPoolExecutor`・`Future`・`as_completed`・`wait`。スレッドの作り方と名前は CPython と同じ手順、既定の `max_workers` は 8）を足した。`import a.b` の形の import。`str(KeyError("k"))` が CPython と同じ `'k'` に（前は `k`）。鍵のかかっていない `RLock` の repr が CPython と同じ `owner=0` に（前は `owner=None`）。`threading` モジュールの中身が増えたので、それを import したプログラムのトレースのモジュールの値が変わる。import できないモジュールの案内の一覧に `queue`・`concurrent.futures`。[ADR-048](adr/ADR-048-threads.md) の段階 2 |
| 0.1.22 | 2026-12-15 | `threading`（`Thread`・`Lock`・`RLock`・`current_thread`・`main_thread`・`active_count`・`enumerate`）。スレッドは止まる所でだけ切り替わり（順は決まっている）、`time.sleep` は仮の時計で 0 秒なら譲る。スレッドは実行の流れ（`flow`、`flows` の種類 `thread`）になる。どのスレッドも進めないときは `error.type` が `'Deadlock'`。スレッドの中の捕まえなかった例外を出力に `level: 'warn'` で書く。取り出したメソッド（`obj.m(…)`）の再帰が CPython と同じく 1000 段まで動くようにした（前は約 550 段で `RecursionError`）。[ADR-048](adr/ADR-048-threads.md)・[ADR-015](adr/ADR-015-evaluator-trampoline.md) の追記 |
| 0.1.21 | 2026-12-14 | `exit("文")`・`sys.exit("文")` の文を出力に `level: 'warn'` で書くようにした（CPython は標準エラーに出す。前は何も出さなかった）。エラーの文面の型の名前を、CPython と同じく C で書かれた型にモジュールの名前を付けた形にした（`datetime.date`・`datetime.time`・`datetime.timedelta`・`re.Pattern`・`re.Match`・`_io.TextIOWrapper`。前は `date` など）。`type(x).__name__`・`typeName()`・値の JSON は変わらない（`date`）。捕まえた例外の文面がトレースに写るので、その文面も変わる。[ADR-047](adr/ADR-047-exit-message-and-c-type-names.md) |
| 0.1.20 | 2026-12-14 | `sys`（`stdin` の `readline()`・`read()`・`readlines()`・`for line in sys.stdin`、`stdout`・`stderr` の `write()`、`exit()`・`setrecursionlimit()`・`getrecursionlimit()`・`maxsize`・`argv`。`sys.stdin` は `input()` と同じ `stdin` の行を続きから読み、読んだ行を出力に書く。`sys.stderr` の出力は `level: 'warn'`。[ADR-044](adr/ADR-044-sys.md)）、`bisect`・`operator`（`itemgetter`・`attrgetter`・`methodcaller` と演算子の関数。[ADR-045](adr/ADR-045-bisect-operator.md)）を import できるようにした。`datetime.time` と `datetime` の `time()`・`combine(date, time)`（[ADR-046](adr/ADR-046-datetime-time.md)）。`aiter`・`anext`（前は `NameError`）と `functools.partialmethod`（前は `ImportError`）は、使うと `NotImplemented`。import できないモジュールの案内の一覧に `sys`・`bisect`・`operator`。トレースの形・値の JSON の形は 0.1.19 と同じ |
| 0.1.19 | 2026-12-14 | f 文字列の入れ子の書式指定（`f"{x:>{w}.{p}f}"`。書式指定は値の後・`!r` の前に作る。[ADR-042](adr/ADR-042-fstring-nested-spec.md)）。書式化で、自作のクラスの `__format__` を呼ぶようにした（書式指定が空でも。前は黙って `str()`）。`date`・`datetime` の書式指定は `strftime` の書式（`f"{d:%Y/%m/%d}"`。前は `NotImplemented`）。`None`・リスト・`__format__` のないインスタンスに書式指定を付けると CPython と同じ `TypeError: unsupported format string passed to NoneType.__format__`（前は黙って通した）。書式のエラーの種類・英語の文面・検査の順を CPython と同じにした（`Unknown format code 'd' for object of type 'float'`・`Cannot specify ',' with 's'.` など）。`z` の指定、`format(1e20, "#")` の `1.e+20`（[ADR-043](adr/ADR-043-format-dunder.md)）。直したもの：括弧のないジェネレーター式の受け手が組のとき（`sum(v for k, v in d.items())`）に読み取りが止まらなかった（ほかの引数と並べたら `SyntaxError: Generator expression must be parenthesized`）。トレースの形・値の JSON の形は 0.1.18 と同じ（`__format__` を持つ自作のクラスの値を書式化すると、`__format__` のフレームが出る） |
| 0.1.18 | 2026-12-14 | `json`（`dumps`・`loads`・`JSONDecodeError`。読めない JSON の文面・位置・属性は CPython と同じ。[ADR-040](adr/ADR-040-json.md)）と `re`（正規表現。構文・照合・`re.error` の文面と位置は CPython と同じ。フラグはただの `int`。[ADR-041](adr/ADR-041-re.md)）を import できるようにした。`frozenset` と集合のメソッドの残り（[ADR-039](adr/ADR-039-frozenset.md)）、`slice` と自作のクラスの `__getitem__`・`__setitem__`・`__delitem__`（[ADR-038](adr/ADR-038-slice-and-subscript-methods.md)）、`%` 書式の `%(name)s`（[ADR-037](adr/ADR-037-percent-mapping.md)）。直したもの：括弧で次の行に続く見出しの行（`for x in [1,\n 2]:`）が `SyntaxError` になっていた、`repr()` が印字できない文字をそのまま出していた（CPython と同じく `\x00`・`\ufeff` の形に）、文字列リテラルの `\U` と 8 進のエスケープを読んでいなかった。トレースの形・値の JSON の形は 0.1.17 と同じ（`frozenset` は `set` と同じ形で `type` が `frozenset`、`slice` は repr の写し、`re` の Pattern・Match は組み込みのクラスのインスタンス） |
| 0.1.17 | 2026-12-14 | `dir()` に組み込みの値と型（`int`・`float`・`bool`・`str`・`list`・`tuple`・`dict`・`set`・`None`・`range`）・組み込みの例外とそれを基底にした自作の例外・dataclass・抽象基底クラス・列挙型（`Enum`）のクラスとメンバーを渡せるようにした（前は `NotImplemented`）。名前の並びは CPython 3.12 と同じ。`dir(object())` が `__dict__`・`__module__`・`__weakref__` を含めて返していたのを直した（0.1.16 のバグ。CPython と同じ 24 個にした）。関数・`int`・`str` を混ぜた列挙型・名前付きタプル・`__slots__` のあるクラスは `NotImplemented`（文面が変わる）。トレースの形・値の JSON の形は 0.1.16 と同じ。[ADR-036](adr/ADR-036-dir-builtins.md) |
| 0.1.16 | 2026-12-14 | 辞書の表示の中の `**` 展開（`{**defaults, **options}`）を使えるようにした（前は `SyntaxError`）。`f(**obj)` も `keys()` と `__getitem__` を持つ物を受け取る（前は辞書だけ）。`**` の後ろが辞書でなければ CPython と同じ `TypeError: 'list' object is not a mapping`。`dir(obj)` を自作のクラス・そのインスタンス・モジュールに使えるようにした（前は `NotImplemented`）。名前の並びは CPython 3.12 と同じで、`__dir__` があればその結果を並べ替えたもの（モジュールはエンジンにある名前だけ）。組み込みの値・dataclass・例外・列挙型などは `NotImplemented`（文面が変わる）。`dir()` に引数を 2 つ渡すと CPython と同じ `TypeError`。トレースの形・値の JSON の形は 0.1.15 と同じ。[ADR-034](adr/ADR-034-dict-unpacking.md)・[ADR-035](adr/ADR-035-dir-object.md) |
| 0.1.15 | 2026-12-14 | `d.update()` にキーワード引数・(キー, 値) の組の並び・`keys()` と `__getitem__` を持つ物を渡せるようにした（前は辞書だけで、ほかは `NotImplemented`）。`dict()`・`update()` の組の長さ・並びでない要素・位置引数 2 つの英語の文面を CPython と同じにした（何番目の要素かを書く）。`locals()`・`globals()`・引数のない `vars()`・`dir()` を使えるようにした（前は `NameError`・`NotImplemented`）。関数の中の `locals()` は CPython 3.12 と同じく呼び出しごとに 1 つの辞書を呼ぶたびに合わせ直し、`globals()` は書くと変数が変わる。モジュールの最上位ではプログラムで定義した名前だけが入る。`__name__` は `'__main__'`（前は `NameError`）。`functools.singledispatchmethod` を使えるようにした（前は `ImportError`）。`dir(obj)`・クラスの本体の `locals()`・`classmethod` に重ねた `singledispatchmethod` は `NotImplemented`。トレースの形・値の JSON の形は 0.1.14 と同じ。[ADR-031](adr/ADR-031-dict-update-arguments.md)・[ADR-032](adr/ADR-032-locals-globals-dir.md)・[ADR-033](adr/ADR-033-singledispatchmethod.md) |
| 0.1.14 | 2026-12-14 | `class C(str, Enum)`・`class N(int, Enum)` を使えるようにした（前は `TypeError: bases must be classes`）。メンバーは値として比べ・計算でき、`str()`・`print` は `C.RED`（Enum と同じ）。列挙型でないクラスの基底に `int`・`str` を書くと `NotImplemented`。`functools.singledispatch` を使えるようにした（前は `ImportError`）。最初の引数の型の MRO の順に実装を選び、`@f.register(型)`・型注釈の付いた関数の `@f.register`・`f.register(型, 関数)`・`f.registry`・`f.dispatch(型)` が使える。同じページで 2 回目以降に run すると、クラスを辞書のキーにしたときにキーが重なることがあったのを直した。トレースの形・値の JSON の形は 0.1.13 と同じ。[ADR-029](adr/ADR-029-enum-mixin-bases.md)・[ADR-030](adr/ADR-030-singledispatch.md) |
| 0.1.13 | 2026-12-14 | `itertools.tee` を使えるようにした（前は `ImportError`）。分けたイテレーターはどれも先頭から全部の値を読め、元のイテレーターは 1 回だけ進む。組み込みの型の `__name__` をモジュールの名前を除いた名前にした（`type(chain(...)).__name__` は `chain`、`partial` も。前は `itertools.chain`）。`cached_property` の型の名前を CPython と同じ `functools.cached_property` にした（値の JSON の `type`・エラーの文面 `'functools.cached_property' object has no attribute ...` が変わる。0.1.11・0.1.12 では `cached_property`）。トレースの形は 0.1.12 と同じ。[ADR-028](adr/ADR-028-itertools-tee.md) |
| 0.1.12 | 2026-12-14 | `vars(obj)` を使えるようにした（前は `NameError`）。`vars(obj)`・`obj.__dict__` はインスタンスごとに 1 つの辞書で、辞書を書き換えるとインスタンスの属性に届き、属性を書き換えると辞書にも出る（前は `obj.__dict__` が写しで、`self.__dict__.update(...)` が黙って何もしなかった）。引数のない `vars()`・クラス・モジュールを渡す形は `NotImplemented`、`__dict__` のない値は `TypeError`。トレースの形・値の JSON の形は 0.1.11 と同じ。[ADR-027](adr/ADR-027-vars-instance-dict.md) |
| 0.1.11 | 2026-12-14 | `functools.cached_property` を使えるようにした（前は `ImportError`）。初めて引いたときだけメソッドを呼び（トレースにフレームを作る）、結果を同じ名前でインスタンスの属性に入れる。次からはメソッドを呼ばない。`del` で消すと計算し直す。トレースの形・値の JSON の形は 0.1.10 と同じ（クラスの属性の `cached_property` は repr の写しで入る）。[ADR-026](adr/ADR-026-cached-property.md) |
| 0.1.10 | 2026-12-13 | `int`（`bool` も）のメソッド `bit_length()`・`bit_count()`・`as_integer_ratio()`・`is_integer()`・`conjugate()` と属性 `real`・`imag`・`numerator`・`denominator`、`float` の `is_integer()`・`as_integer_ratio()`（ちょうどの分数）・`conjugate()` と属性 `real`・`imag` を使えるようにした（前は `AttributeError`）。引数を渡すと CPython と同じ `TypeError`、`nan`・無限大の `as_integer_ratio()` は `ValueError`・`OverflowError`。`IntEnum` のメンバーでも使える。トレースの形・値の JSON の形は 0.1.9 と同じ。[ADR-025](adr/ADR-025-int-float-methods.md) |
| 0.1.9 | 2026-12-13 | `enum.IntEnum`・`enum.StrEnum` を使えるようにした（前は `NotImplemented`）。メンバーは演算・比較・`hash`・辞書のキー・添字・`int()`・`len()`・`str` のメソッド・書式で値（`int`・`str`）と同じに振る舞い、`str()`・`print`・f 文字列は値、`repr` は `<Priority.HIGH: 3>`。`StrEnum` の `auto()` は名前の小文字。値が合わなければ `ValueError`・`TypeError`。`Flag`・`IntFlag` はまだ扱えない（Known Limitations）。トレースの形・値の JSON の形は 0.1.8 と同じ（メンバーは `Enum` のメンバーと同じ形）。[ADR-024](adr/ADR-024-intenum-strenum.md) |
| 0.1.8 | 2026-12-13 | 名前付きタプル：`collections.namedtuple`（`defaults=` も）・`typing.NamedTuple`（クラスの書き方、`NamedTuple("P", [...])`）を使えるようにした（前は `ImportError`・`NotImplemented`）。添字・比較・`hash`・辞書のキーは tuple と同じで、フィールドの名前・`_asdict()`・`_replace()`・`_make()`・`match` のクラスのパターンも使える。値の JSON に足す形：名前付きタプルは `type: "tuple"` のまま `class`・`fields` を足す。`typeName()` はクラスの名前。ほかの値の形は 0.1.7 と同じ。[ADR-023](adr/ADR-023-namedtuple.md) |
| 0.1.7 | 2026-12-13 | `itertools`（`count`・`chain`・`groupby`・`islice`・`product`・`permutations`・`combinations` など 19 個）・`functools`（`reduce`・`partial`・`lru_cache`・`cache`・`wraps`・`total_ordering`・`cmp_to_key`）・`typing`（型を値として扱う。repr は CPython 3.12 と同じ）・`from __future__ import annotations` を import できるようにした。組み込みの `list[int]`・`int \| None` も使える。`lru_cache` でキャッシュに当たった呼び出しは、中の関数を呼ばずトレースにフレームを作らない。クラスの `__mro__`。`typing.NamedTuple` はまだ扱えない（Known Limitations）。トレースの形は 0.1.6 と同じ（新しい値は、asyncio のタスクと同じく repr の写しで入る）。[ADR-022](adr/ADR-022-itertools-functools-typing.md) |
| 0.1.6 | 2026-12-13 | 自作のクラスの `__iter__`・`__next__`（イテレーターのプロトコル）を、`for`・内包表記・`list()`・`sum()`・`zip()`・`in`・`iter()`・`next()` などで使えるようにした（前は `TypeError: ... is not iterable`）。`__iter__`・`__next__` は利用者の関数としてトレースにフレームを作る。`__iter__` はイテレーターを返さなければ `TypeError`（`iter() returned non-iterator of type ...`）。`__getitem__` だけのクラスも、添字 0 から `IndexError` まで反復できる。トレースの形は 0.1.5 と同じ。[ADR-006](adr/ADR-006-classes-and-exceptions.md) の追記 |
| 0.1.5 | 2026-12-13 | `heapq`（`heappush`・`heappop`・`heapify`・`heapreplace`・`heappushpop`・`nlargest`・`nsmallest`・`merge`）を import できるようにした（ヒープはただのリスト。途中の並びと `__lt__` の呼ばれる順は CPython と同じ）。`sorted`・`list.sort` の `reverse=True` で、同じ値の要素が元の順のままになった（前は逆。CPython と同じく、並べる前にも逆にするので、自作の `__lt__` の呼ばれ方と止まる所も変わる）。import できないモジュールの案内の一覧に `heapq`。トレースの形は 0.1.4 と同じ。[ADR-013](adr/ADR-013-more-modules.md) の追記 |
| 0.1.4 | 2026-12-13 | `enum`（`Enum`・`auto`・`unique`）・`dataclasses`（`dataclass`・`field`・`asdict` など）・`abc`（`ABC`・`abstractmethod`）を import できるようにした。`...`（`Ellipsis`）を読めるようにした（前は構文エラー）。`class A(metaclass=ABCMeta)` を扱う（ほかの metaclass は NotImplemented）。既定値のある引数の数の誤りの英語を CPython と同じ `takes from 2 to 4 positional arguments` にした。dataclass の作った `__init__` はフレームを作らない。トレースの形は 0.1.3 と同じ。[ADR-021](adr/ADR-021-enum-dataclasses-abc.md) |
| 0.1.3 | 2026-12-12 | 値を書かない文の `yield`（`yield` だけの行）を扱えるようにした（前は構文エラー。[ADR-018](adr/ADR-018-generators-as-flows.md) の追記）。`SystemExit` の `code` を読めるようにした（前は AttributeError。[ADR-011](adr/ADR-011-common-beginner-features.md) の追記）。トレースの形は 0.1.2 と同じ |
| 0.1.2 | 2026-12-11 | `async def`・`await`・`async for`・`async with` と `asyncio`（`run`・`sleep`・`create_task`・`gather`・`wait_for`・`as_completed`・`Queue`・`Lock`・`Event`・`TaskGroup` など）を扱えるようにした。タスクは実行の流れ（`flow`）になる。組み込みの例外に `TimeoutError`・`StopAsyncIteration`・`ExceptionGroup` などを足した。[ADR-020](adr/ADR-020-async-await-asyncio.md) |
| 0.1.1 | 2026-12-11 | エラーの文面を CPython に合わせた（0 で割ったときの英語の文面を演算と型で書き分ける：`7 // 0` は `integer division or modulo by zero` など。日本語の文面にも演算と型を書く）。`b"..."` の文面を英語にした。`except*`・型引数（`def f[T]`）を「まだ対応していません」の構文エラーにした（以前は `except*` が正しくない文面のエラー、型引数は無視）。[ADR-010](adr/ADR-010-localized-error-messages.md) の追記 |
| 0.1.0 | 2026-12-11 | 最初の版。共通コア `multilang-core-2026.12.08` |

## 作る人へ（このリポジトリの中の手順）

- 配布物を作る：`node scripts/build-lib.mjs`（`dist/` に今のソースの `py-interpreter.js`・`py-interpreter-cli.mjs`）。サイトのビルド（`scripts/build.mjs`）も `web/lib/` に置く（手元の確認用）
- 版を出す：`src/lib/version.js` の版と、この文書の変更の記録を書き、コミットしてから `node scripts/build-lib.mjs --release`（作業ツリーがきれい・共通コアの作業ツリーが CI のタグと同じ・タグがまだない、を確かめる）。前の版との違いは `node scripts/compare-lib-release.mjs` で見る。Release の作成（タグ `py-interpreter-vX.Y.Z`）は、田中さんの確認を取ってから
- 公開：公開のワークフローが、Pages の `lib/` を Release に出した版だけに置き換える（`scripts/lib-releases.mjs`）
- Release に出していない変更があると、`npm run doctor` が知らせる
- 計画と経緯は [library-plan.md](library-plan.md)、決定は [ADR-019](adr/ADR-019-interpreter-library.md)
