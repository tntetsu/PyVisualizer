# ADR-047: exit() の文と、C で書かれた型の名前

- ステータス: 採用（2026-12-14。田中さん「A-2も手間は小さそう」。A-1・A-2 は ADR-044〜046 の作業で見つけた CPython との違い）
- 日付: 2026-12-14
- 関係：[ADR-011](ADR-011-common-beginner-features.md)（exit()）、[ADR-044](ADR-044-sys.md)（sys.exit・sys.stderr）、[ADR-046](ADR-046-datetime-time.md)（datetime.time の型の名前）

## 背景

1. `exit("設定ファイルがありません")`・`sys.exit("…")` は、文を出さずに黙って終わっていた。CPython は整数・`None` でない引数を標準エラーに書いて終わる（終了コード 1）。スクリプトでエラーの知らせ方としてよく使う
2. エラーの文面の型の名前が `date`・`time`・`timedelta`・`Pattern` だった。CPython は C で書かれた型にモジュールの名前を付ける（`object of type 'datetime.date' has no len()`・`'re.Pattern' object ...`）

## 決定

1. **捕まえられなかった `SystemExit` の `code` が整数・`None`・`bool` でなければ、`str(code)` を出力に `level: 'warn'` で書く**（`sys.stderr` と同じ扱い。ADR-044）。終わり方は今までどおり正常（`status: 'ok'`）
2. **C で書かれた型のクラスに印（`qualifiedName`）を付け、エンジンの型の名前（エラーの文面に使う）をモジュールの名前付きにする**：`datetime` の `date`・`datetime`・`time`・`timedelta`、`re.Pattern`・`re.Match`、`_io.TextIOWrapper`（`sys.stdin` など）。Python で書かれた型（`re.error`・`json.JSONDecodeError`・`io.UnsupportedOperation`・`enum` など）は CPython と同じく付けない
3. **`type(x).__name__` とライブラリの `typeName()` は変えない**（`date`。`typeName()` は「`type(x).__name__` と同じ文字列」と約束している）。値の JSON はインスタンスを `type: "object"`・`class: "date"`・`module: "datetime"` で表すので変わらない

`collections.deque` は値の JSON の `type` に型の名前（`deque`）をそのまま使うので、今回は付けない（書式のエラーだけは ADR-043 で `collections.deque`）。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-047 例1〜3）。例1・例2 は、入れる前のコード（`29a4648` のエンジン）で失敗することを確かめた。例3 は変わらないことの守り。CPython との比較は `tests/cases/error_datetime_type_name.py`。

1. `print("start")`・`exit("設定ファイルがありません")` は、`start` の後に `設定ファイルがありません` を表示して終わる（以前は何も出さなかった）
2. `len(datetime.date(2026, 12, 14))` は「TypeError: object of type 'datetime.date' has no len()」（以前は `'date'`）
3. `type(datetime.date(2026, 12, 14)).__name__` は `date` のまま。ライブラリの `typeName()` も `date`

## 結果

- CPython との比較テスト（出力・英語の文面）が一致する。exit() の文は CPython では標準エラーに出るので、CPython との比較（標準出力だけを見る）には入れず、ADR の例で確かめる
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形・`typeName()` は変わらない。エラーの文面の型の名前と、`exit("…")` の `consoleLogs` の `warn` の行が変わる
