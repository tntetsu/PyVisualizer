# ADR-035: dir(obj)

- ステータス: 採用（2026-12-14。田中さん「進めてください」。ADR-031〜033 の作業中に気づいた候補）
- 日付: 2026-12-14
- 関係：[ADR-032](ADR-032-locals-globals-dir.md)（引数のない `dir()`。`dir(obj)` を後の段にした。ADR-032 の例4 をこの ADR で変えた）・[ADR-027](ADR-027-vars-instance-dict.md)（`vars(obj)`）

## 背景

`dir(obj)` は「NotImplemented: dir() with an argument is not supported yet」で止まっていた（ADR-032）。オブジェクトの持つ属性とメソッドを調べる `[n for n in dir(obj) if not n.startswith("_")]` は、開発でときどき使う。田中さんの方針（2026-12-12）どおり対象にする。

CPython 3.12（比べる相手）の振る舞い：

- `dir(object())` は特殊な名前 24 個（`__class__`〜`__subclasshook__`。版で変わる）
- 自作のクラス `dir(A)` は、それに `__dict__`・`__module__`・`__weakref__` と、MRO のクラスの属性（メソッド・クラス変数）を足して並べ替えたもの。クラスの本体に型注釈の付いた代入があれば `__annotations__` も入る
- インスタンス `dir(a)` は `dir(A)` にインスタンスの属性を足したもの
- クラスに `__dir__` があれば、`dir(a)` はその結果を並べ替えたもの
- モジュールは、関数などの名前と `__doc__`・`__loader__`・`__name__`・`__package__`・`__spec__`
- dataclass・例外・列挙型・抽象基底クラス・`__slots__` のあるクラスは、それぞれ固有の名前（`__dataclass_fields__`・`args`・`_member_map_`・`_abc_impl`・`__slots__` など）が加わる

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| 自作のクラス（`object` のほかに組み込みのクラスを基底に持たないもの）とそのインスタンス（上の CPython 3.12 と同じ名前の並び）、クラスに `__dir__` のあるインスタンス（どのクラスでも）、モジュール（エンジンにある名前だけ）。引数が 2 つ以上なら CPython と同じ `TypeError: dir expected at most 1 argument, got 2` | 組み込みの値（`dir([1])`・`dir("abc")`・`dir(int)` など）、dataclass・例外・列挙型・抽象基底クラス・`__slots__` のあるクラスとそのインスタンス（どれも「まだ対応していません」） |

CPython と違うところ：

- モジュールの `dir()` には、エンジンにある名前だけが入る（`math` のまだない関数や、`__doc__`・`__loader__` などのモジュールの名前は入らない）
- `dir()` に出る特殊な名前でも、エンジンで引けないものがある（`getattr(a, "__sizeof__")` など。今までどおり `AttributeError`）

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-035 例1〜4）。4 件とも、入れる前のコード（`2f90f6b` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_dir_object.py`（継承・property・staticmethod・型注釈・属性の追加と削除・`__dir__`・モジュール）と `error_dir_too_many_args.py`。

1. `__init__` で `self.x`・`self.y` を作り、メソッド `move` を持つクラス `Point` のインスタンス `p` で、`print([n for n in dir(p) if not n.startswith("_")], dir(p)[:2])` は `['move', 'x', 'y'] ['__class__', '__delattr__']`（以前は `NotImplemented`）
2. `__dir__` が `["size", "open"]` を返すクラスのインスタンスで、`print(dir(Box()))` は `['open', 'size']`
3. `print(dir("abc"))` は「NotImplemented: dir() of a built-in value ('str') is not supported yet」
4. `@dataclass` のクラス `P` のインスタンスで `print(dir(P(1)))` は「NotImplemented: dir() of class 'P' or its instances is not supported yet (dataclasses, exceptions, enums, ABCs, classes with __slots__, etc.)」

> 2026-12-14 追記：[ADR-036](ADR-036-dir-builtins.md) で、組み込みの値・例外・dataclass・抽象基底クラス・列挙型も扱うようにした。例3・例4 のテストは、まだ扱わない組み込みの関数・`__slots__` のあるクラスに変えた（文面も変わった）。

## 決定

1. **名前は値から組み立てる**（`builtins.js` の `dirOf`・`classDirNames`）。CPython 3.12 の `dir(object())` の 24 個を表に持ち、`__dict__`・`__module__`・`__weakref__`、MRO のクラス（`object` を除く）の属性、型注釈があれば `__annotations__`、インスタンスならその属性を足して並べ替える
2. **扱うクラスを絞る**（`plainUserClass`）。MRO が `object` と自作のクラスだけで、dataclass・抽象基底クラス・列挙型・`__slots__` の印がないもの。ほかは「まだ対応していません」（固有の名前を正しく並べられないため、違う一覧を出すより止める）
3. **`__dir__` を先に見る**。インスタンスのクラスの MRO に `__dir__` があれば、それを呼んで `sorted()` と同じく並べ替える

## 結果

- CPython との比較テスト（出力・英語の文面、`semantics_` は変数の状態の変化まで）が、上の 2 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない
