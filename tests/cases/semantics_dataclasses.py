# dataclasses（ADR-021）：作った __init__・__repr__・__eq__、field、__post_init__、継承、frozen・order、asdict・astuple・replace
from dataclasses import dataclass, field, asdict, astuple, replace, fields, is_dataclass


@dataclass
class Item:
    name: str
    price: float = 0.0
    tags: list = field(default_factory=list)
    count: int = field(default=1, repr=False)
    total: float = field(init=False, default=0.0)
    log: list = field(init=False, default_factory=list, compare=False)

    def __post_init__(self):
        self.total = self.price * self.count


@dataclass
class Cart:
    owner: str
    items: list = field(default_factory=list)

    def add(self, it):
        self.items.append(it)


c = Cart("ann")
c.add(Item("pen", 1.5, count=2))
c.add(Item("ink", tags=["blue"]))
print(c)
print(asdict(c))
print(astuple(c.items[0]))
print(replace(c.items[0], name="pencil"))
print(Item("a") == Item("a"), Item("a") == Item("b"), Item("a") == "a")
print([f.name for f in fields(Item)], is_dataclass(c), is_dataclass(Cart), is_dataclass(3))
print(Item.price, Cart("bob") != Cart("bob"))


@dataclass(frozen=True, order=True)
class Point:
    x: int
    y: int = 0


pts = {Point(1, 2), Point(1, 2), Point(0, 5)}
print(len(pts), sorted(pts), Point(1) < Point(1, 1), Point(2) >= Point(1, 9), max(pts))
lookup = {Point(0, 0): "origin"}
print(lookup[Point(0, 0)])


@dataclass()
class Empty:
    pass


print(Empty(), Empty() == Empty())


@dataclass(eq=False, repr=False)
class NoEq:
    v: int


n = NoEq(1)
print(n == NoEq(1), n == n, hash(n) == hash(n))


@dataclass
class Custom:
    a: int

    def __repr__(self):
        return f"<Custom {self.a}>"


print(Custom(3))


@dataclass
class Base:
    a: int
    b: int = 2


@dataclass
class Child(Base):
    c: int = 3
    a: int = 10


print(Child(), Child(1, 2, 3), Child(c=0))
match Child(5):
    case Child(a, b, c):
        print("matched", a, b, c)

tries = [
    lambda: Item(),
    lambda: Item("a", 1, [], 1, 2),
    lambda: Item("a", nope=1),
    lambda: hash(Item("a")),
    lambda: Item("a") < Item("b"),
]
for t in tries:
    try:
        t()
        print("ok")
    except (TypeError, AttributeError) as e:
        print(type(e).__name__)
p = Point(1)
try:
    p.x = 5
except AttributeError as e:
    print(type(e).__name__)
try:
    del p.y
except AttributeError as e:
    print(type(e).__name__)
from dataclasses import field as fld

errs = []
try:
    fld(default=1, default_factory=list)
except ValueError as e:
    errs.append(type(e).__name__)
try:
    @dataclass(order=True, eq=False)
    class Bad1:
        a: int
except ValueError as e:
    errs.append(type(e).__name__)
try:
    @dataclass(order=True)
    class Bad2:
        a: int

        def __lt__(self, other):
            return True
except TypeError as e:
    errs.append(type(e).__name__)
print(errs)


@dataclass(frozen=True)
class FBase:
    a: int


@dataclass(frozen=True)
class FChild(FBase):
    b: int = 0


fc = FChild(1, 2)
print(fc, hash(fc) == hash(FChild(1, 2)))
try:
    fc.b = 3
except AttributeError as e:
    print(type(e).__name__)


@dataclass
class Inventory:
    stock: dict = field(default_factory=dict)
    pairs: tuple = ()


inv = Inventory({"pen": Item("pen", 2.0), 3: [Point(1, 2)]}, (Point(0), 1))
print(asdict(inv))
print(astuple(inv))
