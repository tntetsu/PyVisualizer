# ADR-052: 自作のクラスの特殊メソッドと、str・dict・math の関数を増やす

- ステータス: 採用（2026-12-29。田中さんの依頼「特殊メソッドと str.translate などの対応を進めてください」）
- 日付: 2026-12-29
- 関係：[ADR-006](ADR-006-classes-and-exceptions.md)（クラス）、[ADR-012](ADR-012-decorators-with-match.md)（property・classmethod）、[ADR-050](ADR-050-call-dunder.md)（`__call__`）、[ADR-051](ADR-051-unsupported-names.md)（まだ対応していないものを知らせる）

## 背景

ADR-051 で、まだ呼ばない特殊メソッドや、まだない関数を「まだ対応していません」と知らせるようにした。その中には、開発でよく（ときどき）使うものが多い。調べる途中で、基底を書かないクラスの `super().__init__()` と、`map(str.upper, xs)` の形も止まることが分かった。

## 決定

### 特殊メソッド

| 使う所 | 呼ぶもの | 決まり（どれも CPython と同じ） |
|---|---|---|
| `a += b` など | `__iadd__`・`__isub__`・`__ior__` など | 返した値を代入する。ないか `NotImplemented` なら `a + b` |
| `&`・`\|`・`^`・`<<`・`>>` | `__and__` などと `__rand__` など | 同じクラスどうしなら `__r…__` は呼ばない。右が左の派生クラスで `__r…__` を書き直していれば、右が先（`+` などほかの演算も） |
| `~a` | `__invert__` | |
| `int()`・`float()`・添字・`range()`・`bin()`・`math` の関数 | `__int__`・`__float__`・`__index__`・`__trunc__` | 違う型を返せば `TypeError` |
| `round()`・`math.floor()`・`ceil()`・`trunc()`・`divmod()`・`reversed()` | `__round__`・`__floor__` など | |
| `copy.copy()`・`deepcopy()` | `__copy__`・`__deepcopy__(memo)` | 同じ物は 1 回だけコピーする |
| `obj.x`（属性がないとき） | `__getattr__` | property の中で起きた `AttributeError` のあとも呼ぶ |
| `obj.x = v`・`del obj.x` | `__setattr__`・`__delattr__` | 中では `super().__setattr__(…)`・`object.__setattr__(…)` を使う |
| `A(…)` | `__new__` | `A` のインスタンスを返したときだけ `__init__` を呼ぶ |
| `class B(A, tag="b")` | `__init_subclass__`・`__set_name__` | |
| クラスの属性に置いた物 | `__get__`・`__set__`・`__delete__`（ディスクリプター） | `__set__` か `__delete__` があれば、インスタンスの属性より先 |
| `A[int]` | `__class_getitem__` | |

- **見せ方**：ほかの特殊メソッド（`__add__`・`__str__` など）と同じ。メソッドの呼び出しとしてスタックに積み、ステップ実行は本体に入る
- `super().__init__()` は、基底を書かないクラスでも呼べる（`object.__init__`）

**対応しないもの**（クラスを定義した所で「まだ対応していません」）：
- `__del__`：いつ呼ばれるかが Python の処理系のメモリの管理で決まり、同じ順に見せられない
- `__getattribute__`：使うことがまれ
- 列挙型の `__new__`：メンバーの作り方が変わる。列挙型の対応（ADR-021）と一緒に考える

### 関数

- **型から取り出したメソッド**：`str.upper`・`list.append` など。最初の引数が self
- `str`：`translate`・`maketrans`・`casefold`・`expandtabs`・`format_map`・`istitle`・`isascii`・`isidentifier`・`isprintable`。`translate`・`format_map` に渡せるのは普通の辞書だけ（`defaultdict` などは「まだ対応していません」）
- `dict`：`fromkeys`・`popitem`
- `math`：`prod`・`lcm`・`dist`・`fmod`・`copysign`・`modf`・`sinh`・`tanh`・`asinh`・`acosh`・`atanh`・`log1p`・`expm1`。`cosh`・`cbrt`・`exp2` は、JS で計算した結果が CPython と最後の桁で違うことがあるので入れない

### 一緒に直した誤り

- `int(None)`・`float([1])` の種類を `ValueError` から `TypeError` に
- `reversed()` に集合やイテレーターを渡すと `TypeError`（前は動いていた）
- `round("a")` で、エンジンの中のエラーが出ていた
- `a += b` のエラーの文に `+=` と書く（前は `+`）
- `AttributeError` を `raise` する property に `hasattr`・`getattr(…, 既定値)` を使うと、例外で止まっていた

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-052 例1〜7。直す前のコード 7aa0a7f で失敗することを確かめた）。

1. `__iadd__` で自分を書き換えて `self` を返すクラスでは、`b = a` のあと `a += 5` とすると `b` からも変化が見える。ステップ実行は `__iadd__` の本体に入る
2. `__getattr__` のあるクラスで、`A().x` は属性があればその値、`A().y` はなければ `__getattr__` の返した値
3. `__new__` でいつも同じ物を返すクラスは、`One() is One()` が `True`
4. `__int__`・`__index__` のある物は、`int(n)`・`xs[n]`・`range(n)` に使える。`__int__` が文字列を返せば「__int__ は整数を返さなければなりません」
5. `class A:` の `__init__` の中で `super().__init__()` を呼べる
6. `list(map(str.upper, ["a", "b"]))` は `['A', 'B']`。`"abc".translate(str.maketrans("ab", "xy", "c"))` は `xy`
7. `int(None)` は `TypeError`

## 結果

- CPython との比較：`tests/cases/` の `semantics_special_operators.py`・`semantics_special_attributes.py`・`semantics_str_dict_math_more.py`・`output_special_methods.py`、例外の文面は `tests/messages/`
- `raise` した例外の `__str__` は、CPython より 1 回多く呼ばれる（前から同じ。捕まえなかったときの文面を、投げた所で作っているため）
