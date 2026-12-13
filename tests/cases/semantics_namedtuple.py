# 名前付きタプル（collections.namedtuple・typing.NamedTuple。ADR-023）
from collections import namedtuple
from typing import NamedTuple

Point = namedtuple("Point", "x y")
p = Point(3, 4)
q = Point(y=1, x=2)
print(p, q, p.x + q.y, p[0], p[-1], len(p))
x, y = p
print(x, y, p == (3, 4), p < q, (3, 4) in [p], sorted([p, q]))
print(p._fields, Point._fields, p._asdict(), p._replace(y=10), Point._make([5, 6]))
print(type(p), type(p).__name__, isinstance(p, tuple), isinstance(p, Point), Point.__mro__, Point.__bases__)
print(p + (5,), p[::-1], p.count(3), p.index(4), max(p), hash(p) == hash((3, 4)))
seen = {p: "first"}
print(seen[Point(3, 4)], seen[(3, 4)], str(p), repr(q), f"{p}")

Card = namedtuple("Card", ["rank", "suit"], defaults=["S"])
c = Card(1)
print(c, Card(2, "H"), Card._field_defaults)
Pair = namedtuple("Pair", "a, b")
print(Pair(1, 2), namedtuple("Empty", "")())


class Employee(NamedTuple):
    name: str
    dept: str = "dev"
    level: int = 1

    def title(self):
        return f"{self.name} ({self.dept}/{self.level})"

    @property
    def senior(self):
        return self.level >= 3


e = Employee("ann", level=3)
print(e, e.title(), e.senior, e.name, Employee._fields, Employee._field_defaults)
print(Employee.__mro__, e._replace(dept="ops"), e._asdict())


class Money(NamedTuple):
    amount: int
    currency: str

    def __repr__(self):
        return f"{self.amount} {self.currency}"

    def __str__(self):
        return f"{self.currency}{self.amount}"


m = Money(5, "$")
print(m, repr(m), [m], str(m))

Vec = NamedTuple("Vec", [("dx", int), ("dy", int)])
v = Vec(1, 2)
print(v, v.dx, Vec._fields)


def describe(shape):
    match shape:
        case Point(x=0, y=0):
            return "origin"
        case Point(x, 0):
            return f"on x axis at {x}"
        case Employee(name=n, level=lv) if lv > 2:
            return f"senior {n}"
        case (a, b):
            return f"pair {a} {b}"
    return "other"


print(describe(Point(0, 0)), describe(Point(7, 0)), describe(e), describe((1, 2)), describe(Point(1, 1)))

totals = {}
for emp in [Employee("bo"), Employee("cy", "ops"), Employee("di", "ops", 2)]:
    totals[emp.dept] = totals.get(emp.dept, 0) + emp.level
print(totals)


class Pos(namedtuple("Pos", "x y")):
    __slots__ = ()

    def norm(self):
        return abs(self.x) + abs(self.y)

    def __str__(self):
        return f"<{self.x},{self.y}>"


pos = Pos(3, -4)
print(pos, repr(pos), pos.norm(), Pos.__mro__[1], pos._replace(x=0))
