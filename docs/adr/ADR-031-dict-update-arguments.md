# ADR-031: dict.update のキーワード引数・組の並び

- ステータス: 採用（2026-12-14。田中さん「次の候補を順にお願いします」）
- 日付: 2026-12-14
- 関係：[ADR-027](ADR-027-vars-instance-dict.md)（`self.__dict__.update(...)`。インスタンスの辞書に書くと属性に届く）

## 背景

`d.update(...)` は辞書しか受け取らず、`d.update(b=2)`・`d.update([("c", 3)])`・`d.update(zip(keys, values))` は「NotImplemented: update() には辞書を渡してください」で止まっていた。`dict(...)` はこれらを受け取れたので、同じ書き方が片方だけで動いていた。設定を上書きする（`options.update(debug=True)`）、2 つの並びから辞書を足す（`d.update(zip(names, scores))`）書き方は、開発でよく使う。田中さんの方針（2026-12-12）どおり対象にする。

`dict(...)` の側にも、CPython と違う所があった。組の長さが 2 でないときの英語の文面に何番目の要素かが入らず（CPython：`dictionary update sequence element #1 has length 3; 2 is required`）、並びでない要素（`dict([("a", 1), 5])`）は「int は繰り返しに使えません」になっていた（CPython：`cannot convert dictionary update sequence element #1 to a sequence`）。位置引数を 2 つ渡すと、黙って 2 つ目を捨てていた。

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| `d.update(辞書)`・`d.update(組の並び)`（タプル・リスト・2 文字の文字列・`zip`・ジェネレーター）・`d.update(キーワード引数)`・その組み合わせ（位置引数の後にキーワード引数を入れる。CPython と同じ順）・`d.update()`。`keys()` と `__getitem__` を持つ自作のクラスの値は辞書として読む（`keys()` のキーごとに `obj[キー]`）。`dict(...)` も同じ。組の長さが 2 でない・並びでない要素・位置引数 2 つ・`__getitem__` のない物は、CPython と同じ例外と文面 | ― |

`Counter.update` は今までどおり数を足す（別の表。ADR-013）。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-031 例1〜3）。3 件とも、入れる前のコード（`cf383a4` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_dict_update.py` と、例外で終わる 3 本（`error_dict_update_args.py`・`error_dict_update_length.py`・`error_dict_update_not_pair.py`）。

1. `d = {"a": 1}` に `d.update(b=2)`、`d.update([("c", 3)], a=0)` をして `print(d)` は `{'a': 0, 'b': 2, 'c': 3}`（以前は `NotImplemented: update() には辞書を渡してください`）
2. `keys()` が `["u"]`、`__getitem__(k)` が `k * 2` を返すクラス `Pairs` で `d.update(Pairs())` をすると、`d` は `{'u': 'uu'}`
3. `d.update([("a", 1), ("b", 2, 3)])` は `ValueError: dictionary update sequence element #1 has length 3; 2 is required`

画面：`keys()`・`__getitem__` は利用者の関数として呼ぶので、コールスタックに積まれる（CPython と同じ順に呼ぶ）。

## 決定

1. **`dict(...)` と `d.update(...)` は同じ関数で組み立てる**（`builtins.js` の `dictUpdateFrom`）。位置引数（1 つまで）を読み、次にキーワード引数を入れる
2. **位置引数の読み方は CPython と同じ順**：辞書ならその項目、`keys` を持つインスタンスなら `keys()` と `__getitem__`、それ以外は組の並び。組の並びの要素は、何番目かを数えて文面に入れる
3. 並びでない要素は、要素そのものを反復したときの「繰り返しに使えません」だけを読み替える（要素の `__iter__` の中で起きた TypeError は、そのまま伝える）

## 結果

- CPython との比較テスト（出力・英語の文面・変数の状態の変化）が、上の 4 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない。`dict(...)` の例外の文面（英語）が CPython と同じになる
