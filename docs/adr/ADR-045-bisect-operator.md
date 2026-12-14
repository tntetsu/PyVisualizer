# ADR-045: bisect と operator

- ステータス: 採用（2026-12-14。田中さん「A1,A2,B3をこのセッションで片づけて，他は今はやらない（「まだ対応していません」扱いにする）ことにします」）
- 日付: 2026-12-14
- 関係：[ADR-013](ADR-013-more-modules.md)（モジュール）、[ADR-022](ADR-022-itertools-functools-typing.md)（呼べる物）

## 背景

`import bisect`・`import operator` は「ModuleNotFoundError」だった。二分探索（`bisect_left`・`insort`）と、`sorted(rows, key=itemgetter(1))`・`reduce(operator.mul, xs)` は開発でよく使う。2026-12-14 の優先順位の A2（Known Limitations の一覧になかったもの）。

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| `bisect`：`bisect_left`・`bisect_right`・`bisect`・`insort_left`・`insort_right`・`insort`（`lo`・`hi`・`key=`）。`operator`：`itemgetter`・`attrgetter`（`"a.b"` も）・`methodcaller`、演算子の関数（`add`・`sub`・`mul`・`truediv`・`floordiv`・`mod`・`pow`・`neg`・`pos`・`abs`・`invert`・`and_`・`or_`・`xor`・`lshift`・`rshift`・`concat`・`eq`・`ne`・`lt`・`le`・`gt`・`ge`・`not_`・`truth`・`is_`・`is_not`・`contains`・`getitem`・`countOf`・`indexOf`・`index`） | `operator` の書き換えの関数（`setitem`・`delitem`・`iadd` など）、`matmul` |

CPython 3.12 と同じにするもの：`bisect` の比べ方（`<` だけ。`key` は列の要素に当て、`insort` は `key(x)` で探して `x` を入れる）と回数、リストでない列への `insort` は `a.insert(i, x)` を呼ぶ（tuple なら AttributeError）。`itemgetter` などの repr（`operator.itemgetter(1)`）と引数の数のエラー（`itemgetter expected 1 argument, got 2`）。演算子の関数は、式の演算子と同じく自作のクラスの特殊メソッドを呼ぶ。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-045 例1〜3）。3 件とも、入れる前のコード（`613ce25` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_bisect_operator.py`・`error_bisect_lo.py`・`error_itemgetter_args.py`。

1. `scores = [10, 20, 20, 30]` のとき、`bisect_left(scores, 20)` は `1`、`bisect_right(scores, 20)` は `3`、`insort(scores, 25)` の後は `[10, 20, 20, 25, 30]`
2. `sorted(rows, key=itemgetter(1))` は 2 番目の要素の順に並ぶ。`sorted(people, key=attrgetter("age"))` は属性 `age` の順
3. `reduce(operator.mul, range(1, 6))` は `120`

## 決定

1. **`lib/bisect.js`・`lib/operator.js`**。演算子の関数は評価器の `binop`・`compare`・`unaryOp`（`UnaryExpression` の評価を関数にして export した）・`getItem` を使う
2. **`itemgetter`・`attrgetter`・`methodcaller` は「呼べる物」**（`pyCallG` を持つ値。functools の partial と同じ形）。値は repr の写しでトレースに入る

## 結果

- CPython との比較テスト（出力・英語の文面、`semantics_` は変数の状態の変化まで）が、上の 3 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない
