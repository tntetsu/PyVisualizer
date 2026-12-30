# ADR-053: 書式の 0 埋めとそろえ方、title・capitalize・swapcase、sum の初めの値、from __future__ を CPython に合わせる

- ステータス: 採用（2026-12-30。台帳 XR-081。Visualizers-papers の評価（取っておいた課題での測り直し）で見つかった違い）
- 日付: 2026-12-30
- 関係：[ADR-011](ADR-011-common-beginner-features.md)（f 文字列・書式指定）、[ADR-043](ADR-043-format-dunder.md)（書式指定のエラー・`__format__`）、[ADR-022](ADR-022-itertools-functools-typing.md)（`from __future__ import annotations`）、[ADR-052](ADR-052-special-methods.md)（str の関数）

## 背景

本物の CPython と比べて、エラーが出ずに違う答えになるものと、正しいのに止まるものが見つかった（台帳 XR-081）。直す途中で、同じ所の違いをさらに 2 つ見つけた（下の表の「調べて見つけた」）。

| 書き方 | CPython | 直す前 | |
|---|---|---|---|
| `f"{5:>05b}"`・`f"{5:<05d}"`・`format(5, '>05')` | `00101`・`50000`・`00005` | 0 でなく空白で埋める | 台帳 |
| `f"{5:=05d}"`・`f"{5:=+5}"` | `00005`・`+   5` | `SyntaxError` | 調べて見つけた |
| `f"{1234:09,}"`・`f"{255:010_b}"`・`f"{1e20:09,}"` | `0,001,234`・`0_1111_1111`・`0,001e+20` | `00001,234`・`01111_1111`・`00001e+20`（埋めた 0 に桁区切りが入らない） | 調べて見つけた |
| `"o’hare".title()`（`’` は U+2019） | `O’Hare` | `O’hare` | 台帳 |
| `'ǆ'.capitalize()`・`'ǆ'.title()`・`'ǅ'.swapcase()` | どれも `ǅ` | どれも `Ǆ` | 台帳 |
| `sum([[1], [2]], [])`・`sum(((1,), (2,)), ())` | `[1, 2]`・`(1, 2)` | `TypeError` | 台帳 |
| `from __future__ import print_function, division` | 何も起きない | `ImportError` | 台帳 |

`from __future__ import print_function` などは、Python 2 と 3 の両方で動くように書いたコードの先頭によくある（評価では、誤ったエラー 10 本のうち 8 本がこれだった）。

## 決定

どれも CPython 3.12 と同じにする。

1. **書式の 0 埋め**：幅の前の `0` は、埋める文字を書いていなければ「0 で埋める」。そろえ方（`<`・`>`・`^`・`=`）を書いても同じ。符号の後ろに埋めるのは、そろえ方を書かないときと `=` のとき（`f"{-5:06d}"` は `-00005`、`f"{-5:>06d}"` は `0000-5`）
2. **0 埋めと桁区切り**：符号の後ろに 0 を埋めるとき（`09,`・`0=9,`）は、埋めた 0 にも桁区切りを入れる。先頭が桁区切りにならないよう、幅を 1 つ超えることがある（`f"{7:04,}"` は `0,007`）
3. **f 文字列の `:=`**：かっこの外の `:=` は、代入式ではなく書式指定の始まり（そろえ方の `=`）。代入式はかっこの中に書く（`f"{(n := 3)}"`）
4. **title・capitalize・swapcase**：CPython と同じ決まりで 1 文字ずつ決める
   - `title`：大文字・小文字のある文字の直後は小文字、それ以外の後は「単語の先頭の形」。アポストロフィ（`'`・`’`）や数字の後は単語の先頭（`"they're".title()` は `They'Re`。CPython の文書にある通りの動き）
   - 「単語の先頭の形」は、大文字と違う文字がある（`ǆ` → `ǅ`、`ß` → `Ss`、`ﬁ` → `Fi`）。CPython 3.12 で違う 135 文字を表にした
   - `Σ` の小文字は、語の終わりなら `ς`、それ以外は `σ`
   - `swapcase`：大文字でも小文字でもない文字（`ǅ`）は、そのまま
5. **sum**：数でないものは、`+` と同じ決まりで順に足す（初めの値にリスト・タプル、`__add__`・`__radd__` のある自作のクラス）。初めの値が文字列なら `TypeError`（CPython と同じ。`''.join()` を使う）。足せないものに当たったときの `TypeError` は、`+` のエラーと同じ文面
6. **`from __future__`**：`division`・`print_function`・`absolute_import`・`unicode_literals`・`generators`・`nested_scopes`・`with_statement`・`generator_stop` を受け付けて、何もしない（Python 3 では、もう決まりになっている）。`annotations` は今までどおり

## 利用者に見える例

**例1**：そろえ方と 0 埋めを両方書く

```python
print(f"{5:>05b}", f"{5:<05d}", format(5, '>05'), f"{-5:06d}")
```

`00101 50000 00005 -00005` と表示される（直す前は、初めの 3 つが空白で埋まった）。

**例2**：書式指定が `=` で始まる

```python
n = 5
print(f"{n:=05d}", f"{n:=+5}")
```

`00005 +   5` と表示される（直す前は SyntaxError）。

**例3**：0 埋めと桁区切り

```python
print(f"{1234:09,}", f"{7:04,}")
```

`0,001,234 0,007` と表示される。

**例4**：title・capitalize・swapcase

```python
print("o’hare".title(), "they're".title(), 'ǆ'.capitalize(), 'ǅ'.swapcase(), 'straße'.title())
```

`O’Hare They'Re ǅ ǅ Straße` と表示される。

**例5**：sum の初めの値

```python
print(sum([[1], [2]], []), sum(((1,), (2,)), ()), sum([1, 2], 10))
print(sum(['a', 'b'], ''))
```

1 行目は `[1, 2] (1, 2) 13`。2 行目は TypeError で止まる：日本語「sum() では文字列を足せません（''.join(並び) を使います）」、英語「sum() can't sum strings [use ''.join(seq) instead]」。

**例6**：`from __future__`

```python
from __future__ import print_function, division
print(7 / 2)
```

`3.5` と表示される（直す前は ImportError）。

## テスト

- 例 1〜6：`tests/adr-examples.test.js`（直す前の 1ec059f のコードで、6 つとも失敗することを確かめた）
- CPython との突き合わせ：`tests/cases/semantics_xr081_format_case_sum.py`・`error_sum_start_str.py`・`error_sum_mixed.py`、`tests/format.test.js` の書式指定の表に 12 個
- title・capitalize・swapcase は、全部の文字（約 111 万字）を 7 つの並べ方で CPython 3.12 と比べた（1 回だけの確認）。違いが残るのは 200 文字で、どれも Unicode の版の差（下）

## 限界

- 大文字・小文字の変換は、動かしているブラウザ・Node の Unicode の版に従う。CPython 3.12 は Unicode 15.0 で、それより後の版で足された文字・対応（`ƛ` の大文字など）は、CPython と違う結果になる
- `from __future__ import barry_as_FLUFL`（`!=` を `<>` に変える冗談）と `braces` は、今までどおり ImportError（CPython は `braces` で SyntaxError）
