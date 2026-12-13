# ADR-021: enum・dataclasses・abc — クラスを作る道具を、ふつうのクラスとインスタンスの上に作る

- ステータス: 採用（2026-12-13。田中さん「enum・dataclasses・abc から進めてください」。範囲と見せ方はこの ADR の案のまま実装した）
- 日付: 2026-12-13
- 関係：[ADR-006](ADR-006-classes-and-exceptions.md)（クラス・インスタンス）・[ADR-012](ADR-012-decorators-with-match.md)（デコレーター・property・match）・[ADR-013](ADR-013-more-modules.md)（モジュールの置き場 `lib/`）・[ADR-017](ADR-017-user-hash-keys.md)（`__hash__`・`__eq__`）。
  台帳 XR-052（Python の `enum`・`dataclasses`。ほかの言語の分は済み）、agentic-coding-notes の docs/feature-parity.md（「列挙型」「レコード・データクラス」「インターフェース・トレイト」の行）

## 背景

ほかの言語の Visualizer では、列挙型（Java・C・Go・Rust）・レコード（Java の `record`・Rust の `derive`）・インターフェース（Java・Go・Rust）が動くが、Python では `import enum`・`dataclasses`・`abc` が `ModuleNotFoundError` だった（台帳 XR-052）。3 つとも授業の後半と開発でよく使う。抽象メソッドの本体によく書く `...` も「まだ対応していません」の構文エラーだった。

CPython 3.12.3 で確かめたこと（2026-12-13）：

- 列挙型のメンバーは、そのクラスのインスタンス。`repr` は `<Color.RED: 1>`、`str` は `Color.RED`。`Color(1)`（値から）・`Color['RED']`（名前から）で引け、`for`・`len`・`in` が使える（3.12 の `in` は値でもよい：`1 in Color` は `True`）。同じ値の 2 つ目の名前は別名（`for` に出ない）。`auto()` は前の値のいちばん大きい整数＋1
- 誤り：`Color(3)` は `ValueError: 3 is not a valid Color`、`Color['X']` は `KeyError: 'X'`、`Color.RED = 3` は `AttributeError: cannot reassign member 'RED'`、メンバーのある列挙型の継承は `TypeError: <enum 'E'> cannot extend <enum 'Color'>`
- `@dataclass` は型注釈を書いた名前をフィールドにし、`__init__`・`__repr__`（`P(x=1, y=0)`）・`__eq__` を作る。`eq=True` で `frozen` でなければ unhashable。`frozen=True` の代入は `FrozenInstanceError: cannot assign to field 'a'`。既定値のないフィールドが既定値のあるものの後ろにあると `TypeError: non-default argument 'b' follows default argument`、既定値に list などを書くと `ValueError: mutable default <class 'list'> for field a is not allowed: use default_factory`。`init=False` の既定値は `__init__` では入れない（クラスの属性のまま）
- 3.12.3 の抽象クラスの文面は `Can't instantiate abstract class Shape without an implementation for abstract methods 'area', 'per'`（名前は並べ替える）

## 対象の範囲

| モジュール | 入れるもの | まだ入れないもの（「まだ対応していません」で止める） |
|---|---|---|
| `enum` | `Enum`・`auto`・`unique`、メンバーの `name`・`value`（`_name_`・`_value_` も）、値・名前からの引き当て、`for`・`len`・`in`・`__members__`、別名、メソッド・property・classmethod、メンバーの `__init__`（値のタプルを引数にする。惑星の例） | `IntEnum`・`StrEnum`・`Flag`・`IntFlag`（基底にすると知らせる）、`Enum('C', 'A B')` の関数の形、`_missing_`・`_generate_next_value_` |
| `dataclasses` | `dataclass`（`init`・`repr`・`eq`・`order`・`frozen`）、`field`（`default`・`default_factory`・`init`・`repr`・`compare`）、`__post_init__`、継承、`match` の位置のパターン（`__match_args__`）、`asdict`・`astuple`・`fields`・`replace`・`is_dataclass`・`FrozenInstanceError` | `dataclass` の `slots`・`kw_only`・`unsafe_hash` など、`field` の `kw_only`・`metadata` など、`InitVar`・`ClassVar`・`KW_ONLY` |
| `abc` | `ABC`・`ABCMeta`（`metaclass=ABCMeta` だけ）・`abstractmethod`（property・classmethod・staticmethod と重ねてもよい） | ほかの metaclass、`abstractproperty` などの古い名前、`register` |

★ `IntEnum`・`StrEnum` は開発でときどき使うが、メンバーを整数・文字列としても計算に使えるようにする必要があり、値の表現（ADR-002）に手が入るので、別の段にする。→ [ADR-024](ADR-024-intenum-strenum.md) で入れた（2026-12-13）

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-021 例1〜7）。7 件とも、入れる前のコード（`4f02104`）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_enum.py`・`semantics_dataclasses.py`・`semantics_abc.py` と、`error_enum_*.py`（4 本）・`error_dataclass_*.py`（4 本）・`error_abstract_class.py`。

`COLOR` は `from enum import Enum` と `class Color(Enum):`（`RED = 1`・`GREEN = 2`）、`P` は `@dataclass` を付けた `class P:`（`x: int`・`y: int = 0`）とする。

1. `print(Color.RED, repr(Color.GREEN), Color(2).name, Color["RED"].value, len(Color))` は `Color.RED <Color.GREEN: 2> GREEN 1 2`（以前は `ModuleNotFoundError`）
2. 変数のビューで、`c = Color.RED` は `Color{name: 'RED', value: 1}`、`p = P(1)` は `P{x: 1, y: 0}`（ふつうのインスタンスと同じ箱）
3. `print(P(1), P(1, 2) == P(1, 2), P(y=3, x=0))` は `P(x=1, y=0) True P(x=0, y=3)`
4. `P` に `__post_init__`（`self.y = self.x * 2`）を書いて `p = P(3)` とすると、「人」のステップは `__post_init__` の中で止まるが、`__init__` のフレームは出ない（作った `__init__` には利用者のソースの行がない）。出力は `P(x=3, y=6)`
5. `@abstractmethod` の `area` を実装しない `Shape(ABC)` で `Shape()` とすると「TypeError: 抽象クラス Shape はインスタンスを作れません（抽象メソッド 'area' を実装していません）」（英語は CPython 3.12 と同じ `Can't instantiate abstract class Shape without an implementation for abstract method 'area'`）
6. `def f(): ...` が書け、`x = ...` の `x` は変数のビューで `Ellipsis`（以前は構文エラー。値は `{toString: [native]}` と出るところだった）
7. `class N(Flag):` は「NotImplemented: enum.Flag はまだ対応していません」（はじめは `IntEnum` の例だった。`IntEnum`・`StrEnum` は ADR-024 で入れたので、まだ扱わない `Flag` に替えた）

## 決定

1. **ふつうのクラスとインスタンスの上に作る**：列挙型のクラスは `PyClass`、メンバーはそのインスタンス（属性 `name`・`value`）、dataclass はクラスにメソッドを足すだけ、抽象クラスはクラスに抽象メソッドの名前の並びを持たせるだけ。ビュー（変数・メモリ・オブジェクト）と言語プロファイルは変えない
   - 選ばなかった案：メンバーに CPython と同じ `_name_`・`_value_`・`__objclass__`・`_sort_order_` を持たせる（ビューの箱が読みにくくなる。`_name_`・`_value_` は読み出しだけ扱う）
2. **作ったメソッドは組み込みの関数**（`src/engine/lib/classlib.js`）：dataclass の `__init__`・`__repr__`・`__eq__`・比較は、ステップで止まらずフレームも作らない（利用者のソースに行がないため。CPython でもデバッガーは `<string>` の中に入る）。`__post_init__`・`default_factory`・列挙型のメンバーの `__init__` は利用者の関数として呼ぶ（トレースに記録される）。引数の誤りの文面は、利用者の関数と同じ `bindArgs` で作る
3. **型注釈の名前を残す**：パーサーは型注釈を読み飛ばしてきたが、クラスの本体の `x: int` と `x: int = 0` の名前だけを並びとしてクラスに持たせる（`cls.annotations`。注釈の型は評価しない）。`fields()` の `Field` は名前だけを持つ
4. **評価器の口**：クラスの定義のあとに `finishClass`（列挙型のメンバーと抽象メソッドの並び）、インスタンスを作る所に列挙型の引き当てと抽象クラスの検査、属性の代入に frozen と列挙型のメンバーの検査、`for`・`len`・`in`・`[ ]`・`repr` に列挙型のクラスを足した。`class A(metaclass=ABCMeta)` の `metaclass=` を読む
5. **`...` は値 `Ellipsis`**（1 つだけの値。`NotImplemented` と同じく、トレースに写しても同じ物のまま。ビューは `repr` で書く）。同じ不具合のあった `NotImplemented` も `NotImplemented` と出るようにした
6. **文面**：CPython と同じ形の日本語にし、英語は CPython 3.12 と同じにする（messages-en.js）。ついでに、既定値のある引数を持つ関数に位置引数を多く渡したときの英語を CPython と同じ `takes from 2 to 4 positional arguments but 5 were given` にした（日本語は「2〜4 個」。それまでは `takes 4 positional arguments`）

## CPython と違うところ（文書に書く）

- `Color.__members__` は辞書（CPython は `mappingproxy({…})`）、`fields()` の `Field` は `Field(name='x')` とだけ表示し `type` を持たない、`vars(列挙型のメンバー)` は扱わない（`vars` がない）
- dataclass の作った `__init__` は `<built-in function __init__>` と表示される
- `@unique`・`@dataclass` をクラスでない物に付けたとき、`asdict()`・`fields()` に dataclass でない物を渡したときは `TypeError`（CPython は `AttributeError` などで、文面も違う）
- 入れ子の関数の中で作った dataclass の `repr` に `f.<locals>.` が付かない（クラスの `__qualname__` を持たないため）

## 結果

- CPython との比較：上の 12 本が、出力・例外のメッセージ（英語）・変数の状態の変化の列まで CPython と同じ。比較の道具は、列挙型のメンバーを `repr` で比べる（`tests/tools/trace_states.py`・`tests/line-state.test.js`。CPython のメンバーの `__dict__` は内部の名前なので比べない）
- `tests/value-model.test.js` に、CPython と表示が違う所とまだ扱わない書き方の 3 件を足した
