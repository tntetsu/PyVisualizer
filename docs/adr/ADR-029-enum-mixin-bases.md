# ADR-029: class C(str, Enum)・class N(int, Enum)

- ステータス: 採用（2026-12-14。田中さん「次の候補に挙がっているものを順に進めてください」。候補は「`class C(int, Enum)` を『まだ対応していません』にそろえる」だったが、開発でよく使う書き方なので、動くようにした。範囲と見せ方はこの ADR のまま実装した）
- 日付: 2026-12-14
- 関係：[ADR-021](ADR-021-enum-dataclasses-abc.md)（enum）・[ADR-024](ADR-024-intenum-strenum.md)（IntEnum・StrEnum。`class P(int, Enum)` を「まだ」にした）

## 背景

`class Color(str, Enum):` は `TypeError: bases must be classes, not builtin_function_or_method` で止まっていた（組み込みの型 `int`・`str` が、エンジンではクラスでないため）。文面が分かりにくいうえ、`class Color(str, Enum)` は StrEnum（3.11〜）ができる前からの書き方で、JSON にそのまま書ける列挙型として、Web の API などの開発でよく使う。田中さんの方針（2026-12-12）どおり対象にする。

CPython 3.12 では、`class C(str, Enum)` のメンバーは StrEnum とほぼ同じく値として振る舞う。違いは `str()`・`print`・f 文字列・`format()`・`%s` が `C.RED`（Enum と同じ）になること（StrEnum は値 `red`）と、`auto()` が名前の小文字ではなく数を文字列にしたもの（`'1'`）になること。

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| `class C(str, Enum)`・`class N(int, Enum)`。値としての振る舞い（比較・演算・hash・辞書のキー・添字・メソッド・`isinstance(x, str)`）は StrEnum・IntEnum と同じ（ADR-024）。`str()`・`print`・f 文字列・`format(x, ">8")`・`%s` は `C.RED`、`repr` は `<C.RED: 'red'>`。`N.__mro__` は `(N, int, Enum, object)`。`(int, Enum)` の値は `int()` と同じに整数にする（`"3"` は 3、`"big"` は `ValueError`） | `class C(float, Enum)` などほかの組み込みの型と一緒に書く形、列挙型のない `class MyInt(int)`・`class MyStr(str)`（組み込みの型の継承。「まだ対応していません」） |

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-029 例1〜3）。3 件とも、入れる前のコード（`df07e82` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_enum_mixin.py` と、例外で終わる `error_enum_int_mixin_bad.py`。

1. `class Color(str, Enum):` に `RED = "red"` を書き、`print(Color.RED, Color.RED == "red", Color.RED.upper(), repr(Color.RED))` は `Color.RED True RED <Color.RED: 'red'>`（以前は `TypeError: bases must be classes`）
2. `class Level(int, Enum):` に `LOW = 1`・`HIGH = 3` を書き、`print(Level.HIGH + 1, Level.HIGH > Level.LOW, Level.__mro__)` は `4 True (<enum 'Level'>, <class 'int'>, <enum 'Enum'>, <class 'object'>)`
3. `class MyInt(int):` は「NotImplemented: a class with the built-in type int as a base is not supported yet」（以前は `TypeError: bases must be classes, not builtin_function_or_method`）

## 決定

1. **基底に書いた組み込みの型 `int`・`str` は、ほかの基底に列挙型があれば、隠れたクラス（名前は `int`・`str`）に置き換える**（`classlib.js` の `builtinTypeBase`）。隠れたクラスには IntEnum・StrEnum と同じ印 `enumMixinBase` を付けるので、値としての振る舞いは ADR-024 の仕組み（`mixinValue`）がそのまま受け持つ
2. **文字列にするときに値を出すのは IntEnum・StrEnum だけ**：印 `enumStrValue`（IntEnum・StrEnum に付け、継承したクラスに写す）で分ける。`%s` と書式付きの `format()` は、この印があるときだけ値に読み替え（`mixinStrValue`）、ないときは `str()`（`C.RED`）を使う。`StrEnum` の `auto()`（名前の小文字）と「値が文字列でなければ TypeError」も StrEnum だけにする（`class C(str, Enum)` の値は CPython と同じく `str(値)`）
3. 列挙型のない組み込みの型の継承は、`TypeError` ではなく「まだ対応していません」（`NotImplemented`）

## 結果

- CPython との比較テスト（出力・英語の文面・変数の状態の変化）が、上の 2 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない（メンバーは Enum のメンバーと同じ形）
