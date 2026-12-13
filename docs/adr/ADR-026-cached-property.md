# ADR-026: functools.cached_property

- ステータス: 採用（2026-12-14。田中さん「functools.cached_property を進めてください」。範囲と見せ方はこの ADR のまま実装した）
- 日付: 2026-12-14
- 関係：[ADR-022](ADR-022-itertools-functools-typing.md)（functools。`cached_property` を後の段にした）・[ADR-012](ADR-012-decorators-with-match.md)（`property`）・[ADR-016](ADR-016-write-tracking.md)（書き込みの追跡）

## 背景

`from functools import cached_property` は `ImportError` で止まっていた（ADR-022 で後の段にした）。重い計算の結果を、インスタンスごとに 1 回だけ求めて覚えておく書き方で、開発でときどき使う。田中さんの方針（2026-12-12）どおり対象にする。

`property` と違い、`cached_property` は「データでないデスクリプター」で、初めて引いたときにメソッドを呼び、結果をインスタンスの `__dict__` に同じ名前で入れる。次からはインスタンスの属性が先に見つかるので、メソッドは呼ばれない。

## 対象の範囲

| 入れるもの | まだ入れないもの |
|---|---|
| `@cached_property` をメソッドに付ける書き方、`x = cached_property(f)` の書き方。初めて引いたときだけ呼ぶ、`__dict__` に入る、`del obj.x` で消すと次に引いたとき計算し直す、`obj.x = 値` で上書きできる、メソッドが例外を投げたら何も入らない、継承したクラスでも使える。クラスから引くと `cached_property` の値（`.func` で元の関数） | `__slots__` のクラスとの組み合わせ（`__slots__` がまだない）、`functools.singledispatch`・`partialmethod` |

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-026 例1・2）。2 件とも、入れる前のコード（`4e054d6` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_cached_property.py` と、例外で終わる 2 本（`error_cached_property_raises.py`・`error_cached_property_not_callable.py`）。

1. `@cached_property` を付けた `area`（中で `print("計算")` してから `3 * self.r * self.r` を返す）を `c = Circle(2)` から 2 回 `print(c.area)` すると、出力は `計算`・`12`・`12`（「計算」は 1 回だけ）
2. 同じクラスで、`c.area` を引く前の `c.__dict__` は `{'r': 2}`、引いた後は `{'r': 2, 'area': 12}`。`c.r = 10` の後に `del c.area` してから `c.area` を引くと `300`

画面：初めて引いたところのステップ実行では、`property` と同じくメソッドの本体に入り（コールスタックに 1 段積まれる）、戻るとメモリのビューのインスタンスに `area` の欄が増える。2 回目に引いたところでは本体に入らない。

## 決定

1. **`cached_property(f)` は、`f` を持つ値（`functools.js` の `PyCachedProperty`）を返す**。呼べるかは、引いたときに確かめる（`cached_property(3)` は作れて、引くと `TypeError: 'int' object is not callable`。CPython と同じ）
2. **引き方は `getAttr` が受け持つ**：インスタンスの属性を先に見て（ある値はそのまま返す）、なければクラスの属性を見る。クラスの属性が `cached_property` なら、メソッドを呼び（`property` と同じ `invoke`）、結果を引いた名前でインスタンスの属性に入れて、書き換えを知らせる（`noteHeapWrite`。ADR-016）
3. **代入・`del` は、ふつうのインスタンスの属性と同じ**（データでないデスクリプターなので、特別な扱いはいらない）
4. `type(C.area).__name__` は `cached_property`、`repr` は `<functools.cached_property object>`（ほかのオブジェクトと同じく番地は出さない）

## 結果

- CPython との比較テスト（出力・英語の文面・変数の状態の変化）が、上の 3 本で一致する
- 画面：サンプルは変わらない（test:dom で確かめる）
- ライブラリ：トレースの形・値の JSON の形は変わらない（クラスの属性の `cached_property` は、asyncio の値と同じく repr の写しで入る）
- 気づいたこと（前からある。この ADR では直さない）：`type(partial(f)).__name__` が `functools.partial` になる（CPython は `partial`。→ [ADR-028](ADR-028-itertools-tee.md) で直した）。`vars()` がない（→ [ADR-027](ADR-027-vars-instance-dict.md) で入れた）
