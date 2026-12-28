# ADR-049: 組み込み関数の引数を、黙って捨てない

- ステータス: 採用（2026-12-28。田中さんの依頼「受け取った引数を黙って捨てるものがないか調べ、対応するか、未対応だと知らせるエラーにする」。台帳 XR-068・XR-075 の rsplit）
- 日付: 2026-12-28
- 関係：[ADR-002](ADR-002-python-value-representation.md)（大きな整数）、[ADR-010](ADR-010-localized-error-messages.md)（英語の文面）、[ADR-025](ADR-025-int-float-methods.md)（int・float のメソッド）、[ADR-048](ADR-048-threads.md)（スレッド）

## 背景

開発に使っていない題材で動かしたら、エラーを出さずに違う答えになるプログラムが見つかった（台帳 XR-068）。

- `'a-b-c'.split('-', 1)` が `['a', 'b', 'c']` になる。2 つ目の引数を黙って捨てていた
- `pow(12345678901234567890, 2, 10**25+13)` の値が違う。整数を小数に直してから計算していた

学習者には、答えが違うことが分からない。止まるよりも悪い。

組み込みの関数・メソッドは 1 つずつ JavaScript の関数で書いていて、引数の数や名前を確かめるかどうかは、それぞれの関数に任せていた。全部の関数に「多すぎる引数」「知らない名前の引数」「引数なし」を渡して CPython と比べると、黙って通る所が 400 件ほどあった。

## 決定

1. **引数の決まりを 1 つの表に持つ**（`src/engine/signatures.js`）。CPython 3.12 の関数ごとに、数・名前・省けるか・名前でだけ渡せるかを書く
2. **確かめるのは、関数を呼ぶ 1 か所だけにする**（評価器の `callFunctionG`）。数が合わない・知らない名前の引数は、CPython と同じ `TypeError` にする
3. **CPython にはあるが、まだ使わない引数は「まだ対応していません」で止める**（`random.seed(version=…)`・`dataclasses.asdict(dict_factory=…)` など）。`None`・`False` を渡したときは、省いたときと同じなので通す
4. **名前で渡した引数は、位置の引数に直してから関数に渡す**。関数の側で「位置か名前か」を分けて書かない（書き忘れると、また黙って捨てる）
5. **よく使う引数は対応する**：`split`・`rsplit` の `sep`・`maxsplit`、`splitlines(keepends)`、`replace` の回数、`find`・`index`・`count`・`startswith`・`endswith` の範囲、`list.index` の範囲、`min`・`max` の `default`、`zip(strict=True)`、`iter(関数, 終わりの値)`、`print(file=…)` など
6. **整数は、小数に直さずに計算する**：`pow` の 3 引数、`round(整数, 負の桁)`、大きな `range`、`enumerate`・`itertools.count` の始まり、整数と小数の比較、辞書のキー、`math.log`。小数にできないほど大きな整数を小数にする計算は、`inf` にせず CPython と同じ `OverflowError` にする

### 採らなかった案

- **見つかった関数だけを直す**：新しい関数を足すたびに同じ抜けが起きる
- **知らない引数はすべて「まだ対応していません」にする**：CPython でもエラーになる書き間違い（`print("a", ends="")`）まで、対応していないだけに見える

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-049 例1〜5）。例1〜4 は、入れる前のコード（`e161c82` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/` の `semantics_split_maxsplit.py`・`semantics_builtin_arguments.py`・`semantics_big_int_exact.py` と `error_builtin_*.py`。

1. `'a-b-c'.split('-', 1)` は `['a', 'b-c']`、`'a-b-c'.rsplit('-', 1)` は `['a-b', 'c']`（以前は、`split` が 3 つに分け、`rsplit` は「属性がない」）
2. `pow(12345678901234567890, 2, 10**25+13)` は `8367501905001734495260006`、`round(12345678901234567890, -2)` は `12345678901234567900`（以前は違う値）
3. `print("a", ends="")` は「TypeError: print() に 'ends' という名前付きの引数は使えません」（以前は改行を付けて表示していた）
4. `import random`・`random.seed(1, version=1)` は「まだ対応していません」（以前は `version` を捨てて、違う乱数の列になった）
5. `random.seed(1, version=2)` のような、既定と同じ値でも「まだ対応していません」で止まる。`None`・`False` だけは通る

## 結果

- 引数の探査（1,380 通り）で、エラーを出さずに引数を捨てる所はなくなった。残りの違いは、同じ種類のエラーの文面だけ（`re` など）
- 引数の数の誤りの文面が、CPython と同じ形に変わった（`pairwise の引数は 1 個です（0 個渡されました）`）
- 新しい組み込み関数を足すときは、`signatures.js` に 1 行書く
