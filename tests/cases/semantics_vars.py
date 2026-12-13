# vars(obj)：インスタンスの __dict__。書き換えるとインスタンスに届く（ADR-027）
from dataclasses import dataclass


class Point:
    def __init__(self, x, y):
        self.x = x
        self.y = y


p = Point(1, 2)
print(vars(p), vars(p) is p.__dict__)
d = vars(p)
d["z"] = 3
print(p.z, sorted(d))
p.x = 10
del p.y
print(d, p.__dict__)
p.__dict__.update({"y": 20, "w": 0})
print(p.y, p.w)
d.pop("w")
print(hasattr(p, "w"), len(vars(p)))
d.clear()
print(vars(p), hasattr(p, "x"))


class Config:
    def __init__(self, **options):
        self.__dict__.update(options)


c = Config(debug=True, level=3)
print(c.debug, c.level, vars(c))
print({k: v for k, v in vars(c).items() if v is not True})
for name, value in vars(c).items():
    setattr(c, name, str(value))
print(vars(c))


@dataclass
class User:
    name: str
    age: int


u = User("ann", 20)
print(vars(u))
u.__dict__["age"] = 21
print(u)
try:
    vars(3)
except TypeError as e:
    print(type(e).__name__)
