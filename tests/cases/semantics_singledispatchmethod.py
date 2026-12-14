# functools.singledispatchmethod（ADR-033）
from functools import singledispatchmethod


class Fmt:
    def __init__(self, prefix):
        self.prefix = prefix

    @singledispatchmethod
    def show(self, x):
        return f"{self.prefix}? {x}"

    @show.register
    def _(self, x: int):
        return f"{self.prefix}int {x}"

    @show.register(list)
    @show.register(tuple)
    def _(self, x):
        return f"{self.prefix}seq {len(x)}"


f = Fmt("> ")
print(f.show(1), f.show([1, 2]), f.show((3,)), f.show("s"), f.show(True))
print(Fmt.show(f, 1), f.show.__name__, type(f.show).__name__)


class Sub(Fmt):
    @Fmt.show.register
    def _(self, x: str):
        return "str " + self.prefix + x


print(Sub("sub ").show("a"), f.show("b"), Sub("").show(2.5))
print(hasattr(f.show, "register"), hasattr(f.show, "missing"))
