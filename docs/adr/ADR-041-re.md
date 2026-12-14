# ADR-041: re モジュール（正規表現）

- ステータス: 採用（2026-12-14。田中さん「開発でよく使う re・json のモジュールと frozenset・slice・%(name)s から進めてください」）
- 日付: 2026-12-14
- 関係：[ADR-013](ADR-013-more-modules.md)（モジュールの足し方）・[ADR-010](ADR-010-localized-error-messages.md)（エラーメッセージの英語化）・[ADR-040](ADR-040-json.md)（モジュールの例外の属性 `pyAttrs`）

## 背景

`import re` は `ModuleNotFoundError` だった。文字列の検索・取り出し・置き換え・入力の検査に、正規表現は開発でよく使う。

JavaScript の `RegExp` に書き換えて動かす方法は採らない。Python と意味が違う所が多い（`\d`・`\w`・`\b` は Python では Unicode の意味、`(?P<name>…)`・`\Z`・強欲な繰り返し・条件付きのグループ、空に合った後の次の照合の位置（`re.findall('|a', 'a')` は CPython で `['', 'a', '']`、JS では `['', '']`）、パターンの誤りの文面と位置）。そこで、CPython 3.12 の `re/_parser.py` を写した読み取りと、`_sre` と同じ順に試すバックトラックの照合を自前で書く。

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| `compile`・`search`・`match`・`fullmatch`・`findall`・`finditer`・`sub`・`subn`・`split`・`escape`・`purge`、`Pattern`（同じメソッドと `pos`・`endpos`、属性 `pattern`・`flags`・`groups`・`groupindex`）・`Match`（`group`・`groups`・`groupdict`・`start`・`end`・`span`・`expand`・`m[1]`、属性 `string`・`re`・`pos`・`endpos`・`lastindex`・`lastgroup`・`regs`）、`re.error`（`msg`・`pattern`・`pos`・`lineno`・`colno`）、フラグ `I`・`M`・`S`・`X`・`A`・`U`・`NOFLAG` とインラインフラグ、CPython 3.12 の構文すべて（名前付きグループ・後方参照・先読み・後読み・アトミックグループ・強欲な繰り返し・条件付きのグループ・コメント） | `\N{名前}`（NotImplemented）、`bytes` のパターン（bytes はない）、`re.LOCALE`、`re.DEBUG` の表示 |

CPython と違うところ：

- フラグはただの `int`（`print(re.I)` は CPython の `re.IGNORECASE` ではなく `2`。`Pattern` の repr は CPython と同じ `re.compile('a', re.IGNORECASE)`）
- 中身が 1 文字の物の並びでない繰り返し（`(?:ab|c)*` など）が数百回を超えると、ホストのスタックで `RecursionError` になる。1 文字の物の繰り返し（`\w+`）・幅の決まった並び（`(?:ab)*`・`(\d,)*`）・1 文字の選択肢（`(?:a|b)*`）は、回数を先に数えるので長い文字列でもよい
- 文字列は、エンジンのほかの所と同じく UTF-16 の単位で数える（BMP の外の文字は 2 文字）
- 日本語表示で捕まえた `re.error` の `str(e)` は、ほかの例外と同じく日本語の説明（属性 `msg` などは CPython と同じ）

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-041 例1〜4）。4 件とも、入れる前のコード（`61e9cdb` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_re.py`（検索・置き換え・分割・グループ・フラグ）・`semantics_re_engine.py`（照合の細かい所 55 個・パターンの誤り 37 個・置き換えの文字列 11 個・引数の誤り）・`semantics_re_errors.py`（`re.error` の属性）・`error_re_pattern.py`。

1. `m = re.search(r"(?P<date>\d{4}-\d\d-\d\d) (\w+)", "log: 2026-12-14 ERROR")` のとき、`print(m)` は `<re.Match object; span=(5, 21), match='2026-12-14 ERROR'>`、`m.group("date"), m.group(2), m.span()` は `2026-12-14 ERROR (5, 21)`（以前は `ModuleNotFoundError`）
2. `re.findall(r"\d+", "a1 b22 c333")` は `['1', '22', '333']`、`re.sub(r"(\w+)@(\w+)", r"\2: \1", "joe@example")` は `example: joe`、`re.split(r"[,;]\s*", "a, b;c")` は `['a', 'b', 'c']`
3. `re.compile("(a")` は「error: missing ), unterminated subpattern at position 0」
4. `re.match(r"(?:ab)*", "ab" * 5000).end()` は `10000`

## 決定

1. **読み取りは `re/_parser.py` の写し**（`lib/re-core.js` の `parsePattern`）。構文・エラーの文面と位置・グループの幅（後読みの幅の検査）・1 文字の選択肢を文字の集合にまとめること・置き換えの文字列の読み方（`parseTemplate`）を同じにする
2. **照合は続き（continuation）を渡すバックトラック**（`compileSeq`）。試す順は `_sre` と同じ：貪欲は多い方から、最短は少ない方から、強欲とアトミックは最初に成功した所で確定。繰り返しの 1 回が空に合ったら、それ以上繰り返さない。`finditer`・`sub`・`split` は、空に合った次の照合で同じ位置の空を認めない（`_sre` の `must_advance`）。1 文字の物などの繰り返しは、回数を先に数えて深い再帰にしない
3. **`\d`・`\w`・`\s` は str の Unicode の意味**（`\p{Nd}`、`[\p{L}\p{N}_]`、`str.isspace()` と同じ文字）。`re.ASCII` なら ASCII だけ
4. **Pattern・Match は組み込みのクラスのインスタンス**（`moduleName` は `re`）。属性は CPython と同じ名前で、画面ではインスタンスの属性として見える。照合の関数は画面の写しに入れない（`WeakMap`）。Match のグループの位置は属性 `regs` から読む（画面の写しの repr でも使えるように）。`re.error` はモジュールの例外（`MODULE_EXCEPTIONS`）で、属性は ADR-040 の `pyAttrs` で写す

## 結果

- CPython との比較テスト（出力・英語の文面、`semantics_` は変数の状態の変化まで）が、上の 4 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない（Pattern・Match は組み込みのクラスのインスタンスとして、`module: "re"` 付きの形で入る）
