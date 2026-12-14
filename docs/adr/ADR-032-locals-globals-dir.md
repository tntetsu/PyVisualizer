# ADR-032: locals()・globals()・引数のない vars()・dir()、__name__

- ステータス: 採用（2026-12-14。田中さん「次の候補を順にお願いします」）
- 日付: 2026-12-14
- 関係：[ADR-027](ADR-027-vars-instance-dict.md)（`vars(obj)`。引数のない `vars()` を後の段にした）・[ADR-016](ADR-016-write-tracking.md)（書き込みの追跡）

## 背景

`locals()`・`globals()`・`dir()` は `NameError`、引数のない `vars()` は「まだ対応していません」で止まっていた（ADR-027）。`"{name} ({age})".format(**locals())`、デバッグのための `print(locals())`、モジュールの変数を名前で引く `globals()[name]` は、開発でときどき使う。田中さんの方針（2026-12-12）どおり対象にする。

調べるうちに、`__name__` もないことが分かった。`if __name__ == "__main__":` は開発でよく使う書き方なのに `NameError` で止まっていたので、ここで入れる。

CPython 3.12（比べる相手）の振る舞い：

- 関数の中の `locals()` は、呼び出しごとに 1 つの辞書を返し、呼ぶたびに中身を今の変数に合わせ直す。辞書を書き換えても変数は変わらず、次の `locals()` で変数の値に戻る（変数でないキーを足すと残る）
- 内包表記は関数の中に展開される（PEP 709）ので、内包表記の中の `locals()` は外側の関数の辞書に内包表記の変数を加えたもの
- モジュールの最上位の `locals()`・`vars()` は `globals()` と同じ辞書で、辞書が変数そのもの（書くと変数が変わる）。`__name__`・`__builtins__` などのモジュールの名前も入る

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| `locals()`・引数のない `vars()`・引数のない `dir()`（並べ替えた名前のリスト）、`globals()`、`__name__`（`'__main__'`）。関数の中・内包表記の中・モジュールの最上位の振る舞いは上の CPython 3.12 と同じ。`globals()` の辞書の書き換え（`g["x"] = 1`・`del g["x"]`・`update`・`pop`）は変数に届き、変数の書き換え（代入・`del`・`def`・`import`）は辞書に出る | `dir(obj)`（属性の一覧。CPython は `__class__` などの特殊な名前を 20 個以上返し、版で変わる。「まだ対応していません」）、クラスの本体の中の `locals()`、`globals()` に文字列でないキーを入れる形、関数の中の `locals()` に入る外側の変数（クロージャーの自由変数。入れない） |

CPython と違うところ：モジュールの最上位の `globals()`・`locals()`・`dir()` には、プログラムで定義した名前だけを入れる（`__name__`・`__builtins__`・`__loader__` などは入れない。画面の変数の欄にも出さない。`__name__` は名前を引いたときだけ `'__main__'` になる）。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-032 例1〜4）。4 件とも、入れる前のコード（`21c0cb8` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_locals_globals.py` と、自分自身を含む辞書を変数に入れるので出力だけを比べる `output_locals_same_dict.py`。

1. `def describe(name, age=20):` の中で `label = "adult"` として `"{name} ({age}, {label})".format(**locals())` を返すと、`print(describe("Ann"), sorted(vars()))` は `Ann (20, adult) ['describe']`（以前は `NameError: name 'locals' is not defined`）
2. `def bump(): globals()["counter"] = globals().get("counter", 0) + 1` を 2 回呼ぶと、`print(counter, "bump" in dir())` は `2 True`
3. `if __name__ == "__main__":` の中の `print("main", __name__)` は `main __main__` と出す（以前は `NameError`）
4. `print(dir([1]))` は「NotImplemented: dir() with an argument is not supported yet」（[ADR-035](ADR-035-dir-object.md)・[ADR-036](ADR-036-dir-builtins.md) で `dir(obj)` と組み込みの値を入れたので、テストは `print(dir(print))` の「NotImplemented: dir() of a built-in value ('builtin_function_or_method') is not supported yet」に変えた）

## 決定

1. **呼んだ所のスコープから辞書を作る**（`builtins.js` の `namespaceDict`）。内包表記のスコープは外側へたどり、関数のスコープなら `functionLocals`、最上位なら `globalsDict`
2. **関数の `locals()` の辞書はスコープに 1 つ**（見えない欄 `localsView`）。呼ぶたびに、関数の中で名前が出てくる順（静的に集めたローカル変数の並び）、その後に内包表記の変数の順に入れ直し、値のない変数のキーは消す。一度入れた内包表記の変数は覚えておき、内包表記を出た後は消す（CPython と同じ）
3. **`globals()` の辞書は最上位のスコープに 1 つ**（見えない欄 `globalsView`）。辞書の書き換えは `viewOf`（ADR-027 と同じ仕組み）で変数に書き戻す。変数の書き込みは、最上位のスコープの変数の Map の `set`・`delete` を、そのスコープだけ包んで辞書を合わせ直す（`globals()` を呼ばないプログラムには手間がかからない）。どちらも書き込みの追跡に知らせる（ADR-016）
4. **`__name__` は名前を引いたときだけ `'__main__'`**（`interpreter.js` の `lookupGlobal`。組み込みの名前の後に探す）。最上位の変数には入れない（画面の変数の欄に出さないため）。`__name__ = "x"` と書けば、ふつうの変数になる

## 結果

- CPython との比較テスト（出力・英語の文面、`semantics_` は変数の状態の変化まで）が、上の 2 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）。`locals()` の辞書を変数に入れると、メモリのビューで自分自身を指す矢印になる（CPython の `{...}` と同じ形）
- ライブラリ：トレースの形・値の JSON の形は変わらない
