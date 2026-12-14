# ADR-036: dir() の組み込みの値・例外・dataclass・抽象基底クラス・列挙型

- ステータス: 採用（2026-12-14。田中さん「次の候補 2 つを進めてください」）
- 日付: 2026-12-14
- 関係：[ADR-035](ADR-035-dir-object.md)（`dir(obj)`。自作のクラス・インスタンス・モジュール。この ADR で、ADR-035 の例3・例4 を変えた）

## 背景

ADR-035 では、`dir()` に組み込みの値（`dir([1])`・`dir("abc")`・`dir(int)`）と、dataclass・例外・列挙型・抽象基底クラスを渡すと「まだ対応していません」で止まっていた。`dir([])`・`dir(str)` でメソッドを調べる、例外や dataclass のインスタンスの属性を見る、のはどれも開発でときどき使う。田中さんの方針（2026-12-12）どおり対象にする。

CPython 3.12（比べる相手）の振る舞い：

- 組み込みの値は、型の属性の名前（`dir(1) == dir(int)`）。`list` は 48 個、`str` は 81 個など、型ごとに決まっている（版で変わる）
- 例外は、`object` の名前に `args`・`with_traceback`・`add_note`・`__traceback__`・`__cause__` などを足したもの。`OSError` の `errno`・`StopIteration` の `value`・`ExceptionGroup` の `exceptions` など、クラスごとに加わる名前がある。自作の例外は、それに自作のクラスの名前（`__module__`・`__weakref__`・属性）を足したもの
- dataclass は、自作のクラスの名前に `__dataclass_fields__`・`__dataclass_params__`・`__match_args__` を足したもの（`__init__`・`__repr__`・`__eq__` は `object` にもあるので並びは変わらない）
- 抽象基底クラスは `__abstractmethods__`・`_abc_impl`、`abc.ABC` を基底にすると `__slots__` も加わる
- 列挙型は、`EnumType.__dir__`・`Enum.__dir__` が決めた名前だけ。クラスは `__class__`・`__members__` など 11 個とメンバーの名前（別名・メソッドは入らない）、メンバーは `__class__`・`__eq__` など 5 個と `name`・`value`、`_` で始まらないメソッド・属性

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| `int`・`float`・`bool`・`str`・`list`・`tuple`・`dict`・`set`・`None`・`range` の値と型、組み込みの例外（エンジンにある 29 個）とそれを基底にした自作の例外、dataclass、抽象基底クラス（`ABC` を基底にする形と `metaclass=ABCMeta`）、列挙型（`Enum`）のクラスとメンバー。どれも CPython 3.12 と同じ名前の並び | 組み込みの関数・自作の関数・ジェネレーター・`Counter` などのモジュールの値、`int`・`str` を混ぜた列挙型（`IntEnum`・`StrEnum`・`class C(str, Enum)`）、名前付きタプル・`Generic` などほかの組み込みのクラスを基底にしたクラス、`__slots__` のあるクラス（どれも「まだ対応していません」） |

CPython と違うところ：

- `dir()` に出る名前でも、エンジンで引けないものがある（`getattr([], "__sizeof__")`・`e.__traceback__` など。今までどおり `AttributeError`）
- 名前の表は CPython 3.12 のもの。ほかの版の CPython とは、型によって数個違う

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-036 例1〜5）。5 件とも、入れる前のコード（`f4a9ebe` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_dir_builtins.py`（10 種の値と型・例外 11 種・自作の例外・dataclass 2 つ・抽象基底クラス 3 つ・別名とメソッドと property のある列挙型）。

1. `s = "abc"` のとき、`print([n for n in dir(s) if not n.startswith("_")][:5])` は `['capitalize', 'casefold', 'center', 'count', 'encode']`（以前は `NotImplemented`）
2. `class AppError(ValueError): pass` のインスタンス `e` に `e.code = 3` としたとき、`print([n for n in dir(e) if not n.startswith("_")])` は `['add_note', 'args', 'code', 'with_traceback']`
3. `@dataclass` のクラス `P`（フィールド `x`）で、`print([n for n in dir(P(1)) if n.startswith("__d") or not n.startswith("_")])` は `['__dataclass_fields__', '__dataclass_params__', '__delattr__', '__dict__', '__dir__', '__doc__', 'x']`
4. メンバー `RED`・`GREEN` とメソッド `describe` を持つ `Color(Enum)` で、`dir(Color)` の `_` で始まらない名前は `['GREEN', 'RED']`、`dir(Color.RED)` の `_` で始まらない名前は `['describe', 'name', 'value']`
5. `class P(IntEnum)` のメンバーを `dir()` に渡すと「NotImplemented: dir() of class 'P' or its instances is not supported yet (enums mixed with int or str, named tuples, classes with __slots__, etc.)」

## 決定

1. **組み込みの名前は表に持つ**（`src/engine/dir-names.js`）。`dir(object())`、10 種の型の `dir()`、エンジンにある組み込みの例外の `dir()`（`object` にない名前だけ）を、python3（CPython 3.12）で出してそのまま写した。正しさは上のテストケースを CPython と比べて確かめる（表を写し間違えたら、そのテストが落ちる）
2. **クラスの名前は MRO のクラスごとに足す**（`builtins.js` の `classDirNames`）。自作のクラスは属性と `__dict__`・`__module__`・`__weakref__`（型注釈があれば `__annotations__`、抽象基底クラスなら `__abstractmethods__`・`_abc_impl`、dataclass なら `__dataclass_fields__` など）、組み込みの例外は表の名前、`abc.ABC` は `__slots__` など。ほかの組み込みのクラスに当たったら「まだ対応していません」
3. **列挙型は CPython 3.12 の `__dir__` の規則を写す**（`enumClassDir`・`enumMemberDir`）。`int`・`str` を混ぜた列挙型は、CPython が混ぜた型の名前を全部足すので、まだ扱わない

## 結果

- CPython との比較テスト（出力・英語の文面・変数の状態の変化）が、上の 1 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない
