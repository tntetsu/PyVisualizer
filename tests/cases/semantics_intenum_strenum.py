# IntEnum・StrEnum：メンバーは int・str として振る舞う（ADR-024）
from enum import IntEnum, StrEnum, auto


class Priority(IntEnum):
    LOW = 1
    MID = 2
    HIGH = 3


class Color(StrEnum):
    RED = auto()
    GREEN = "g"
    DARK_BLUE = auto()


h = Priority.HIGH
print(repr(h), str(h), f"{h}", h, format(h, "03d"), "%d %s %r" % (h, h, h), [h], {h: 1})
print(h == 3, h + 1, h * 2, -h, h // 2, h > Priority.LOW, h < 5, sorted([3, Priority.LOW, 2]), max(Priority), sum(Priority))
print(int(h), float(h), bool(h), abs(-h), divmod(h, 2), h & 1, h << 1, round(h), hex(h))
print(hash(h) == hash(3), {3: "x"}[h], ["a", "b", "c", "d"][h], list(range(h)), isinstance(h, int), type(h), h.value, h.name)
print(Priority(2), Priority(3) is h, 2 in Priority, Priority.MID in [2], h in {3})

r = Color.RED
print(repr(r), str(r), f"{r}", r, [r], r == "red", r + "!", r.upper(), len(r), "e" in r, isinstance(r, str))
print("-".join([r, Color.GREEN]), {"red": 1}[r], hash(r) == hash("red"), r.split("e"), r.replace("r", "R"), r[0], r * 2)
print(Color("g"), list(Color), r < "s", sorted([Color.GREEN, "a", r]), f"{r:>5}|", Color.DARK_BLUE.value, list(r))

tasks = {Priority.LOW: [], Priority.HIGH: []}
for level in [3, 1, 3]:
    tasks[level].append(level * 10)
total = 0
for p in Priority:
    total += p
    if p >= Priority.MID:
        print("urgent", p.name, p)
print(tasks, total)


class Mode(StrEnum):
    READ = "r"
    WRITE = "w"

    def describe(self):
        return f"{self.name}:{self}"


mode = Mode("w")
print(mode.describe(), mode.upper(), mode == Mode.WRITE)
