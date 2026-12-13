# ADR-024: IntEnum・StrEnum — 整数・文字列として振る舞う列挙型

- ステータス: 採用（2026-12-13。田中さん「IntEnum・StrEnum を進めてください」。範囲と見せ方はこの ADR のまま実装した）
- 日付: 2026-12-13
- 関係：[ADR-021](ADR-021-enum-dataclasses-abc.md)（enum。`IntEnum`・`StrEnum` を後の段にした）・[ADR-017](ADR-017-user-hash-keys.md)（hash と辞書のキー）・[ADR-011](ADR-011-common-beginner-features.md)（書式）

## 背景

`class Priority(IntEnum):`・`class Color(StrEnum):` は「まだ対応していません」で止まっていた（ADR-021 で後の段にした）。どちらも、優先度・状態・HTTP のコードなど、値をそのまま数や文字列として比べたり、辞書のキーや添字に使ったりする所で、開発でよく使う。田中さんの方針（2026-12-12）どおり対象にする。

`IntEnum` のメンバーは `int` の派生、`StrEnum` のメンバーは `str` の派生で、演算・比較・hash・添字・メソッドは値と同じに振る舞う。違うのは `repr`（`<Priority.HIGH: 3>`）と `type()`・`name`・`value` だけ。

## 対象の範囲

| | 入れるもの | まだ入れないもの |
|---|---|---|
| `IntEnum` | 算術・ビット・単項の演算（結果はふつうの `int`）、`==`・`<` などの比較（`int` とも）、`hash`・辞書や集合のキー（`3` と同じキー）、添字（`xs[Priority.HIGH]`）、`int()`・`float()`・`abs()`・`round()`・`divmod()`・`range()`・`hex()` など、`sum()`・`max()`・`sorted()`、`%d`・`format(h, "03d")`、`isinstance(h, int)`。値は `int()` と同じに整数にする（`"12"` は 12、`1.5` は 1、`"x"` は `ValueError`） | `int` のメソッド・属性（`bit_length()`・`real` など。ふつうの `int` でもまだない。→ [ADR-025](ADR-025-int-float-methods.md) で入れた）、`class P(int, Enum)` の書き方（→ [ADR-029](ADR-029-enum-mixin-bases.md) で入れた） |
| `StrEnum` | `==`・`<`（`str` とも）、`+`・`*`、`hash`・辞書のキー、添字・`len`・`in`・反復、`str` のメソッド（`upper()`・`split()` など）、`"-".join(...)`、`format(r, ">5")`、`isinstance(r, str)`。`auto()` は名前を小文字にした文字列。値が文字列でなければ `TypeError` | `class C(str, Enum)` の書き方（→ [ADR-029](ADR-029-enum-mixin-bases.md) で入れた） |
| 共通 | `str()`・`print`・f 文字列は値（`3`・`red`）、`repr` は `<Priority.HIGH: 3>`。`Priority(3)`・`Color("red")` で値から引く。メンバーにメソッドを書ける | `Flag`・`IntFlag`（「まだ対応していません」のまま） |

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-024 例1〜3）。3 件とも、入れる前のコード（`d70a227` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_intenum_strenum.py` と、例外で終わる 2 本（`error_intenum_bad_value.py`・`error_strenum_not_str.py`）。

1. `class Priority(IntEnum):` に `LOW = 1`・`HIGH = 3` を書き、`h = Priority.HIGH` で `print(h, repr(h), h + 1, h > Priority.LOW, ["a", "b", "c", "d"][h], sorted([2, h, Priority.LOW]))` は `3 <Priority.HIGH: 3> 4 True d [<Priority.LOW: 1>, 2, <Priority.HIGH: 3>]`（以前は「まだ対応していません」）
2. `class Color(StrEnum):` に `RED = auto()`・`GREEN = auto()` を書き、`print(Color.RED, Color.RED == "red", Color.GREEN.upper(), "/".join(Color))` は `red True GREEN red/green`
3. `class Size(IntEnum):` に `SMALL = "s"` と書くと `ValueError: invalid literal for int() with base 10: 's'`（CPython と同じ）

## 決定

1. **メンバーは今までどおり列挙型のインスタンス**（ADR-021。属性 `name`・`value`）。クラスに印 `enumMixin`（`'int'` か `'str'`）を付け、演算・比較・hash・添字・`in`・反復・書式・`truthy` の入口（`values.js` の `mixinValue`）と、数を受け取る組み込み関数（`int`・`len`・`range` など）で、メンバーを値に読み替える。値の表現（ADR-002）に新しい形を足さないので、メモリのビュー・トレースの写し・ライブラリの値の JSON は `Enum` のメンバーと同じ
2. **演算の結果はふつうの値**：`Priority.HIGH + 1` は `4`（`int`）、`Color.RED + "!"` は `'red!'`（`str`）。`sorted`・`max` は CPython と同じくメンバーをそのまま返す
3. **辞書のキー**：メンバーは値と同じキー（`{3: "x"}[Priority.HIGH]` は `"x"`）。辞書の表示はキーに入れた物（`{<Priority.HIGH: 3>: 1}`）
4. **str と repr**：`str()`・`print`・f 文字列・`format()` は値（CPython 3.12 の `ReprEnum` と同じ）。`repr`・`%r`・リストの中の表示は `<Priority.HIGH: 3>`
5. **属性**：クラスにない名前は値の属性を引く（`Color.RED.upper()`）。どちらにもなければ、CPython と同じく `'Priority' object has no attribute 'x'`

## 結果

- CPython との比較テスト（出力・英語の文面・変数の状態の変化）が、上の 3 本で一致する
- CPython と違う所：演算できない組み合わせのエラーの文面は、値の型の名前になる（`Priority.HIGH + "a"` は CPython では `'Priority' and 'str'`、PyVisualizer では `'int' and 'str'`）。`Priority.__mro__` に `int`・`ReprEnum` が入らない（`(Priority, IntEnum, Enum, object)`）
- 画面：サンプルは変わらない（test:dom で確かめる）
- ADR-021 例7 は、まだ扱わない列挙型の例を `IntEnum` から `Flag` に替えた
