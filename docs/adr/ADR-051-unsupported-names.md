# ADR-051: まだ対応していない名前・書き方を、書き間違いと言わない

- ステータス: 採用（2026-12-29。田中さんの依頼「XR-074 の Python の分を進めてください」。台帳 XR-074）
- 日付: 2026-12-29（同じ日に、下に挙げた特殊メソッドの多くを [ADR-052](ADR-052-special-methods.md) で動くようにした。残りは `__del__`・`__getattribute__`・列挙型の `__new__`。例5 のテストは残りのものに替えた）
- 関係：[ADR-007](ADR-007-import-math-and-input.md)（import）、[ADR-010](ADR-010-localized-error-messages.md)（英語の文面）、[ADR-036](ADR-036-dir-builtins.md)（名前の表）、[ADR-049](ADR-049-builtin-arguments.md)（引数を黙って捨てない）

## 背景

正しい Python のプログラムが、PyVisualizer がまだ対応していないために止まったとき、学習者の書き間違いのように表示していた。

- `"abc".encode()` → 「str に encode という属性はありません」、`ascii("a")` → 「'ascii' という名前は定義されていません」、`math.gamma` も同じ
- `import decimal`（標準ライブラリ）と `import mathh`（つづりの間違い）が同じ文面
- `x = 3j` など、まだ対応していない構文が「構文エラー」
- 自作のクラスに書いた `__getattr__`・`__iadd__`・`__int__` などは、断りなしに無視され、違う答えや、書き間違いのようなエラーになる

学習者は、正しいプログラムの中に間違いを探すことになる。

## 決定

### 名前

CPython 3.12 から作った名前の表（`src/engine/known-names.js`。`tests/tools/known_names.py` が作る。手で書かない）で、見つからない名前を引く。

| 場合 | 表示 | 種類 |
|---|---|---|
| Python にある（組み込みの名前、型・クラス・モジュールの属性） | 「… は Python にはありますが、まだ対応していません」 | `NotImplemented` |
| Python にない（表のある型） | 今までどおり（「… という属性はありません」「… は定義されていません」） | `AttributeError`・`NameError` |
| どちらか分からない（名前の表のない型） | 今までの文に「（つづりを確かめてください。まだ対応していないだけかもしれません）」を添える | `AttributeError` |
| `import`：標準ライブラリ | 「Python にはありますが、まだ対応していません」と、import できるモジュールの一覧 | `ModuleNotFoundError` |
| `import`：それ以外 | 「見つかりません。つづりを確かめてください。別に入れて使うライブラリなら、まだ対応していません」と一覧 | `ModuleNotFoundError` |

- 英語の表示にも同じ補足を付ける（`… exists in Python, but it is not supported yet`）
- `NotImplemented` は、今までどおりプログラムの `except` では捕まらない（黙って別の道に進ませない）。**import だけは種類を変えない**。`try: import … except ImportError:` で代わりの処理を書く形が正しく動くようにするため
- `hasattr(x, "encode")` は、まだ対応していない名前でも `True`（本物と同じ答え）。その名前を使った所で止まる

### 構文

- まだ対応していない構文は、「構文エラー」ではなく `NotImplemented: … はまだ対応していません（n行目）` と表示する。インタープリター単体の `error.type` も `'NotImplemented'`。実行の前に止まるのは同じなので、`status` は `'syntax-error'` のまま
- `with … as (a, b):` は読み取りの部品（@lezer/python）が読めない。「引用符が閉じていません」と違う行を指していたのを、未対応と知らせる
- `print "a"`（Python 2 の書き方）は逆に書き間違いなので、CPython と同じく `( )` がないと知らせる

### 自作のクラスの特殊メソッド

まだ呼ばないものは、黙って無視せずに知らせる（「クラス A の特殊メソッド __iadd__ はまだ対応していません」）。

- **使った所で止める**：`__getattr__`（属性が見つからないとき）、`__iadd__` などの複合代入、`__and__`・`__or__`・`__xor__`・`__lshift__`・`__rshift__`（と `__r…__`）、`__invert__`、`__int__`・`__float__`・`__index__`・`__round__`・`__trunc__`・`__floor__`・`__ceil__`、`__reversed__`、`__divmod__`、`__copy__`・`__deepcopy__`、`__class_getitem__`
- **クラスを定義した所で止める**（使った所を見分けられないもの）：`__new__`・`__del__`・`__getattribute__`・`__setattr__`・`__delattr__`・`__init_subclass__`・`__set_name__`・`__get__`・`__set__`・`__delete__`

どれも、対応したら外す。開発でよく使うもの（`__getattr__`・`__iadd__`・`__int__`・`__index__`・`__new__` など）は、次に対応する候補。

### 調べていて見つけた、違う答え・違う説明の直し

- 複合代入 `|=`・`&=`・`-=`・`^=`・`*=`、`a[i] += [...]`、`deque`・`Counter` の複合代入は、その場で書き換える（同じ物を指す別の名前からも見える）。前は新しい物を作って代入していた
- 辞書の `|`・`|=`、`Counter` の `&`・`|` に対応する（前は「組み合わせには使えません」）
- `"%#x"`・`"%.3d"`・`"%+x"` の指定を捨てない
- 文字列の中に `#` がある行の行継続（`\`）を「予期しないインデント」と言わない
- 閉じていない引用符 `s = 'abc` を見逃さない（前はエラーにならずに動いていた）

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-051 例1〜8。どれも、直す前のコード 329a280 で失敗することを確かめた）。CPython との比較は `tests/cases/semantics_inplace_ops.py`・`semantics_percent_int.py`。

1. `"abc".encode()` は「str.encode は Python にはありますが、まだ対応していません」。`"abc".uper()` は今までどおり「str に uper という属性はありません」
2. `ascii("a")` は「組み込みの ascii は Python にはありますが、…」。`asci("a")` は「定義されていません」。`hasattr("a", "encode")` は `True`
3. `import decimal` は「Python にはありますが、…」、`import mathh` は「見つかりません。つづりを確かめてください。…」。`try: from math import gamma` ／ `except ImportError:` は `except` に進む
4. `x = 3j` は「複素数 はまだ対応していません」。「構文エラー」とは表示されない
5. `__del__` を書いたクラスは、定義した所で「クラス A の特殊メソッド __del__ はまだ対応していません」（はじめは `__iadd__` の例だった。ADR-052 で対応した）
6. `map(str, []).foo` は「map に foo という属性はありません（つづりを確かめてください。まだ対応していないだけかもしれません）」
7. `print "a"` は「print の後に ( ) がありません」、`s = 'abc` は「文字列の引用符が閉じていません」
8. `b = a` のあと `a |= {2}` とすると、`b` にも 2 が入る

## 結果

- 対応するモジュールを足したら、`tests/tools/known_names.py` の `MODULES` に足して表を作り直す（足し忘れは `tests/value-model.test.js` が見つける）
- 標準ライブラリの 498 ファイルを読ませて、正しいコードを書き間違いと言うものは 0 件（前は 6 件）
- CPython の `import` の文面に一致しない（英語の文面は、`No module named '…'` の後に補足を足した形）
