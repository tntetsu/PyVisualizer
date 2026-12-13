# ADR-025: int・float のメソッドと属性

- ステータス: 採用（2026-12-13。田中さん「int のメソッドを進めてください」。範囲と見せ方はこの ADR のまま実装した）
- 日付: 2026-12-13
- 関係：[ADR-002](ADR-002-python-value-representation.md)（int の number と BigInt、PyFloat）・[ADR-024](ADR-024-intenum-strenum.md)（IntEnum のメンバーは値の属性を引く）

## 背景

`n.bit_length()`・`x.is_integer()` などは `AttributeError: 'int' object has no attribute 'bit_length'` で止まっていた（ADR-024 で「まだ」とした）。ビットの数え上げ（`bit_count()` で立っているビットの数）、浮動小数点数が整数かの確かめ（`x.is_integer()`）、分数への変換（`as_integer_ratio()`）は、開発でときどき使う。田中さんの方針（2026-12-12）どおり対象にする。

## 対象の範囲

| | 入れるもの | まだ入れないもの |
|---|---|---|
| `int`（`bool` も） | `bit_length()`・`bit_count()`・`as_integer_ratio()`・`is_integer()`・`conjugate()`、属性 `real`・`imag`・`numerator`・`denominator` | `to_bytes()`・`int.from_bytes()`（`bytes` の型がまだない）、`int.bit_length(5)` のようにクラスから引く書き方 |
| `float` | `is_integer()`・`as_integer_ratio()`・`conjugate()`、属性 `real`・`imag` | `hex()`・`float.fromhex()` |

`bool` は CPython と同じく `int` として振る舞い、結果は `int`（`True.real` は `1`）。大きな整数（BigInt）でも正しく数える。`IntEnum` のメンバーは値の属性を引くので（ADR-024）、そのまま使える。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-025 例1〜3）。3 件とも、入れる前のコード（`cdc2147` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_int_float_methods.py` と、例外で終わる 5 本（`error_int_method_args.py`・`error_int_method_kwargs.py`・`error_float_ratio_inf.py`・`error_float_ratio_nan.py`・`error_float_no_numerator.py`）。

1. `n = 13` で `print(n.bit_length(), n.bit_count(), (2 ** 100).bit_length(), n.real, n.numerator, n.denominator)` は `4 3 101 13 13 1`（以前は `AttributeError`）
2. `print((2.0).is_integer(), (2.5).is_integer(), (0.75).as_integer_ratio(), (0.1).as_integer_ratio())` は `True False (3, 4) (3602879701896397, 36028797018963968)`（`0.1` は、浮動小数点数が実際に持っているちょうどの値の分数）
3. `n.bit_length(2)` は `TypeError: int.bit_length() takes no arguments (1 given)`（CPython と同じ）

## 決定

1. **組み込みの型のメソッドの表に足す**：`list`・`str` と同じく、`getAttr` の表（`builtins.js` の `INT_METHODS`・`FLOAT_METHODS`）から、値を束縛したメソッドを返す。属性（`real` など）は、呼び出さずに値を返す表（`INT_PROPS`・`FLOAT_PROPS`）に置く
2. **引数を取らないメソッドは、引数があれば CPython と同じ `TypeError`**：位置の引数は `int.bit_length() takes no arguments (1 given)`、キーワード引数は `takes no keyword arguments`（`bool` でも型の名前は `int`）
3. **`float.as_integer_ratio()` はちょうどの分数**：2 倍していって整数になるまでの回数で、分母を 2 の累乗にする（CPython と同じ値。`nan` は `ValueError`、無限大は `OverflowError`）
4. 値の表現（ADR-002）は変えない。メソッドの呼び出しは、`list.append` などと同じく組み込みの関数の呼び出しとしてトレースに入る

## 結果

- CPython との比較テスト（出力・英語の文面・変数の状態の変化）が、上の 6 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない（新しい値の形はない）
