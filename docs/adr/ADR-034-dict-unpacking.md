# ADR-034: 辞書の ** 展開

- ステータス: 採用（2026-12-14。田中さん「進めてください」。ADR-031〜033 の作業中に気づいた候補）
- 日付: 2026-12-14
- 関係：[ADR-031](ADR-031-dict-update-arguments.md)（`dict.update` の `keys()` を持つ物の読み方。同じ関数にした）

## 背景

`{**defaults, **options}` は「SyntaxError: ** unpacking inside a dict is not supported yet」で止まっていた（構文木を作る段階で「まだ」にしていた。library.md の Known Limitations）。設定の既定値と上書きをまとめる、辞書を写してキーを足すなど、開発でよく使う書き方なので、田中さんの方針（2026-12-12）どおり対象にする。

あわせて、関数の呼び出しの `f(**obj)` は辞書しか受け取っていなかった。CPython は `keys()` と `__getitem__` を持つ物も受け取るので、同じ読み方にそろえる。

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| 辞書の表示の中の `**式`（いくつでも、組と混ぜても）。`**` の後ろは辞書か、`keys()` と `__getitem__` を持つ物。後に書いたキーが勝つ。評価と入れる順は CPython と同じ（左から評価し、`**` の前までの組を入れてから中身を入れる）。辞書でなければ CPython と同じ `TypeError: 'list' object is not a mapping`。関数の呼び出しの `f(**obj)` も `keys()` を持つ物を受け取る | ― |

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-034 例1〜3）。3 件とも、入れる前のコード（`a2cc5c0` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_dict_unpack.py` と、例外で終わる `error_dict_unpack_not_mapping.py`。

1. `defaults = {"color": "red", "size": 1}`・`options = {"size": 3}` のとき、`print({**defaults, **options}, {**defaults, "size": 0})` は `{'color': 'red', 'size': 3} {'color': 'red', 'size': 0}`（以前は SyntaxError）
2. `keys()` が `["u"]`、`__getitem__(k)` が `k * 2` を返すクラス `Pairs` で、`print({**Pairs()}, show(**Pairs()))`（`show` は `**kw` を返す関数）は `{'u': 'uu'} {'u': 'uu'}`（以前は SyntaxError、`show(**Pairs())` だけなら TypeError）
3. `d = {**pairs}`（`pairs` はリスト）は `TypeError: 'list' object is not a mapping`

画面：`{**a}` の評価では、`a` の評価が式の 1 つとして表示される（`[*xs]` と同じ）。

## 決定

1. **構文木では、辞書の表示の項目を `{ key, value }` か `{ spread }` にする**（`parse.js`）。`**` のない辞書の表示の構文木と評価の仕方は変えない
2. **`**` のある辞書の表示は、組をためて、`**` の所で入れてから中身を入れる**（`interpreter.js` の `DictExpression`）。CPython が `BUILD_MAP` と `DICT_UPDATE` を交互に使うのと同じ順になる（ハッシュできないキーの例外が出る時も同じ）
3. **辞書として読む関数を 1 つにする**（`builtins.js` の `mappingEntries`）。`dict(...)`・`d.update(...)`（ADR-031）・`{**a}`・`f(**a)` が使う

## 結果

- CPython との比較テスト（出力・英語の文面・変数の状態の変化）が、上の 2 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形は変わらない。構文木の `DictExpression` の項目に `{ spread }` の形が増える（library.md の構文木の表は型の名前だけなので変えない）
- 直したこと（2026-12-14、0.1.16 を出す前）：最初のコミット（`2f90f6b`）では、`d.update(obj)` も `mappingEntries` で値を全部読んでから入れていたため、`obj.__getitem__` の中から見た `d` に前のキーが入っていなかった（CPython と 0.1.15 は 1 つずつ入れる）。compare-lib-release で `semantics_dict_update.py` のトレースの違いとして見つけた。`mappingEntries` に 1 組ずつ入れる関数を渡せるようにして戻し、`tests/cases/semantics_dict_update_progress.py`（`__getitem__` の中で `d` を表示する）を足した
