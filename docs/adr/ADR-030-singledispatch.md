# ADR-030: functools.singledispatch

- ステータス: 採用（2026-12-14。田中さん「次の候補に挙がっているものを順に進めてください」。範囲と見せ方はこの ADR のまま実装した）
- 日付: 2026-12-14
- 関係：[ADR-022](ADR-022-itertools-functools-typing.md)（functools。`singledispatch` を後の段にした。`lru_cache` と同じ「呼べる物」）・[ADR-011](ADR-011-common-beginner-features.md)（型注釈は評価しない）

## 背景

`from functools import singledispatch` は `ImportError` で止まっていた（ADR-022 で後の段にした）。値の型ごとに処理を分ける関数（JSON への変換・表示・図形の面積など）を、`if isinstance(...)` を並べずに書く方法で、開発でときどき使う。田中さんの方針（2026-12-12）どおり対象にする。

`@f.register` の書き方は、関数の最初の引数の型注釈（`def _(x: int)`）から型を決める。エンジンは型注釈を評価せず読み飛ばしていた（ADR-011）ので、ここに手を入れる。

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| `@singledispatch`、`@f.register`（型注釈の名前 `int`・`Shape`・`shapes.Circle` から）、`@f.register(int)`、`f.register(int, g)`、重ねた `@f.register(list)` `@f.register(tuple)`、`f.dispatch(型)`・`f.registry`・`f.__name__`。自分のクラスは MRO の順に探す（`Circle` は `Shape` の関数）。組み込みの型は `bool` → `int` → `object` の順。`type(None)` も登録できる。引数なしで呼ぶ・型でないものを登録するのは、CPython と同じ `TypeError` | `singledispatchmethod`（→ [ADR-033](ADR-033-singledispatchmethod.md) で入れた）、`register` で `int \| str` のような合併型・`list[int]` の注釈（「まだ対応していません」）、抽象基底クラス（`collections.abc.Sequence` など。モジュールがない） |

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-030 例1〜3）。3 件とも、入れる前のコード（`fd11e90` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_singledispatch.py` と、例外で終わる 2 本（`error_singledispatch_no_args.py`・`error_singledispatch_bad_register.py`）。

1. `@singledispatch` の `show`（`"other"` を返す）に、`@show.register` で `def _(x: int)`（`"int"`）、`@show.register(str)` で `"str"` を返す関数を登録すると、`print(show(1), show("a"), show(1.5), show(True))` は `int str other int`
2. `class Circle(Shape)` があり、`name` に `def _(s: Shape)`（`"shape"`）だけを登録すると、`print(name(Circle()), name(3))` は `shape ?`
3. 型注釈のない関数に `@show.register` を付けると `TypeError: Invalid first argument to `register()`: <function _>. Use either ...`（CPython は関数の repr に番地が入る）

画面：`show(1)` の呼び出しでは、選ばれた関数（`_`）がコールスタックに積まれる（元の `show` の本体には入らない。CPython と同じ）。

## 決定

1. **`singledispatch(f)` は、`lru_cache` と同じ「呼べる物」（`functools.js` の `PySingleDispatch`）**。評価器から呼ばれたら、最初の引数の型の鍵の並び（クラスは MRO、組み込みの型は名前の並び、最後は `object`）の順に、登録した関数を探して呼ぶ（利用者の関数として呼ぶので、トレースにフレームを作る）
2. **組み込みの型は名前で数える**：`type(None)` は呼ぶたびに型の値を作るので、値の同一性ではなく型の名前（`builtin:NoneType`）を鍵にする。`IntEnum` のメンバーは、MRO の `IntEnum` の後に `int` を入れて探す（CPython の MRO と同じ順）
3. **型注釈の文字列を残す**：構文木の引数に、注釈の文字列を見えない欄（`annotationText`）として残し、関数の引数の仕様（`paramSpec`）に写す。型注釈は今までどおり評価しない。`register` のときだけ、関数を定義した所の名前で引く（`interpreter.js` の `resolveFirstAnnotation`。名前とドットでつないだ名前だけ）
4. `type(show).__name__` は `function`、repr は `<function show>`（CPython でも包んだ関数は `function`）

## 結果

- CPython との比較テスト（出力・英語の文面・変数の状態の変化）が、上の 3 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）。構文木の形も変わらない（注釈は見えない欄）
- ライブラリ：トレースの形・値の JSON の形は変わらない（`singledispatch` の値は repr の写しで入る）
- **見つけて直した不具合（前からある）**：辞書のキー・`hash()` に使う「同じ物ごとの番号」を、実行の始めに数だけ 1 に戻していた。前の実行で番号の付いた組み込みのクラス（`object`・例外のクラス・組み込みの関数）が古い番号を持ったまま残り、新しく作ったクラスと同じ番号になって、辞書のキーがぶつかっていた（画面で同じプログラムを 2 回実行すると、`{ValueError: 1, MyErr: 2, object: 3}` の長さが 2 になる）。番号の表も作り直すようにした（`values.js` の `resetObjectKeys`。テストは `tests/value-model.test.js`）
