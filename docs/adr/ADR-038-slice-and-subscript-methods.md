# ADR-038: slice と、自作のクラスの添字の特殊メソッド

- ステータス: 採用（2026-12-14。田中さん「開発でよく使う re・json のモジュールと frozenset・slice・%(name)s から進めてください」）
- 日付: 2026-12-14
- 関係：[ADR-016](ADR-016-write-tracking.md)（書き込みの追跡）・[ADR-024](ADR-024-intenum-strenum.md)（IntEnum のメンバーを添字に使う）

## 背景

`slice(None, None, 2)` は `NameError` で止まっていた。名前を付けたスライスを使い回す書き方（`evens = slice(None, None, 2)`）は、開発でときどき使う。

調べるうちに、自作のクラスの `__getitem__`・`__setitem__`・`__delitem__` が添字の書き方から呼ばれず、`c[3]` が「TypeError: 'C' object is not subscriptable」で止まることが分かった（`len()` の `__len__`・`for` の `__getitem__` の反復は動いていた）。自作のコンテナのクラス（行列・表・キャッシュ）は開発でよく書くうえ、`slice` を使う場面のほとんどは `__getitem__` にスライスを渡すときなので、ここで一緒に入れる。

CPython 3.12（比べる相手）の振る舞い：

- `slice(stop)`・`slice(start, stop[, step])`。属性 `start`・`stop`・`step`、`indices(長さ)`。repr は `slice(1, 5, None)`。`==`・大小は `(start, stop, step)` の組で比べ、3.12 からハッシュできる（辞書のキーにできる）
- 位置の型は使うときに調べる（`slice(1, 2.5)` は作れ、添字に使うと `TypeError: slice indices must be integers or None or have an __index__ method`）
- `a[1:3]` は `a[slice(1, 3, None)]` と同じ。自作のクラスの `__getitem__` にはスライスがそのまま渡り、`a[1:2, 3]` は `(slice(1, 2, None), 3)` が渡る。`a[k] = v` は `__setitem__(k, v)`、`del a[k]` は `__delitem__(k)`、`a[k] += v` は `__getitem__` の後に `__setitem__`
- `range(10)[2:8:2]` は `range(2, 8, 2)`。`range` にも `start`・`stop`・`step` がある

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| 上の CPython 3.12 の振る舞いすべて：`slice()`・属性・`indices()`・repr・比べ方・ハッシュ・`isinstance(x, slice)`、添字の書き方とスライスの値の同じ扱い（リスト・タプル・文字列・range・辞書のキー）、自作のクラスの `__getitem__`・`__setitem__`・`__delitem__`（スライス・組の添字も）、`a[1:3] += [9]` のようなスライスの複合代入（前は「この形の複合代入はまだ」）、`range` の `start`・`stop`・`step` | `dir(slice(1))`（組み込みの値の表にない。「まだ対応していません」。[ADR-039](ADR-039-frozenset.md) で表に足した） |

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-038 例1〜4）。4 件とも、入れる前のコード（`3394fb8` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_slice_object.py`（slice の値・属性・比べ方・ハッシュ・range のスライス・スライスの代入と削除と複合代入）、`semantics_custom_container.py`（行列のクラスと、スライスで新しい物を返すクラス）、`error_slice_bad_index.py`・`error_subscript_no_getitem.py`。

1. `items = list(range(10))`・`evens = slice(None, None, 2)` のとき、`print(items[evens], evens)` は `[0, 2, 4, 6, 8] slice(None, None, 2)`（以前は `NameError`）
2. `__getitem__` が添字をそのまま返すクラスのインスタンス `s` で、`print(s[4], s[1:5:2], s[1:2, 3])` は `4 slice(1, 5, 2) (slice(1, 2, None), 3)`（以前は `TypeError: 'Show' object is not subscriptable`）
3. 辞書を中に持ち `__getitem__`・`__setitem__`・`__delitem__` を書いたクラスで、`s["a"] = 1`・`s["a"] += 5`・`s["b"] = 2`・`del s["b"]` の後の中の辞書は `{'a': 6}`
4. `letters = ["a", "b"]` のとき、`print(letters["a":])` は「TypeError: slice indices must be integers or None or have an __index__ method」

## 決定

1. **slice は不変の値**（`values.js` の `PySlice`）。`range` と同じく、スナップショットでは参照のまま、画面では repr で書く（言語プロファイルの分類は `other`）、値の JSON は `{ "type": "slice", "repr": "slice(1, 5, None)" }`
2. **添字の書き方は slice の値を通す**（`interpreter.js` の `subscriptKey`）。`a[1:3]` の lower・upper・step をこの順に評価して slice を作り、取り出し（`getItem`）・代入（`setItem`）・削除（`delItem`）・複合代入はどれも「添字の値」で分ける。前はスライスの書き方だけ別の道（数に直してから切る）で、自作のクラスや辞書に渡せなかった
3. **位置の整数への直しは使うときに行う**（`values.js` の `sliceInt`・`sliceAdjust`）。整数・bool・IntEnum のメンバー・`__index__` を持つ物・None。`sliceAdjust` は CPython の `PySlice_AdjustIndices` と同じで、`slice.indices()` と `range` のスライスが使う
4. **自作のクラスの特殊メソッドは、辞書の次・組み込みの並びの前に見る**（`getItem`・`setItem`・`delItem`）。`delItem` は組み込みの辞書・リストを書き換えたかを返し、呼んだ側が書き換えの後に知らせる（ADR-016）
5. **スライスを含む組の添字は構文木で組にする**（`parse.js`）。組の要素に `SliceExpression` を置き、`subscriptKey` が要素ごとに slice にする（組そのものはトレースのイベントを作らない）

## 結果

- CPython との比較テスト（出力・英語の文面、`semantics_` は変数の状態の変化まで）が、上の 4 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）。slice の値は変数の欄・メモリのビューに `slice(1, 5, None)` と書く
- ライブラリ：トレースの形は変わらない。値の JSON に `slice` の型が増える（形は repr を持つほかの値と同じ）
