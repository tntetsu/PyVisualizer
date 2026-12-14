# 書式化の __format__・datetime の書式・書式指定を受け付けない値（ADR-043）
import datetime
from enum import Enum
from dataclasses import dataclass


class Money:
    def __init__(self, amount):
        self.amount = amount

    def __format__(self, spec):
        if spec == "yen":
            return f"{self.amount:,}円"
        return format(self.amount, spec)


m = Money(1234567)
print(f"{m:yen}")
print(f"{m:>12,}")
print(format(m, "yen"))
print("{:yen} / {}".format(m, m))
print(f"[{m}]")
d = datetime.date(2026, 12, 14)
print(f"{d:%Y/%m/%d}")
print(f"{d}")
print(format(d, "%d"))
print("{:%Y年%m月}".format(d))
dt = datetime.datetime(2026, 12, 14, 9, 5, 7)
print(f"{dt:%H:%M:%S}")


class Color(Enum):
    RED = 1


print(f"[{Color.RED:>12}]")


class Plain:
    pass


print(f"[{Plain()}]".startswith("[<__main__.Plain object"))
print(f"[{None}] [{[1, 2]}] [{(1,)}]")
print(f"[{True:>6}] [{3:>4}]")
print(f"[{Color.RED}] [{Color.RED!s:>12}]")
print(f"{-0.0001:z.2f} {-0.0001:.2f} {1e20:#}")
print("{:>8}|{:^8}".format(m, d))
