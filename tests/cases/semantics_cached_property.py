# functools.cached_property：初めて引いたときだけ計算し、結果をインスタンスに入れる（ADR-026）
from functools import cached_property


class Circle:
    def __init__(self, r):
        self.r = r
        self.calls = 0

    @cached_property
    def area(self):
        self.calls += 1
        return 3 * self.r * self.r


c = Circle(2)
print("area" in c.__dict__, c.calls)
a1 = c.area
a2 = c.area
print(a1, a2, c.calls, "area" in c.__dict__)
c.r = 10
print(c.area, c.calls)
del c.area
print(c.area, c.calls)
c.area = 0
print(c.area, c.calls)
d = Circle(1)
print(d.area, d.calls, c.area)
print(getattr(d, "area"), hasattr(d, "area"))
print(type(Circle.area).__name__, Circle.area.func.__name__)
print(sorted(d.__dict__))
try:
    Circle.area.nope
except AttributeError as e:
    print(type(e).__name__)
