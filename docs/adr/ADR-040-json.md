# ADR-040: json モジュール（dumps・loads）

- ステータス: 採用（2026-12-14。田中さん「開発でよく使う re・json のモジュールと frozenset・slice・%(name)s から進めてください」）
- 日付: 2026-12-14
- 関係：[ADR-013](ADR-013-more-modules.md)（モジュールの足し方）・[ADR-010](ADR-010-localized-error-messages.md)（エラーメッセージの英語化）・[ADR-024](ADR-024-intenum-strenum.md)（IntEnum・StrEnum のメンバーは値として書く）

## 背景

`import json` は `ModuleNotFoundError` だった。設定・API の応答・データの保存の形として、JSON の読み書きは開発でよく使う。ファイルの読み書き（`open`）は、ほかの言語と一緒に検討する（2026-12-14、田中さん）ので、ここでは文字列との変換（`dumps`・`loads`）を入れる。

CPython 3.12（比べる相手）の振る舞い：

- `json.dumps(obj, *, skipkeys, ensure_ascii, check_circular, allow_nan, indent, separators, default, sort_keys)`。区切りは既定で `', '`・`': '`、`indent` を付けると `','`・`': '`。`indent` は整数（`0` は改行だけ）か文字列。空の `[]`・`{}` は改行しない。`ensure_ascii` では空白〜`~` の外を `\uXXXX`（小文字の 16 進。BMP の外はサロゲートの組）にする。キーは str・int・float・bool・None を文字列にし、ほかは `TypeError`（`skipkeys` なら飛ばす）。書けない値は `TypeError: Object of type set is not JSON serializable`（`default` があれば呼ぶ）。NaN・Infinity はそのまま書く（`allow_nan=False` なら `ValueError`）。自分を含む値は `ValueError: Circular reference detected`。tuple・名前付きタプルは配列、IntEnum・StrEnum のメンバーは値
- `json.loads(s, *, object_hook, object_pairs_hook, parse_float, parse_int, parse_constant, strict)`。読めないときは `json.JSONDecodeError`（`ValueError` の派生）で、`str(e)` は `Expecting value: line 1 column 1 (char 0)` の形。属性 `msg`・`doc`・`pos`・`lineno`・`colno`。同じキーは後の値、大きな整数はそのまま、`1e400` は `inf`、`😀` は 1 文字にまとめ、組にならないサロゲートは残す

あわせて、テストを書いていて見つけた 3 つの問題を直す：

- `for n in [1,\n 2]:` のように、見出しの行が括弧で次の行に続くと「予期しないインデント」の構文エラーになっていた（インデントの検査が、見出しかどうかを論理行の最後の行で見ていた）
- `repr()` が印字できない文字（`\x00`・`\x7f`・`﻿`・組にならないサロゲートなど）をそのまま出していた。CPython は `\x00`・`﻿` の形にする
- 文字列リテラルの `\U0001F600`・8 進の `\101`（`\0` 以外）を読んでいなかった

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| 上の `dumps`・`loads` のすべての引数と、`JSONDecodeError`、`repr` の逃がし方、`\U`・8 進のエスケープ、括弧で続く見出しの行 | ファイルを使う `json.dump`・`json.load`（NotImplemented。`open` と一緒に検討する）、`cls=`（`JSONEncoder`・`JSONDecoder` の派生。NotImplemented）、`bytes` を渡す形（bytes はない） |

CPython と違うところ：日本語表示で捕まえた `JSONDecodeError` の `str(e)` は、ほかの例外と同じく日本語の説明（`JSON として読めません：値がありません（Expecting value: …）`）。属性 `msg` などは、表示の言語によらず CPython と同じ。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-040 例1〜6）。6 件とも、入れる前のコード（`042f006` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_json_dumps.py`・`semantics_json_loads.py`・`error_json_decode.py`・`error_json_not_serializable.py`・`semantics_multiline_header.py`・`semantics_str_repr_escape.py`。

1. `user = {"name": "Alice", "langs": ["Python"], "admin": False}` のとき、`print(json.dumps(user))` は `{"name": "Alice", "langs": ["Python"], "admin": false}`、`json.loads(json.dumps(user)) == user` は `True`（以前は `ModuleNotFoundError`）
2. `json.dumps({"b": 1, "a": "東京"}, indent=2, sort_keys=True, ensure_ascii=False)` は、`"a": "東京"` を先にして 2 文字ずつ字下げした 4 行
3. `json.loads('{"a": 1,}')` を捕まえると、`e.msg, e.pos, e.lineno, e.colno` は `Expecting property name enclosed in double quotes 8 1 9`。捕まえない `json.loads("[1, 2")` は「JSONDecodeError: Expecting ',' delimiter: line 1 column 6 (char 5)」
4. `json.dumps({1, 2})` は「TypeError: Object of type set is not JSON serializable」
5. `for n in [1,` の次の行に `2]:` と書いた for 文が動く（以前は構文エラー）
6. `print(repr("a\x00﻿"), "\U0001F600")` は `'a\x00﻿' 😀`

## 決定

1. **`loads` は CPython の C の scanner（`_json.c`）と同じ手順で読む**（`lib/json.js` の `makeScanner`）。文字・空白の読み飛ばし・数の切り出し・エラーの位置をそろえ、約 70 個の入力（壊れた JSON を含む）で、結果とエラーの文面・位置が CPython と同じことを確かめた。JSON のオブジェクトは辞書、配列はリストで、画面でもふつうの dict・list として見える
2. **`dumps` は CPython の `json/encoder.py`（`_make_iterencode`）と同じ手順で書く**。`sort_keys` の並べ方は `sorted` と同じ比べ方（混ぜた型は `TypeError`）
3. **`JSONDecodeError` はモジュールの例外**（`MODULE_EXCEPTIONS`。repr は `<class 'json.decoder.JSONDecodeError'>`）。エンジンのエラー（`PyError`）に属性を付けられるようにし（`pyAttrs`）、例外のインスタンスにするときに写す（`objects.js` の `toPyException`）
4. **`repr` の逃がし方は CPython の `str.isprintable()` に合わせる**（Unicode の分類 Cc・Cf・Cs・Co・Cn・Zl・Zp・Zs。空白は除く）。画面の文字列の表示も同じ関数を使う

## 結果

- CPython との比較テスト（出力・英語の文面、`semantics_` は変数の状態の変化まで）が、上の 6 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない（json の結果はふつうの dict・list・str）
