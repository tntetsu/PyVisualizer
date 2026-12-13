# ADR-023: 名前付きタプル — collections.namedtuple・typing.NamedTuple

- ステータス: 採用（2026-12-13。田中さん「NamedTuple・collections.namedtuple を進めてください」。範囲と見せ方はこの ADR のまま実装した）
- 日付: 2026-12-13
- 関係：[ADR-002](ADR-002-python-value-representation.md)（値の表現）・[ADR-006](ADR-006-classes-and-exceptions.md)（クラス）・[ADR-009](ADR-009-value-notation-details.md)（値の見せ方）・[ADR-013](ADR-013-more-modules.md)（collections）・[ADR-019](ADR-019-interpreter-library.md)（値の JSON の形）・[ADR-021](ADR-021-enum-dataclasses-abc.md)（型注釈からフィールドを作る dataclass）・[ADR-022](ADR-022-itertools-functools-typing.md)（`typing.NamedTuple` を後の段にした）

## 背景

`collections.namedtuple` は `ImportError`、`class P(typing.NamedTuple):` は「まだ対応していません」で止まっていた（ADR-022 で後の段にした）。どちらも、座標・レコード・関数の複数の戻り値などで開発でよく使う。田中さんの方針（2026-12-12）どおり対象にする。

名前付きタプルは tuple の派生で、添字・分割代入・比較・ハッシュ・辞書のキーは tuple と同じに振る舞い、そのうえでフィールドの名前で値を読める。

## 対象の範囲

| 書き方 | 入れるもの | まだ入れないもの |
|---|---|---|
| `collections.namedtuple` | `namedtuple("P", "x y")`・`"x, y"`・`["x", "y"]`、`defaults=`。名前の検査（識別子・キーワード・`_` で始まる・重なり）の文面は CPython と同じ | `rename=`・`module=`（「まだ対応していません」で止める） |
| `typing.NamedTuple` | `class P(NamedTuple):` に型注釈でフィールド、`= 値` で既定値、メソッド・`property`・`__repr__`・`__str__`。`NamedTuple("P", [("x", int), ...])` | ほかの基底と一緒に書く形（`class P(NamedTuple, Generic[T])`）、キーワード引数の呼び方（`NamedTuple("P", x=int)`）（どちらも「まだ対応していません」で止める） |
| 値 | 添字・スライス・反復・分割代入・`len`・`in`・比較・`hash`・辞書のキー・`+`・`count`・`index`、`_fields`・`_field_defaults`・`_asdict()`・`_replace()`・`_make()`、`match` のクラスのパターン（`case Point(x, 0)`・`case Point(x=0)`）、`type()`・`isinstance(p, tuple)`・`__mro__`（`(Point, tuple, object)`）・`__bases__`。名前付きタプルのクラスを継承したクラス | クラスの属性としてのフィールド（`Point.x`。CPython は `_tuplegetter`） |

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-023 例1〜3）。3 件とも、入れる前のコード（`4866178` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_namedtuple.py` と、例外で終わる 4 本（`error_namedtuple_setattr.py`・`error_namedtuple_missing_arg.py`・`error_namedtuple_default_order.py`・`error_namedtuple_field_name.py`）。

1. `Point = namedtuple("Point", "x y")` の `p = Point(3, 4)` で、`print(p, p.x + p.y, p[0])` は `Point(x=3, y=4) 7 3`（以前は `ImportError`）
2. `class Employee(NamedTuple):` に `name: str`・`dept: str = "dev"` と `def title(self):` を書け、`Employee("ann")` は `Employee(name='ann', dept='dev')`（以前は「まだ対応していません」）
3. 変数のビューでは `p` は `Point(3, 4)`、メモリのビューでは箱の名前が `Point` で、中身は `x: 3`・`y: 4`（フィールドの名前）。フィールドが 1 つの `One(7)` には、tuple の `(7,)` のような `,` を付けない

## 決定

1. **値は tuple に「どのクラスか」の印を付けたもの**：tuple の表現（ADR-002 の、印の付いた凍った配列）に、クラスへの参照 `pyCls` を足す。添字・反復・比較・ハッシュ・連結などは tuple のまま動くので、評価器の tuple の道に手を入れない。クラスは `PyClass` に印 `namedTuple`（フィールドの名前と既定値）を付けたもので、mro は CPython と同じく `(Point, tuple, object)`
2. **属性**：フィールドの名前は位置で引く。次に、クラスの属性（`_fields`・`_asdict` などと、本体に書いたメソッド・`property`）、最後に tuple のメソッド（`count`・`index`）。フィールドへの代入は CPython と同じ `AttributeError: can't set attribute`、ほかの名前への代入は属性がないことの `AttributeError`（名前付きタプルには `__dict__` がない）
3. **作る時の引数の誤り**は、CPython と同じく `Point.__new__()` の名前で、ふつうの関数と同じ文面にする（`Point.__new__() missing 1 required positional argument: 'y'`）
4. **`class P(NamedTuple):` の本体**：型注釈を書いた名前の並び（dataclass と同じ。ADR-021）をフィールドにし、`= 値` を既定値にする（既定値はクラスの属性に残さない）。既定値のあるフィールドの後に既定値のないフィールドを書くと、CPython と同じ `TypeError`
5. **見せ方**：変数のビューは tuple と同じ並びの書き方にクラスの名前を付けた `Point(3, 4)`（そのまま書いても動く Python の式）。メモリのビューはインスタンスと同じく箱の名前がクラスの名前で、中身はフィールドの名前と値。トレースの写しもクラスへの参照を保つ
6. **ライブラリの値の JSON**（ADR-019）：`type` は `"tuple"` のままにして、`class`（クラスの名前）と `fields`（フィールドの名前の並び）を足す。tuple だけを見る利用者のコードはそのまま動く。`typeName()` は CPython の `type(p).__name__` と同じくクラスの名前
7. **CPython 側の変数の状態の比べ方**：比べる道具（`tests/tools/trace_states.py`）は名前付きタプルを tuple として書く（`__dict__` がないので、インスタンスの書き方にならない）。JS 側も tuple として書くので、道具は変えない

## 結果

- CPython との比較テスト（出力・英語の文面・変数の状態の変化）が、上の 5 本で一致する。作る時・名前の検査・`_replace`・`_make` の誤りの文面は、英語表示で CPython と比べる（`tests/messages-en.test.js`）
- まだ対応していない形と、CPython と比べられない引数の誤りは `tests/value-model.test.js`
- 画面：サンプルは変わらない（test:dom で確かめる）
- `hash(p)` は、同じ要素の tuple と同じ値（CPython と同じ。`p` と `(3, 4)` は辞書の同じキー）
- ついでに足したもの：クラスの `__bases__`
