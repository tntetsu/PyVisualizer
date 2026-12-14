# ADR-022: itertools・functools・typing — 遅延のイテレーター、呼べる物、型の値

- ステータス: 採用（2026-12-13。田中さん「typing・itertools・functools を進めてください」。範囲と見せ方はこの ADR のまま実装した）
- 日付: 2026-12-13
- 関係：[ADR-013](ADR-013-more-modules.md)（モジュールの置き場 `lib/`）・[ADR-015](ADR-015-evaluator-trampoline.md)（駆動役）・[ADR-016](ADR-016-write-tracking.md)（書き込みの追跡）・[ADR-018](ADR-018-generators-as-flows.md)（値を取り出すたびに進めるイテレーター）・[ADR-020](ADR-020-async-await-asyncio.md)（値の写し `pySnapshot`）・[ADR-006](ADR-006-classes-and-exceptions.md)（`sorted` の比べる順）

## 背景

`import itertools`・`functools`・`typing` が `ModuleNotFoundError` だった。3 つとも開発でよく使う（`itertools` の組み合わせ・`groupby`、`functools` の `lru_cache`・`partial`・`reduce`、型注釈と `typing`）。田中さんの方針（2026-12-12）どおり、授業で使うかに関わらず、開発でよく・ときどき使うものを対象にする。`from __future__ import annotations`（開発のコードの先頭によくある）も `ModuleNotFoundError` だった。

型注釈は前から評価せずに読み飛ばしていた（`def f(x: int) -> list[int]` は動く）。一方、注釈の外で型を値として使う形（`Vector = list[float]`・`int | None`）は `TypeError` だった。

## 対象の範囲

| モジュール | 入れるもの | まだ入れないもの |
|---|---|---|
| `itertools` | `count`・`cycle`・`repeat`・`accumulate`・`batched`・`chain`（`chain.from_iterable`）・`compress`・`dropwhile`・`takewhile`・`filterfalse`・`groupby`・`islice`・`pairwise`・`starmap`・`zip_longest`・`product`・`permutations`・`combinations`・`combinations_with_replacement` | `tee`（→ [ADR-028](ADR-028-itertools-tee.md) で入れた） |
| `functools` | `reduce`・`partial`・`lru_cache`（`cache_info`・`cache_clear`・`__wrapped__`）・`cache`・`wraps`・`total_ordering`・`cmp_to_key` | `cached_property`（→ [ADR-026](ADR-026-cached-property.md) で入れた）・`singledispatch`（→ [ADR-030](ADR-030-singledispatch.md) で入れた）・`partialmethod` |
| `typing` | `Any`・`Optional`・`Union`・`List`・`Dict`・`Set`・`Tuple`・`Callable`・`Iterable`・`Iterator`・`Sequence`・`Mapping` など、`Literal`・`Final`・`ClassVar`・`Annotated`、`TypeVar`・`Generic`・`Protocol`・`TypedDict`・`NewType`・`cast`・`overload`・`final`・`TYPE_CHECKING`。組み込みの `list[int]`・`int \| None` | `NamedTuple`（「まだ対応していません」で止める）、`isinstance` に typing の型を渡す形、`get_type_hints`・`__annotations__` |
| `__future__` | `annotations`（型注釈は評価しないので、何もしない） | |

★ `NamedTuple`（と `collections.namedtuple`）は開発でときどき使うが、tuple の派生の値（添字・分割代入・属性の名前）を値の表現（ADR-002）に足す必要があるので、別の段にする。→ [ADR-023](ADR-023-namedtuple.md) で入れた（2026-12-13）

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-022 例1〜3）。3 件とも、入れる前のコード（`88d52f1` のエンジン）で失敗することを確かめた。CPython との比較は `tests/cases/semantics_itertools.py`・`semantics_functools.py`・`semantics_typing.py`・`output_functools_cmp_to_key.py` と、例外で終わる 5 本（`error_functools_reduce_empty.py`・`error_itertools_islice_negative.py`・`error_total_ordering_no_root.py`・`error_typing_list_call.py`・`error_type_not_subscriptable.py`）。

1. `print(list(combinations("abc", 2)))` は `[('a', 'b'), ('a', 'c'), ('b', 'c')]`、`[(k, len(list(g))) for k, g in groupby("aaabcc")]` は `[('a', 3), ('b', 1), ('c', 2)]`（以前は `ModuleNotFoundError`）
2. `@lru_cache(maxsize=None)` を付けた `fib(30)` は `832040` で、トレースに出る `fib` のフレームは 31 個（キャッシュに当たった呼び出しは関数を呼ばないので、ステップ実行でも中に入らない。付けなければ 269 万個を超える）
3. `Vector = list[float]` と `Optional[float]` を表示すると `list[float] typing.Optional[float]`、変数のビューでは `Vector` が `list[float]`。`def mean(xs: Vector) -> Optional[float]:` の注釈は評価しない

## 決定

1. **itertools は、値を取り出すたびに 1 つ進めるイテレーター**（組み込みの `map`・`zip` と同じ `PyIterator`。ADR-018）。渡した関数は値を取り出す時に呼ぶ。呼ぶ順・入力を読む量（`islice` が読み飛ばす数、`groupby` で外側を進めると前のグループが空になること）は CPython の C の実装と同じにした。`product`・`permutations`・`combinations` は CPython と同じく作った時に入力を全部読み、位置の辞書順に組を出す。repr は `<itertools.chain object>`（アドレスは書かない。ADR-006 のインスタンスと同じ）。`count`・`repeat` は CPython と同じく `count(3)`・`repeat('a', 3)` で、トレースにはその時の repr の写しを残す（イテレーターは参照のまま写るので、写しがないと、後で進んだ値が前の時点にも見える）
2. **lru_cache・partial は「呼べる物」**（`pyCallG` を持つ値）。評価器は、呼ばれたら呼び出しを任せる。中の関数は駆動役の上で呼ぶ（`yield h.call(…)`）ので、`lru_cache` で包んだ再帰も、ふつうの再帰と同じく CPython と同じ深さ（998 で動き、999 で `RecursionError`）まで動く。キャッシュは辞書（ADR-017 の `__hash__`・`__eq__` も使う）で、上限を超えたら最も古く使った物を捨てる。メソッドに付けた `lru_cache` は、インスタンスに結び付ける（CPython の `__get__`）
3. **total_ordering・cmp_to_key・wraps は CPython の functools.py と同じ組み立て**：`total_ordering` は、書いてある比べるメソッドから残りを作り、`self == other` を呼ぶ順まで同じ。`wraps` は `__name__`・`__wrapped__`・repr の名前を写すが、トレースのフレームの名前は中の関数の名前のまま（CPython のコードの名前と同じ）
4. **typing の型は 1 つの形（`PyTypeExpr`）の値**で、repr は CPython 3.12 と同じ（`typing.List[int]`・`typing.Optional[int]`・`typing.Union[int, str, NoneType]`・`typing.Callable[[int], str]`・`list[int]`・`int | None`・`~T`・`__main__.UserId`）。評価器は、添字・`|`・呼び出し・基底クラス（`class Stack(Generic[T])` は `Generic` を基底にする）を、この値に任せる。`Stack[int]()` は CPython と同じくインスタンスに `__orig_class__` を付ける。`TypedDict` のクラスを呼ぶと、ただの `dict` を作る。実行時の型の検査はしない（CPython と同じ）
5. **型注釈は今までどおり評価しない**：CPython は関数を定義した時に注釈を評価するが、PyVisualizer は読み飛ばす。違いが見えるのは、注釈に定義していない名前を書いたとき（CPython は `NameError`、PyVisualizer は動く）だけで、`from __future__ import annotations` を書いた CPython と同じ振る舞い
6. **値の見せ方**：typing の型・`lru_cache` で包んだ関数・`partial`・`count` は、変数のビューでは中を見せずに repr で書く（asyncio の値と同じ `pySnapshot` の写し。ADR-020）。`lru_cache` のキャッシュの中身は見せない
7. **ついでに足したもの**：クラスの `__mro__`（`Generic`・`Protocol` を基底にしたクラスの確かめに使う）、組み込みの関数の属性（`chain.from_iterable`）

## 結果

- CPython との比較テスト（出力・英語の文面・変数の状態の変化）が、上の 9 本で一致する。`cmp_to_key` は、`sorted` が比べる関数を呼ぶ順が CPython と違う（ADR-006）ので、出力だけを比べる
- typing の型に添字・呼び出しができないとき（`typing.Any[int]`・`Optional[int]()`・`T()` など）と、`partial` にない属性の文面は、英語表示で CPython と比べる（`tests/messages-en.test.js`。`print(e)` の日本語は CPython と比べられないため）
- CPython と文面が違う所（`tests/value-model.test.js`）：itertools の引数の数の誤りは、組み込み関数と同じ文面にする（CPython は関数ごとに文面が違う）。組み込みの型に対応しない typing の型（`Iterable()`・`Deque()` など）は呼び出せない（CPython は抽象クラスのエラーにするか、`collections.deque` などを作る）
- 比べる道具（`tests/line-state.test.js`）は、`typing.Any` を変数として数えない（CPython 3.12 の `Any` はクラスなので、CPython 側の道具がクラスとして数えない）
- 画面：ビュー・サンプルは変わらない（test:dom で確かめる）
- まだ対応していないもの：上の表の「まだ入れないもの」
