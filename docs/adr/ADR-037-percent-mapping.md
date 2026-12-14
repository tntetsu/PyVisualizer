# ADR-037: % 書式の名前付きの形 %(名前)s

- ステータス: 採用（2026-12-14。田中さん「開発でよく使う re・json のモジュールと frozenset・slice・%(name)s から進めてください」）
- 日付: 2026-12-14
- 関係：[ADR-011](ADR-011-common-beginner-features.md)（書式指定。`%` 書式の数の書き方は format() と同じ規則）

## 背景

`"%(name)s is %(age)d" % user` は「NotImplemented: %(name)s formats are not supported yet」で止まっていた。ログの文面・SQL・テンプレートの文字列で、辞書の値を名前で埋め込む書き方は開発でときどき使う（`logging` の書式も同じ形）。田中さんの方針（2026-12-12）どおり対象にする。

CPython 3.12（比べる相手）の振る舞い：

- 右側がタプル・文字列でない mapping（辞書・`__getitem__` を持つ物）なら、`%(名前)` の名前で値を引く。名前の中の丸括弧は、対になっていれば名前に含める（`'%(a(b))s'`）
- 名前で引いた後は、名前のない `%s`・`*` は値を取れない（`not enough arguments for format string`）。名前のない `%s` だけなら、辞書そのものが 1 つの値になる（`"%s" % {"a": 1}` は `{'a': 1}`）
- 名前がなければ `KeyError: 'age'`、右側が辞書でなければ `TypeError: format requires a mapping`

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| 上の CPython 3.12 の振る舞いすべて。辞書（`Counter`・`defaultdict` も、ないキーの扱いは添字と同じ）・`__getitem__` を持つ自作のクラス・リスト（CPython と同じく添字の型のエラー）。幅・精度・フラグは名前のない形と同じ | ― |

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-037 例1〜3）。3 件とも、入れる前のコード（`ded8d23` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_percent_mapping.py`（幅・精度・`%r`・`%%`・丸括弧の名前・`Counter`・`defaultdict`・自作のクラス）と、`error_percent_mapping_missing.py`・`error_percent_mapping_required.py`。

1. `user = {"name": "Ann", "score": 87.456}` のとき、`print("%(name)s: %(score).1f" % user)` は `Ann: 87.5`（以前は `NotImplemented`）
2. `print("%(name)s %(age)d" % {"name": "Ann"})` は「KeyError: 'age'」
3. `print("%(name)s" % ("Ann",))` は「TypeError: format requires a mapping」

## 決定

1. **右側が mapping かを先に決める**（`builtins.js` の `percentFormat`）。タプル・文字列でなく、辞書・リスト・`__getitem__` を持つインスタンスなら mapping。名前のある `%` は、mapping なら添字（評価器の `getItem` を受け取って使う。`Counter` のないキーも同じ扱い）か `__getitem__` で引き、mapping でなければ `TypeError`
2. **名前で引いた後は、名前のない `%` に値を渡さない**（CPython の `argidx = -2` と同じ）

## 結果

- CPython との比較テスト（出力・英語の文面、`semantics_` は変数の状態の変化まで）が、上の 3 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない
