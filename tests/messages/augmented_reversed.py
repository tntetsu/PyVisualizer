# 複合代入・reversed・int・float・round の誤りの文面（ADR-052）
import enum, collections
class C(enum.Enum):
    A = 1
    B = 2
class S:
    def __len__(self):
        return 2
    def __getitem__(self, i):
        return [5, 6][i]
class It:
    def __iter__(self):
        return iter([1])
s = "a"
t = (1,)
l = [1]
n = 1
d = {}
def f1():
    global s
    s += 1
def f2():
    global t
    t += 1
def f3():
    global l
    l += 1
def f4():
    global n
    n += "a"
def f5():
    global d
    d |= 3
def f6():
    global d
    d += {}
def f7():
    global s
    s -= "a"
def f8():
    global n
    n //= 0
for f in [f1,f2,f3,f4,f5,f6,f7,f8,lambda: list(reversed(C)), lambda: list(reversed(S())), lambda: reversed(It()), lambda: reversed({1}), lambda: list(reversed({"a":1,"b":2})), lambda: list(reversed({"a":1,"b":2}.items())), lambda: list(reversed("ab")), lambda: list(reversed(collections.deque([1,2]))), lambda: reversed(iter([1])), lambda: reversed(3), lambda: int(None), lambda: int([1]), lambda: float(None), lambda: int("x"), lambda: round("a"), lambda: round(None, 1), lambda: list(reversed(collections.Counter("ab"))), lambda: int("5", 7.5), lambda: list(reversed((1, 2))), lambda: list(reversed(range(3)))]:
    try:
        print(f())
    except Exception as e:
        print(type(e).__name__, e)
