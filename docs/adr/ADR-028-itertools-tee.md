# ADR-028: itertools.tee

- ステータス: 採用（2026-12-14。田中さん「公開が済んだら itertools.tee を進めてください」。範囲と見せ方はこの ADR のまま実装した）
- 日付: 2026-12-14
- 関係：[ADR-022](ADR-022-itertools-functools-typing.md)（itertools。`tee` を後の段にした）・[ADR-018](ADR-018-generators-as-flows.md)（ジェネレーターと、値を取り出すたびに 1 つ進めるイテレーター）

## 背景

`from itertools import tee` は `ImportError` で止まっていた（ADR-022 で後の段にした）。1 つのイテレーター（ジェネレーター・ファイルの行など、1 回しか読めないもの）を、隣どうしの組を作る・先を読んでから戻るなどのために 2 本に分ける書き方で、開発でときどき使う。田中さんの方針（2026-12-12）どおり対象にする。

作る途中で、組み込みの型の `__name__` が CPython と違うことに気づいた（`type(itertools.chain([1])).__name__` が `itertools.chain`。CPython は `chain`。ADR-026 で気づいた `functools.partial` も同じ）。`tee` の値の型の名前（`_tee`）にも関わるので、ここで直す。

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| `tee(iterable)`・`tee(iterable, n)`（n 個のイテレーターのタプル。`n = 0` は `()`）。どのイテレーターも先頭から全部の値を読め、元のイテレーターは、どれかが初めて読む値のところで 1 回だけ進む。止まらないイテレーター（`count()`）も分けられる。`n` が負なら `ValueError: n must be >= 0`、整数でなければ `TypeError`（CPython と同じ） | 分けたイテレーターの `__copy__()`・`copy.copy()`、`tee` に分けたイテレーターをもう一度 `tee` に渡したときの CPython の最適化（同じ控えを使う。値の出方は同じ） |

型の `__name__`：`type(x).__name__` は、モジュールの名前を除いた名前（`chain`・`partial`・`_tee`・`cached_property`）。`repr(type(x))`（`<class 'itertools.chain'>`）とエラーの文面（`'itertools.chain' object is not subscriptable`）は、CPython と同じくモジュールの名前を付けたまま。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-028 例1〜3）。3 件とも、入れる前のコード（`aa2b9e4` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_itertools_tee.py` と、例外で終わる 2 本（`error_tee_negative.py`・`error_tee_not_int.py`）。

1. `a, b = tee(iter([1, 2, 3]))` の後の `print(next(a), list(b), list(a))` は `1 [1, 2, 3] [2, 3]`（以前は `ImportError`）
2. `print("make", k)` してから `yield k` するジェネレーター（k は 0・1）を `tee` で分け、`list(a)` の後に `list(b)` を出すと、`make 0`・`make 1`・`[0, 1]`・`[0, 1]`（元のジェネレーターは 1 回だけ進む）
3. `type(itertools.tee([1])[0]).__name__`・`type(itertools.chain([1])).__name__`・`type(functools.partial(print)).__name__` は `_tee chain partial`

画面：分けたイテレーターから値を取り出すと、まだ誰も読んでいない値のときだけ、元のジェネレーターの中に入る（ジェネレーターを `for` で回すときと同じ止まり方）。

## 決定

1. **`tee` は、組み込みの `map`・`zip` と同じ「値を取り出すたびに 1 つ進めるイテレーター」（`PyIterator`）を n 個作る**。元のイテレーターから取り出した値は共有の控えに入れ、それぞれのイテレーターは自分の位置から読む。いちばん遅いイテレーターが読んだ所より前は控えから捨てる（止まらないイテレーターでも、読む速さがそろっていれば控えは大きくならない。CPython と同じ考え）
2. 値の型の名前は `itertools._tee`（repr は `<itertools._tee object>`。ほかのイテレーターと同じく番地は書かない）
3. **型の `__name__` は、型の名前の最後の `.` より後**（`builtins.js` の `getAttr`）。型の名前そのもの（repr・エラーの文面に使う）は変えない
4. `cached_property` の型の名前を、ADR-026 の `cached_property` から CPython と同じ `functools.cached_property` に戻した（`__name__` は 3 で `cached_property` のまま）

## 結果

- CPython との比較テスト（出力・英語の文面・変数の状態の変化）が、上の 3 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない（分けたイテレーターは、ほかのイテレーターと同じく repr の写しで入る）
