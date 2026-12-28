# 自作のクラスの演算の特殊メソッド：複合代入・ビット演算・~・変換・divmod・reversed・右側の優先（ADR-052）
import math


class Money:
    def __init__(self, yen):
        self.yen = yen

    def __iadd__(self, other):
        self.yen += other
        return self

    def __isub__(self, other):
        return NotImplemented

    def __sub__(self, other):
        return Money(self.yen - other)

    def __imul__(self, other):
        return "replaced"

    def __repr__(self):
        return f"Money({self.yen})"


a = Money(100)
b = a
a += 50
print(a, b, a is b)
a -= 30
print(a, b, a is b)
b *= 2
print(b)


class Bits:
    def __init__(self, n):
        self.n = n

    def __and__(self, o):
        return ("and", self.n, getattr(o, "n", o))

    def __or__(self, o):
        return ("or", self.n, getattr(o, "n", o))

    def __xor__(self, o):
        return ("xor", self.n, getattr(o, "n", o))

    def __lshift__(self, o):
        return ("lshift", self.n, o)

    def __rshift__(self, o):
        return ("rshift", self.n, o)

    def __ror__(self, o):
        return ("ror", self.n, o)

    def __rrshift__(self, o):
        return ("rrshift", self.n, o)

    def __invert__(self):
        return Bits(~self.n)

    def __ior__(self, o):
        self.n |= o
        return self


x = Bits(6)
print(x & 3, x | Bits(1), x ^ 5, x << 2, x >> 1)
print(8 | x, [1] >> x, (~x).n)
x |= 9
print(x.n)
try:
    print(3 & x)
except TypeError as e:
    print(type(e).__name__)


class Num:
    def __init__(self, v):
        self.v = v

    def __int__(self):
        return int(self.v)

    def __float__(self):
        return float(self.v)

    def __index__(self):
        return int(self.v)

    def __round__(self, n=None):
        return ("round", n)

    def __trunc__(self):
        return "trunc"

    def __floor__(self):
        return "floor"

    def __ceil__(self):
        return "ceil"

    def __divmod__(self, o):
        return ("divmod", o)

    def __rdivmod__(self, o):
        return ("rdivmod", o)


n = Num(2)
xs = [10, 20, 30, 40]
print(int(n), float(n), xs[n], xs[n:], xs[:n], list(range(n)), bin(n), hex(n))
print(round(n), round(n, 1), round(n, None), math.trunc(n), math.floor(n), math.ceil(n))
print(divmod(n, 3), divmod(3, n), math.sqrt(n), math.gcd(n, 6), "abc".center(Num(7)) + "|")
xs[n] = 99
del xs[Num(0)]
print(xs)


class OnlyIndex:
    def __index__(self):
        return 5


print(int(OnlyIndex()), float(OnlyIndex()), math.floor(OnlyIndex()), oct(OnlyIndex()))


class Seq:
    def __init__(self, items):
        self.items = items

    def __reversed__(self):
        for i in range(len(self.items) - 1, -1, -1):
            yield self.items[i]


print(list(reversed(Seq([1, 2, 3]))))


class Base:
    def __add__(self, o):
        return "Base.add"

    def __radd__(self, o):
        return "Base.radd"


class Sub(Base):
    def __radd__(self, o):
        return "Sub.radd"


class Plain(Base):
    pass


print(Base() + Sub(), Base() + Plain(), Sub() + Base(), 1 + Sub())


class Same:
    def __add__(self, o):
        return NotImplemented

    def __radd__(self, o):
        return "radd"


try:
    print(Same() + Same())
except TypeError as e:
    print(type(e).__name__)
print(3 + Same())
