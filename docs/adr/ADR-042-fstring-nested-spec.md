# ADR-042: f 文字列の入れ子の書式指定

- ステータス: 採用（2026-12-14。田中さん「「開発でよく・ときどき使うもの」の片づけをお願いします」）
- 日付: 2026-12-14
- 関係：[ADR-011](ADR-011-common-beginner-features.md)（f 文字列の書式指定）

## 背景

`f"{x:{w}}"` のように、書式指定の中に `{式}` を書く形は「SyntaxError: nested format specifications in f-strings is not supported yet」で止まっていた。表の列の幅を計算してそろえる（`f"{name:<{width}}"`）・桁数を変数で決める（`f"{x:.{digits}f}"`）書き方は、開発でときどき使う。田中さんの方針（2026-12-12）どおり対象にする。

CPython 3.12（比べる相手）の振る舞い：

- 書式指定の中の `{式}` は、ふつうの置き換えの欄と同じく `format(値, '')` の文字列になり、地の文字とつないで書式指定になる。中の欄にも `!r` と書式指定・さらに入れ子が書ける（`f"{x:{w!r:>3}}"`・`f"{x:{w:{v}}}"`）
- 評価の順は、値 → 書式指定の中の式 → 変換（`!r`・`!s`）→ 書式化（3.12 の `FORMAT_VALUE` は変換と書式化を一緒に行う）

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| 上の CPython 3.12 の振る舞いすべて（`f"{x=:{w}}"` も） | ― |

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-042 例1〜3）。3 件とも、入れる前のコード（`09505f2` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_fstring_nested_spec.py`（幅・精度・揃え・`!r`・`=`・2 段の入れ子・表・評価の順）と `error_fstring_nested_spec.py`。

1. `width = 8`・`digits = 2` のとき、`print(f"[{3.14159:{width}.{digits}f}]")` は `[    3.14]`（以前は SyntaxError）
2. 名前の長さの最大を `w` に入れて `print(f"{name:<{w}} | {price:>6,}")` とすると、名前の列がそろう
3. `print(f"{42:>{width}.2d}")` は「ValueError: Precision not allowed in integer format specifier」

## 決定

1. **書式指定に置き換えの欄があるときだけ、書式指定を TemplateLiteral のノードにする**（`parse.js` の `formatPieces`。f 文字列の本体と同じ関数で組み立てる）。なければ今までどおり文字列で持つ。書式指定の地の文字はエスケープを読まない（前からの扱い）
2. **評価器は、値の後・変換の前に書式指定を作る**（`interpreter.js` の `TemplateLiteral`）。入れ子の欄の式はふつうの式としてトレースに出る

## 結果

- CPython との比較テスト（出力・英語の文面、`semantics_` は変数の状態の変化まで）が、上の 2 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない。AST の `formatSpecs` の要素は、入れ子のときだけ文字列ではなく TemplateLiteral（AST は約束した API ではない）

## あわせて直したもの

括弧のないジェネレーター式の受け手が組のとき（`sum(v for k, v in d.items())`）、受け手のカンマで引数を分けてしまい、読み取りが止まらなかった（ブラウザが固まる）。括弧のないジェネレーター式は CPython と同じく引数がそれだけのときに書けるものとして読み、ほかの引数と並べたら「SyntaxError: Generator expression must be parenthesized」にした（`tests/cases/semantics_genexp_tuple_target.py`・`tests/parse.test.js`）。
