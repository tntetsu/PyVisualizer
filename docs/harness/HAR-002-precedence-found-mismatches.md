# HAR-002: 演算子の優先順位の乱数比較が、CPython との食い違いを 4 種類見つけた

- 日付: 2026-11-30
- 状態: 済み

## 起きたこと

CppVisualizer・JavaVisualizer の `tests/precedence.test.js` の Python 版を足した（乱数で式を作り、要るかっこだけを付けて、CPython とこちらで実行して比べる）。1150 個の式・文のうち、次の 4 種類で結果が違った。どれも、それまでのテスト（サンプル・`tests/cases/`）が書いていなかった形だった。

- `not a and b` を `not (a and b)` と読んでいた（`@lezer/python` の文法が `not` を `and`・`or` より弱く読む）
- 小数の `//`・`%` を `Math.floor(x / y)` で計算し、`5 // 0.04` が 125.0 になった（CPython は 124.0）
- `-0.0` を `0.0` と表示した
- 小数の累乗の最後の桁がずれた（V8 の `**` と glibc の `pow` の違い）。あふれたときに `OverflowError` でなく `inf` にした

## 変えた仕組み

- `tests/precedence.test.js`（乱数の種を固定。Python の優先順位の表：`**` の右結合と単項の `-`、比較の連鎖、`not`・`and`・`or`、条件の式、`:=`）
- エンジンを直した（[ADR-014](../adr/ADR-014-float-arithmetic-and-not-precedence.md)）。CPython との比較に `tests/cases/semantics_float_ops.py`・`error_float_overflow.py`
- わざと壊す確認に 5 通り（`not`・`//`・`-0.0`・累乗・`sum`）

## 確かめ方

直す前のエンジンで、`precedence.test.js` と 2 つのテストケース、ADR-014 の例 4 件が失敗し、直した後で通ることを確かめた。

## 教訓

Lezer の式の木は、Python でも当てにならない所がある（CppVisualizer の Cpp-HAR-001 と同じ）。サンプルから選んだテストでは、書いていない組み合わせが見えない。
