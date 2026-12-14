# functools.singledispatch：最初の引数の型で、呼ぶ関数を選ぶ（ADR-030）
from functools import singledispatch


@singledispatch
def describe(x):
    return f"other {x!r}"


@describe.register
def _(x: int):
    return f"int {x}"


@describe.register(str)
def _(x):
    return f"str {x}"


@describe.register(list)
@describe.register(tuple)
def _(x):
    return f"seq {len(x)}"


def as_float(x):
    return "float"


describe.register(float, as_float)
print(describe(1), describe("a"), describe([1, 2]), describe((1,)), describe(1.5), describe(None), describe(True))


class Shape:
    pass


class Circle(Shape):
    def __init__(self, r):
        self.r = r


@describe.register
def _(s: Shape):
    return "shape " + type(s).__name__


@describe.register(type(None))
def _(x):
    return "none"


print(describe(Circle(2)), describe(Shape()), describe(None))
print(describe.dispatch(bool).__name__, describe.dispatch(Circle) is describe.dispatch(Shape), describe.__name__)
print(sorted(t.__name__ for t in describe.registry))


@singledispatch
def area(shape):
    raise NotImplementedError(type(shape).__name__)


@area.register
def _(c: Circle):
    return 3 * c.r * c.r


print(area(Circle(1)))
try:
    area(Shape())
except NotImplementedError as e:
    print("not implemented:", e)
