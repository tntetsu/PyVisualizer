# ADR-043: 書式化の __format__・日付の書式・書式指定を受け付けない値

- ステータス: 採用（2026-12-14。田中さん「「開発でよく・ときどき使うもの」の片づけをお願いします」）
- 日付: 2026-12-14
- 関係：[ADR-011](ADR-011-common-beginner-features.md)（書式指定）、[ADR-042](ADR-042-fstring-nested-spec.md)（f 文字列の入れ子の書式指定。そのテストを書くときに見つけた）

## 背景

書式化（f 文字列・`format()`・`str.format()`）に、CPython と違うところがあった。

- 自作のクラスの `__format__` を呼ばず、黙って `str()` にしていた（金額・単位などの書式を自分で決めるクラスは、開発でときどき書く）
- `f"{d:%Y/%m/%d}"`（日付の書式）が「NotImplemented」で止まった（日付を文字列にする書き方として開発でよく使う）
- `None`・リスト・`__format__` のないインスタンスに書式指定を付けても、`str()` を揃えて通していた（CPython は `TypeError: unsupported format string passed to NoneType.__format__`）。黙って違う結果になる
- 書式のエラーの英語の文面が CPython と違った（`Unknown format code 'd' for object of type 'float'` が `the format 'd' can only be used with integers` など）。`z`（丸めて 0 になった負の数の符号を落とす。3.11〜）を受け付けなかった

田中さんの方針（2026-12-12）どおり、開発でよく・ときどき使うものとして対象にする。

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| `__format__` を持つインスタンスは、書式指定が空でも `__format__` を呼ぶ（戻りが文字列でなければ `TypeError: __format__ must return a str, not int`）。`date`・`datetime` の `__format__`（書式指定を `strftime` の書式に、空なら `str()`）。数・文字列・列挙型のメンバーでない値に書式指定を付けると `TypeError`。書式のエラーの種類・文面・検査の順を CPython 3.12 と同じに。`z` の指定。小数の `#`（`format(1e20, "#")` は `1.e+20`） | `datetime.time`（エンジンにまだない） |

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-043 例1〜4）。4 件とも、入れる前のコード（`fd3aa93` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_format_dunder.py`・`error_format_unsupported.py`・`error_format_dunder_not_str.py` と、`tests/format.test.js`（値 × 書式指定の組み合わせを、エラーの種類と英語の文面まで比べるようにした）。

1. `__format__` で `spec == "yen"` のとき `"1,234,567円"` を返すクラス `Money` の `m` は、`print(f"{m:yen}")` で `1,234,567円`（以前は `__format__` を呼ばず、エラー）
2. `d = datetime.date(2026, 12, 14)` のとき、`print(f"{d:%Y/%m/%d}")` は `2026/12/14`（以前は NotImplemented）
3. `result = None` のとき、`print(f"[{result:>8}]")` は「TypeError: unsupported format string passed to NoneType.__format__」（以前は `[None    ]`）
4. `print(f"{1.5:d}")` は「ValueError: Unknown format code 'd' for object of type 'float'」

## 決定

1. **`formatValue` の初めで、インスタンスのクラスに `__format__` があれば呼ぶ**（IntEnum・StrEnum の `__format__` も同じ道を通る）。`__format__` は利用者の関数としてトレースにフレームを作る（`__str__` と同じく、ホストのスタックで呼ぶ）
2. **`__format__` がなく、数・文字列・列挙型のメンバーでもない値は、書式指定が空なら `str()`、空でなければ `TypeError`**（CPython の `object.__format__`）。型の名前は CPython と同じく、C で書かれた型にはモジュールの名前を付ける（`datetime.timedelta`・`re.Pattern`・`collections.deque`）
3. **書式指定の検査は CPython と同じ順**：形 → 桁区切りと型（`Cannot specify ',' with 's'.`）→ 型と値（`Unknown format code`）→ 文字列の符号・`z`・`#`・`=`／整数の精度・`z`・`c` の符号と `#`

## 結果

- CPython との比較テスト（出力・英語の文面、`semantics_` は変数の状態の変化まで）が、上の 3 本で一致する。`tests/format.test.js` は値 22 × 書式指定 65 の組み合わせで一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない。`__format__` を持つ自作のクラスの値を書式化すると、トレースに `__format__` のフレームが出る
