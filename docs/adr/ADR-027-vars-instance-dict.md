# ADR-027: vars() とインスタンスの __dict__

- ステータス: 採用（2026-12-14。田中さん「公開が済んだら vars() を進めてください」。範囲と見せ方はこの ADR のまま実装した）
- 日付: 2026-12-14
- 関係：[ADR-006](ADR-006-classes-and-exceptions.md)（インスタンスの属性）・[ADR-016](ADR-016-write-tracking.md)（書き込みの追跡）・[ADR-026](ADR-026-cached-property.md)（`vars()` がないことに気づいた）

## 背景

`vars(obj)` は `NameError` で止まっていた。インスタンスの属性をまとめて見る・辞書にする（`vars(user)`）、キーワード引数をまとめて属性にする（`self.__dict__.update(options)`）書き方は、開発でときどき使う。田中さんの方針（2026-12-12）どおり対象にする。

それまで `obj.__dict__` は、引いたときの属性の写し（新しい辞書）を返していた。そのため `self.__dict__.update(options)` や `obj.__dict__["x"] = 1` は、エラーにならずに何もしなかった（CPython と黙って食い違っていた）。`vars(obj)` は `obj.__dict__` と同じものを返すので、ここも直す。

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| `vars(obj)`（インスタンス・dataclass のインスタンス）。`obj.__dict__` と同じ辞書（`vars(p) is p.__dict__`）。辞書の書き換え（`d["z"] = 3`・`update`・`pop`・`del d[k]`・`clear`）はインスタンスの属性に届き、属性の書き換え（`p.x = 10`・`del p.y`・`setattr`）は前に取った辞書にも出る。`__dict__` のない値（`vars(3)`・`vars([1])`）は CPython と同じ `TypeError` | 引数のない `vars()`（`locals()` と同じ）・クラス・モジュール・列挙型のメンバーを渡す形（中身の見え方が CPython とそろわない。「まだ対応していません」）、`locals()`・`globals()`・`dir()`、`__dict__` に文字列でないキーを入れる形 |

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-027 例1〜3）。3 件とも、入れる前のコード（`5513f75` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_vars.py` と、例外で終わる `error_vars_no_dict.py`。

1. `Point(1, 2)`（`__init__` で `self.x`・`self.y` を入れる）を `p` にして `print(vars(p))` は `{'x': 1, 'y': 2}`。`d = vars(p)`・`d["z"] = 3` の後の `print(p.z, vars(p) is p.__dict__)` は `3 True`
2. `__init__(self, **options)` で `self.__dict__.update(options)` と書いたクラスを `Config(debug=True, level=3)` で作ると、`c.debug`・`c.level` は `True`・`3`（以前は `AttributeError`）
3. `vars(A)`（クラス）は「NotImplemented: vars() of a class is not supported yet」（`print(vars())` も「まだ」だったが、[ADR-032](ADR-032-locals-globals-dir.md) で `locals()` と同じにした）

画面：`d = vars(p)` の `d` は、メモリのビューでインスタンスとは別の辞書として見える（CPython でも別のオブジェクト）。`d` を書き換えたステップで、インスタンスの欄も同じに変わる。

## 決定

1. **インスタンスの属性の正は今までどおり `attrs`**（JS のオブジェクト。画面・トレースの写しはここを読む）。`__dict__` の辞書は、インスタンスごとに 1 つ作って覚えておく（`values.js` の `instanceDict`。インスタンスの見えない欄 `dictView`）
2. **辞書を書き換えたら `attrs` に書き戻す**：辞書の書き換えはすべて `dictSet`・`dictDelete`・`clearKeys` を通るので、そこで辞書に付けた書き戻し（`viewOf`）を呼ぶ。書き戻しの後の画面への知らせは、辞書の書き換えと同じ所で出る（ADR-016）
3. **`attrs` を書き換えたら辞書を作り直す**（`refreshInstanceDict`）：`attrs` を書き換える所（`setAttr`・`delAttr`・`cached_property`・dataclass の `__init__`）で呼ぶ。辞書を一度も作っていなければ何もしない（ふつうのプログラムには手間がかからない）
4. `vars()` の引数なし・クラス・モジュール・列挙型のメンバーは「まだ対応していません」。CPython ではそれぞれ、ローカル変数の辞書・`mappingproxy`（`__module__` などの欄を含む）・モジュールの全部の名前・列挙型の内部の欄（`_value_` など）が見え、ここの値の表現とそろえられないため

## 結果

- CPython との比較テスト（出力・英語の文面・変数の状態の変化）が、上の 2 本で一致する
- `obj.__dict__` を書き換えるプログラム（前は黙って何もしなかった）が、CPython と同じに動く
- 書き込みの追跡のあり・なしで、全サンプル・テストケースのトレースが同じ（compare-tracking）
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない
