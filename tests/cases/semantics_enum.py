# enum（ADR-021）：メンバー・auto・別名・値と名前からの引き当て・for・len・in・match・メンバーの __init__
from enum import Enum, auto, unique


class Planet(Enum):
    MERCURY = (3.303e+23, 2.4397e6)
    EARTH = (5.976e+24, 6.37814e6)

    def __init__(self, mass, radius):
        self.mass = mass
        self.radius = radius

    @property
    def gravity(self):
        return 6.673e-11 * self.mass / (self.radius * self.radius)


for p in Planet:
    print(p, p.name, p.value, round(p.gravity, 2))


class Dir(Enum):
    N = auto()
    E = auto()
    S = 10
    W = auto()
    UP = 1

    def turn(self):
        order = list(Dir)
        return order[(order.index(self) + 1) % len(order)]

    @classmethod
    def first(cls):
        return cls.N


d = Dir.N
for _ in range(5):
    d = d.turn()
    print(d, d.value)
print(Dir.first(), Dir(10), Dir['W'], Dir.W in Dir, 99 in Dir, 10 in Dir)
print(Dir.UP is Dir.N, len(Dir), list(Dir))
print(repr(Dir.E), str(Dir.E), f"{Dir.E}", Dir.E._name_, Dir.E._value_)
print(Dir, type(Dir.N), isinstance(Dir.N, Dir), isinstance(Dir.N, Enum))


def describe(x):
    match x:
        case Dir.N | Dir.S:
            return "vertical"
        case Dir.E:
            return "east"
        case _:
            return "other"


print([describe(x) for x in Dir])
counts = {Dir.N: 0}
counts[Dir.N] += 1
counts[Dir.UP] += 1
print(counts, Dir.N == 1, Dir.N == Dir.UP, Dir.N != Dir.E)
for name, m in Dir.__members__.items():
    print(name, m)
Dir.N.note = "north"
print(Dir.N.note)


@unique
class Coin(Enum):
    HEAD = "h"
    TAIL = "t"


print(Coin("h"), Coin(Coin.TAIL))
tries = [lambda: Dir(3), lambda: Dir["X"], lambda: Dir.N < Dir.E]
for t in tries:
    try:
        t()
    except (ValueError, KeyError, TypeError) as e:
        print(type(e).__name__)
try:
    Dir.N = 5
except AttributeError as e:
    print(type(e).__name__)
try:
    Dir.N.value = 5
except AttributeError as e:
    print(type(e).__name__)
try:
    @unique
    class Bad(Enum):
        A = 1
        B = 1
except ValueError as e:
    print(type(e).__name__)


class Base(Enum):
    def label(self):
        return self.name.title()

    def __str__(self):
        return f"[{self.label()}]"


class Fruit(Base):
    APPLE = "a"
    PEAR = "p"


print(Fruit.APPLE, Fruit("p").label(), [str(f) for f in Fruit])
