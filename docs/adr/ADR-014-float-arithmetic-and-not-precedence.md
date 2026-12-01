# ADR-014: 小数の計算（//・%・**・-0.0）と not の優先順位を CPython に合わせる

- ステータス: 採用
- 日付: 2026-11-30

## 背景

ハーネスの計画（[harness-plan.md](../harness-plan.md) 3.0 節）で、演算子の優先順位を CPython と乱数の式で比べるテスト（`tests/precedence.test.js`。JavaVisualizer・CppVisualizer の同名のテストの Python 版）を足した。1150 個の式・文を CPython と比べたところ、それまでのテストが見つけていなかった食い違いが 4 種類見つかった：

- `not a and b` を `not (a and b)` と読んでいた。`@lezer/python` の文法が `not` を `and`・`or` より弱く読む（Lezer の式の木が Python の優先順位と合わない例。CppVisualizer の ADR-001 と同じ種類）
- 小数の `//`・`%` を `Math.floor(x / y)` で計算していたので、`x / y` の丸めで商が 1 ずれた（`5 // 0.04`）
- `-0.0` を `0.0` と表示していた（JS の `String(-0)` は `'0'`）
- 小数の累乗を JS の `**` で計算していたので、最後の桁がずれることがあった（1〜200 の整数の負の整数乗で約 9%）。有限の数どうしの累乗があふれたときに、CPython の `OverflowError` ではなく `inf` にしていた

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-014 例1〜4）。4 件とも、直す前のコードで失敗することを確かめた。

1. `a = 0`・`b = 5` のとき、`print(not a and b)` は `5`、`print(not 1 < 0 and 0)` は `0` と表示される（以前は `True`）
2. `print(5 // 0.04, 5 % 0.04)` は `124.0 0.0399999999999999` と表示される（以前は `125.0 0.0`）
3. `print(-(7 / 6 // 5), 0.0 % -5)` は `-0.0 -0.0` と表示される（以前は `0.0 0.0`）
4. `print(144 ** -3)` は `3.3489797668038406e-07` と表示される（以前は `3.348979766803841e-07`）。`10.0 ** 400` は `OverflowError` で止まる（以前は `inf`）

## 決定

- **not**：AST に変換するとき、`not` の引数がかっこのない `and`・`or` なら、`not` をその左端の項へ押し下げる（`not a and b or c` → `((not a) and b) or c`。`parse.js` の `notOf`）
- **// と %**：CPython の `float_divmod`（`Objects/floatobject.c`）と同じ手順にした（`values.js` の `floatDivmod`）。余りが 0 なら割る数の符号、商が 0 なら `x / y` の符号の 0
- **-0.0**：`repr`・`str` で符号を残す
- **累乗**：指数が整数（絶対値 1024 まで）なら、正確な値を BigInt で計算して 1 回だけ丸める（`values.js` の `floatPow`・`ratioToFloat`）。`math.pow` も同じ。指数が整数でないときは JS の `**` のまま
- **あふれ**：有限の数どうしの `**` が `inf` になったら `OverflowError`（英語は CPython と同じ `(34, 'Numerical result out of range')`）。`math.pow`・`math.exp` などは `math range error`
- `statistics` の有理数 → 小数（`lib/collections.js`）も、同じ `ratioToFloat` を使う（以前は 60 ビットに切り捨ててから丸めていた）

## 結果

- 残る食い違い：CPython が使う C の `pow`（glibc）は、正しく丸めない場合がわずかにある（`147 ** -3` は、正確な値に最も近い小数が `3.1480962045607726e-07` だが、glibc は `3.148096204560773e-07`）。1〜200 の整数の負の整数乗・小数の整数乗の 2400 通りで、食い違いは 159 件から 2 件に減った。glibc の実装を写さない限り 0 にはできないので、ここで止める（macOS など、ほかの C のライブラリの CPython とは、もともと違いうる）
- CPython との比較テストに `tests/cases/semantics_float_ops.py` と `tests/cases/error_float_overflow.py` を足した
- 優先順位のテストは、乱数の種を固定している（`20261130`）。式の作り方を変えると、上の glibc との食い違いに当たる式が出るかもしれない（そのときは、その式の値を確かめて種を変える）
