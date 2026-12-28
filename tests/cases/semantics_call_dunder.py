from functools import partial, lru_cache, reduce
from collections import defaultdict
class Adder:
    def __init__(self, n):
        self.n = n
    def __call__(self, x, *rest, k=0, **kw):
        return self.n + x + sum(rest) + k + len(kw)
class Sub(Adder):
    pass
class Over(Adder):
    def __call__(self, x):
        return super().__call__(x) * 10
a = Adder(3)
print(a(4), a(1, 2, 3, k=5, z=1), Sub(10)(1), Over(2)(5))
print(callable(a), callable(Sub(1)), callable(Adder), callable(3), callable(object()))
class Neg:
    def __call__(self, x):
        return -x
print(sorted([3, 1, 2], key=Neg()), list(map(Neg(), [1, 2])), max([1, 5, 2], key=Neg()))
print(list(filter(Neg(), [0, 1, 2])), partial(a, 1)(2), a.__call__(1), Adder.__call__(a, 9))
class Zero:
    def __call__(self):
        return 0
d = defaultdict(Zero())
d["a"] += 1
print(dict(d))
print(lru_cache(maxsize=None)(Neg())(5), reduce(a, [1, 2, 3]))
class CountCalls:
    def __init__(self, f):
        self.f = f
        self.count = 0
    def __call__(self, *args, **kwargs):
        self.count += 1
        return self.f(*args, **kwargs)
@CountCalls
def fib(n):
    return n if n < 2 else fib(n - 1) + fib(n - 2)
print(fib(10), fib.count)
class St:
    @staticmethod
    def __call__(x):
        return x * 2
    @classmethod
    def make(cls):
        return cls()
print(St.make()(4))
class Cls:
    @classmethod
    def __call__(cls, x):
        return cls.__name__, x
print(Cls()(1))
class Outer:
    __call__ = Neg()
print(Outer()(3))
class No:
    pass
n = No()
n.__call__ = lambda *args: 1
print(callable(n))
for f in (lambda: n(), lambda: a(), lambda: Zero()(1), lambda: a(1, x=2), lambda: No()()):
    try:
        f()
    except TypeError as e:
        print(type(e).__name__)
class Blocked:
    __call__ = None
print(callable(Blocked()))
try:
    Blocked()()
except TypeError as e:
    print(type(e).__name__)
class Gen:
    def __call__(self, n):
        for i in range(n):
            yield i
print(list(Gen()(3)))
class Deep:
    def __call__(self, n):
        return 0 if n == 0 else 1 + self(n - 1)
print(Deep()(60))
print(list(iter(Zero(), 0)))
