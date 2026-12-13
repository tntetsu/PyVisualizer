# functools（ADR-022）：lru_cache に当たった呼び出しは関数を呼ばない。total_ordering が呼ぶ順まで CPython と同じ
import functools
from functools import reduce, partial, lru_cache, cache, wraps, total_ordering

print(reduce(lambda a, b: a + b, [1, 2, 3, 4]), reduce(lambda a, b: a * b, [], 1), reduce(max, [3, 9, 2]))


def power(base, exp):
    return base ** exp


square = partial(power, exp=2)
cube = partial(power, exp=3)
print(square(5), cube(2), square.func is power, square.args, square.keywords)
add3 = partial(lambda a, b, c: a + b + c, 1, 2)
print(add3(10), callable(square))

calls = []


@lru_cache(maxsize=None)
def fib(n):
    calls.append(n)
    if n < 2:
        return n
    return fib(n - 1) + fib(n - 2)


print(fib(20), len(calls), fib.cache_info())
print(fib(10), len(calls), fib.cache_info().hits)
fib.cache_clear()
print(fib.cache_info(), fib.__name__)


@cache
def slow_square(x):
    print("compute", x)
    return x * x


print(slow_square(4), slow_square(4), slow_square(5))


@lru_cache(maxsize=2)
def ident(x):
    print("miss", x)
    return x


for v in [1, 2, 1, 3, 2, 1]:
    ident(v)
print(ident.cache_info())


@lru_cache
def deep(n):
    return 0 if n == 0 else deep(n - 1) + 1


print(deep(400))


def logged(func):
    @wraps(func)
    def wrapper(*args):
        print("calling", func.__name__)
        return func(*args)
    return wrapper


@logged
def greet(name):
    """Say hello."""
    return "hi " + name


print(greet("ann"), greet.__name__, greet.__wrapped__("bob"))


@total_ordering
class Version:
    def __init__(self, major, minor):
        self.major = major
        self.minor = minor

    def __eq__(self, other):
        print("eq")
        return (self.major, self.minor) == (other.major, other.minor)

    def __lt__(self, other):
        print("lt")
        return (self.major, self.minor) < (other.major, other.minor)


a = Version(1, 2)
b = Version(1, 3)
print(a <= b)
print(a >= b)
print(a > b)
print(b >= b)
print(max([a, b]).minor, sorted([b, a])[0].minor)


class Account:
    def __init__(self, owner):
        self.owner = owner

    @lru_cache(maxsize=None)
    def badge(self, prefix):
        print("make badge")
        return prefix + self.owner


acc = Account("zoe")
print(acc.badge("#"), acc.badge("#"))
