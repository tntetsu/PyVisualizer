# ADR-039: frozenset

- ステータス: 採用（2026-12-14。田中さん「開発でよく使う re・json のモジュールと frozenset・slice・%(name)s から進めてください」）
- 日付: 2026-12-14
- 関係：[ADR-017](ADR-017-user-hash-keys.md)（辞書のキーの同一性）・[ADR-036](ADR-036-dir-builtins.md)（`dir()` の名前の表）

## 背景

`frozenset([1])` は `NameError` で止まっていた。集合を辞書のキーや集合の要素にする（グラフの辺 `frozenset((u, v))`・アナグラムの組分け・訪れた状態の集合）のは、開発でときどき使う。

あわせて、集合のメソッドのうち `symmetric_difference`・`isdisjoint`・`intersection_update`・`difference_update`・`symmetric_difference_update` が `AttributeError` だったので、ここで入れる。

CPython 3.12（比べる相手）の振る舞い：

- `frozenset(反復できる物)`・`frozenset()`。repr は `frozenset({1, 2})`・`frozenset()`。ハッシュでき、`frozenset([1, 2]) == frozenset([2, 1])` で同じキー。`set` とは要素が同じなら `==`
- 中身を変えるメソッド（`add`・`remove`・`update` など）はない（`AttributeError`）。`copy()`・`frozenset(f)` はそのものを返す
- 演算子（`|`・`&`・`-`・`^`）とメソッド（`union` など）の結果は左の値と同じ種類（`frozenset | set` は frozenset、`set | frozenset` は set）。`f |= x` は新しい frozenset を作って入れ直す
- `isinstance(f, set)` は False

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| 上の CPython 3.12 の振る舞いすべて、`dir(frozenset())`（と ADR-038 の `dir(slice(1))`）、集合のメソッドの残り 5 つ | `hash(frozenset(...))` の値を CPython と同じにすること（同じ要素なら同じ値にはなる） |

CPython と違うところ：集合と同じく、入れた順に表示する（CPython はハッシュ値の順。Known Limitations の「表示」）。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-039 例1〜3）。3 件とも、入れる前のコード（`72b92a5` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_frozenset.py`（演算子・メソッド・比べ方・辞書のキー・集合の要素・`copy`・`|=`・集合の `*_update`・アナグラムの組分け・`dir()`）と `error_frozenset_add.py`。

1. `pairs = {frozenset([1, 2]): "a-b"}` のとき、`print(pairs[frozenset([2, 1])], frozenset([1, 2]))` は `a-b frozenset({1, 2})`（以前は `NameError`）
2. `f = frozenset([1, 2])` のとき、`print(f | {3}, type({3} | f).__name__, f.union([4]))` は `frozenset({1, 2, 3}) set frozenset({1, 2, 4})`
3. `f.add(2)` は「AttributeError: 'frozenset' object has no attribute 'add'」

## 決定

1. **frozenset は set と同じ配列に印を足して表す**（`values.js` の `makeFrozenSet`・`isFrozenSet`。列挙されない `__pyfrozen__`）。`isSet` も true にして、`in`・反復・`==`・部分集合の比べ方・画面の並びの描き方を set と共有する。スナップショットの写しは印を保つ
2. **結果の種類は左の値に合わせる**（`setLike`）。演算子は `interpreter.js`、メソッドは `builtins.js` の `SET_METHODS` が使う。frozenset のメソッドは、set のうち中身を変えないものだけの表（`FROZENSET_METHODS`）
3. **辞書のキーは要素の順によらない**（`keyInfo` の `fs:`。要素のキーを並べ替えてつなぐ）。`hash()` もその文字列から作る
4. **画面**：言語プロファイルのかっこを `frozenset({` `})`、空は `frozenset()`、名札を `frozenset[n]` にする。値の JSON は `{"type": "frozenset", "items": [...]}`

## 結果

- CPython との比較テスト（出力・英語の文面、`semantics_` は変数の状態の変化まで）が、上の 2 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形は変わらない。値の JSON に `frozenset` の型が増える（形は set と同じ）
