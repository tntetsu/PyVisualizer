# ADR-050: `__call__` を持つクラスのインスタンスを、関数のように呼ぶ

- ステータス: 採用（2026-12-28。田中さんの依頼「どこまで扱うかと、ステップ実行・呼び出しのビューでの見せ方を、先に ADR で決める」。台帳 XR-075）
- 日付: 2026-12-28
- 関係：[ADR-006](ADR-006-classes-and-exceptions.md)（クラスと特殊メソッド）、[ADR-015](ADR-015-evaluator-trampoline.md)（駆動役）、[ADR-049](ADR-049-builtin-arguments.md)（引数）

## 背景

`class Adder: def __call__(self, x): …` のインスタンス `add` を `add(3)` と呼ぶと、「関数ではないので呼び出せません」で止まっていた。状態を持つ関数・デコレーターのクラス・`sorted` の `key` などで、開発でときどき使う。

## 決定

### 扱う範囲

1. **`x(…)` の `x` がインスタンスなら、そのクラスから `__call__` を探して呼ぶ**。継承した `__call__`、`super().__call__(…)`、`*args`・`**kwargs`、`staticmethod`・`classmethod` の `__call__`、別の呼べる物を入れた `__call__ = …`、ジェネレーターや `async def` の `__call__` も同じ手順で動く
2. **インスタンスの属性に入れた `__call__` は見ない**（`obj.__call__ = f` としても `obj()` は TypeError。CPython と同じ）
3. **`callable(x)` は、クラスに `__call__` があれば `True`**
4. **関数を受け取る所は、どこでも同じように使える**：`map`・`filter`・`sorted`・`min`・`max` の `key`、`functools` の `reduce`・`partial`・`lru_cache`、`defaultdict`、`iter(関数, 終わりの値)`、`threading.Thread(target=…)`、`@` のデコレーター。呼べるかどうかの判断は 1 か所（`isCallable`）にまとめる
5. **扱わないもの**：メタクラスの `__call__`（クラスを呼ぶときの動きを変える。メタクラスは今は扱わない）

### 見せ方

1. **`__call__` のメソッドの呼び出しとして見せる**。呼び出しのスタック・呼び出しの木・実行トレースでの名前は `__call__` で、引数の最初は `self`。`__init__` などのメソッドと同じ見え方にする。新しい表示は作らない
2. **`add(3)` の行から `__call__` の本体へ、普通の関数と同じように 1 段入る**。間に余分な段は作らない（ステップの数も、呼び出しの深さの上限も `add.__call__(3)` と同じ）
3. 変数の欄の `add` は、今までどおりインスタンスとして書く（`Adder{n: 10}`）。関数の印は付けない

名前を `add(…)` や `Adder.__call__` にする案は採らなかった。本物の Python のエラーの記録（トレースバック）に出る名前は `__call__` で、`__init__` だけ違う書き方になるのも避けたい。

## 利用者に見える例

テストは `tests/adr-examples.test.js`（ADR-050 例1〜4）。例1・例2 は、入れる前のコード（`e161c82` のエンジン）で失敗することを確かめた（例3・例4 は変わらないことの守り）。CPython との比較は `tests/cases/semantics_call_dunder.py`・`error_call_dunder_args.py`。

```python
class Counter:
    def __init__(self, step):
        self.step = step
        self.total = 0

    def __call__(self, n):
        self.total += self.step * n
        return self.total


c = Counter(2)
print(c(3))
```

1. `c(3)` は 6 を表示する。ステップ実行では `print(c(3))` の行から 7 行目に入り、呼び出しのスタックに `__call__`（`self` と `n = 3`）が積まれる
2. `sorted([3, 1, 2], key=c)` でも、要素ごとに `__call__` の本体に入る
3. `callable(c)` は `True`。`__call__` のないクラスのインスタンスは `False`
4. `__call__` のないインスタンスを呼ぶと、今までどおり「関数ではないので呼び出せません」

## 結果

- サンプルの画面は変わらない（test:dom で確かめる）
- `sorted` の `key` のように、組み込みの関数から続けて呼ばれた呼び出しは、呼び出しの木では 1 つの箱にまとまる。`__call__` に限らず、普通の関数でも前から同じ（画面は JSVisualizer と共有している。今回は変えない。台帳 XR-076）
