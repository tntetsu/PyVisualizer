# 特殊メソッド・str・dict・math の誤りの文面（ADR-052）
import math
from dataclasses import dataclass
class Bad:
    def __int__(self):
        return "1"
    def __float__(self):
        return 1
    def __index__(self):
        return 1.5
class N:
    def __new__(cls, a):
        return super().__new__(cls, a)
class P:
    pass
class I:
    def __init__(self):
        super().__init__(1)
class D:
    def __set__(self, o, v):
        pass
class DD:
    def __delete__(self, o):
        pass
class H:
    d = D()
    dd = DD()
class Raises:
    @property
    def x(self):
        raise ValueError("v")
    def __getattr__(self, n):
        return n
@dataclass
class DC:
    a: int = 1
    def __getattr__(self, n):
        return 9
def a1():
    h = H()
    del h.d
def a2():
    h = H()
    h.dd = 1
def a3():
    p = P()
    del p.zz
def a4():
    p = P()
    p += 1
fs = [lambda: int(Bad()), lambda: float(Bad()), lambda: [1][Bad()], lambda: N(1), I, a1, a2, a3, a4, lambda: Raises().x, lambda: divmod(P(), 2), lambda: divmod(2, P()),
 lambda: P() & 1, lambda: 1 | P(), lambda: ~P(), lambda: str.upper(), lambda: str.upper(1), lambda: str.upper("a", 2), lambda: str.maketrans("ab", "c"), lambda: str.maketrans("ab"), lambda: str.maketrans({"ab": 1}), lambda: str.maketrans(1, "a"), lambda: str.maketrans("a", 1), lambda: str.maketrans("a", "b", 1), lambda: str.maketrans({1.5: 1}), lambda: "a".translate({97: 1.5}), lambda: "a".translate({97: -1}), lambda: {}.popitem(), lambda: math.dist([1], [1, 2]), lambda: math.prod(3), lambda: math.lcm(1.5), lambda: math.fmod(1, 0), lambda: math.fmod(1), lambda: dict.fromkeys(), lambda: dict.fromkeys(3), lambda: "a".translate(), lambda: "a".casefold(1), lambda: "a".expandtabs("x"), lambda: "{b}".format_map({"a": 1}), lambda: P[1], lambda: object.__new__(3), lambda: math.sqrt(P()), lambda: round(P()), lambda: math.trunc(P()), lambda: int(P()), lambda: float(P()), lambda: reversed(P()), lambda: DC(2).zz, lambda: DC(2), lambda: P.__new__(P).__class__.__name__, lambda: P.__init__(P()), lambda: P().__eq__(3), lambda: P().__str__()[:5], lambda: list.append([1])]
for i, f in enumerate(fs):
    try:
        print(i, f())
    except Exception as e:
        print(i, type(e).__name__, e)
