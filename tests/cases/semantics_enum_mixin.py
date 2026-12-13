# class C(str, Enum)・class N(int, Enum)：値として振る舞い、str() は C.RED（ADR-029）
from enum import Enum, auto


class Color(str, Enum):
    RED = "red"
    GREEN = "g"


class Level(int, Enum):
    LOW = 1
    HIGH = "3"


r = Color.RED
print(r, repr(r), f"{r}", format(r), "%s %r" % (r, r), str(r), format(r, ">8"))
print(r == "red", r.upper(), Color("g"), [r], {r: 1}, r + "!", len(r), "-".join(Color), "red" in Color.__members__)
print(sorted(["b", r]), isinstance(r, str), isinstance(r, Color), r.value, r.name)
h = Level.HIGH
print(h, repr(h), h + 1, h < 5, isinstance(h, int), h.value, "%d" % h, f"{h:>4}", ["a", "b", "c", "d"][h])
print(type(h).__mro__)
print({Level.LOW: "x"}[1], Level(3), max(Level))


class Mode(str, Enum):
    READ = auto()


print(repr(Mode.READ))
