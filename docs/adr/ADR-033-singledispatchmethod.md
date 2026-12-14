# ADR-033: functools.singledispatchmethod

- ステータス: 採用（2026-12-14。田中さん「次の候補を順にお願いします」）
- 日付: 2026-12-14
- 関係：[ADR-030](ADR-030-singledispatch.md)（singledispatch。`singledispatchmethod` を後の段にした）・[ADR-012](ADR-012-decorators-with-match.md)（メソッドの取り出し）

## 背景

`from functools import singledispatchmethod` は `ImportError` で止まっていた（ADR-030 で後の段にした）。`singledispatch` のメソッド版で、引数の型ごとに処理を分けるメソッド（`Formatter.show(x)`・`Visitor.visit(node)` など）を書くのに、開発でときどき使う。田中さんの方針（2026-12-12）どおり対象にする。

CPython 3.12 の振る舞い：

- 型で選ぶのは self の次の引数。`@m.register` は self の次の引数の型注釈から型を決める
- インスタンスから引いた `f.show` は、bound method ではなく関数（`<function Fmt.show at ...>`。`register` も持つ）。クラスから引いた `Fmt.show(f, 1)` は、最初の引数（ここでは `f`）の型で選ぶ
- 登録の表は 1 つで、派生クラスの本体で `@Fmt.show.register` と書くと、基底のクラスのインスタンスにも効く
- self だけで呼ぶ（`f.show()`）と `IndexError: tuple index out of range`

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| `@singledispatchmethod`、`@m.register`（self の次の引数の型注釈から）・`@m.register(型)`・重ねた `register`・`m.register(型, 関数)`、インスタンスから・クラスから・派生クラスのインスタンスから呼ぶ形、派生クラスの本体の `@Base.m.register`、`f.m.__name__`。上の CPython 3.12 と同じ振る舞い | `classmethod`・`staticmethod` に重ねる形（`@singledispatchmethod` の下に `@classmethod`。「まだ対応していません」）、`register` の合併型の注釈（ADR-030 と同じく「まだ」） |

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-033 例1〜3）。3 件とも、入れる前のコード（`178b142` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_singledispatchmethod.py` と、例外で終わる `error_singledispatchmethod_no_args.py`。

1. クラス `Fmt` の `@singledispatchmethod` の `show`（`"other"` を返す）に、`@show.register` で `def _(self, x: int)`（`"int"`）、`@show.register(list)` で `"list"` を返す関数を登録すると、`print(f.show(1), f.show([1]), f.show("a"))` は `int list other`（以前は `ImportError`）
2. `class Sub(Base)` の本体で `@Base.show.register` を付けた `def _(self, x: str)`（`"str"`）を書くと、`print(Sub().show("a"), Base().show("b"))` は `str str`
3. `@singledispatchmethod` の下に `@classmethod` を書くと「NotImplemented: singledispatchmethod over classmethod or staticmethod is not supported yet」

画面：`f.show(1)` の呼び出しでは、選ばれた関数（`_`）が self と `1` を受け取ってコールスタックに積まれる（元の `show` の本体には入らない。CPython と同じ）。

## 決定

1. **`singledispatchmethod(f)` は singledispatch の派生（`functools.js` の `PySingleDispatchMethod`）**。登録の表・型の鍵の並び・`register` の受け付けは ADR-030 のものをそのまま使い、型注釈を見る引数の位置だけを 1（self の次）にする（`interpreter.js` の `resolveFirstAnnotation` に位置を渡す）
2. **クラスの属性から取り出すときに、型で選ぶ関数にする**（`builtins.js` の `fromClass` → `bindTo`）。インスタンスから引いたら、呼ばれたときに最初の引数の型で選び、self を前に付けて呼ぶ。クラスから引いたら、self を付けずに最初の引数の型で選ぶ（CPython と同じ）。取り出した値の型の名前は `function`、表示は `<function show>`（エンジンのほかの関数と同じく番地を付けない）
3. `singledispatchmethod` の値そのものを呼ぶと、CPython と同じ `TypeError`（`'singledispatchmethod' object is not callable`）

## 結果

- CPython との比較テスト（出力・英語の文面・変数の状態の変化）が、上の 2 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない（`singledispatchmethod` の値は repr の写しで入る）
