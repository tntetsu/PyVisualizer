# dir()：組み込みの値と型・例外・dataclass・抽象基底クラス・列挙型（ADR-036）
from abc import ABC, ABCMeta, abstractmethod
from dataclasses import dataclass, field
from enum import Enum

for value in [1, 2.5, True, "text", [1], (1,), {"a": 1}, {1}, None, range(3)]:
    print(type(value).__name__, dir(value))
print(dir(int) == dir(7), dir(list) == dir([]), dir(str)[-3:])
public = [n for n in dir([]) if not n.startswith("_")]
print(public)
for exc in [BaseException, Exception, ValueError, KeyError, StopIteration, SystemExit, ImportError, NameError, AttributeError, OSError, ExceptionGroup]:
    print(exc.__name__, [n for n in dir(exc) if n not in dir(object())])


class AppError(ValueError):
    def __init__(self, code):
        super().__init__("app")
        self.code = code


err = AppError(3)
print(dir(err))
print(dir(AppError) == dir(err))


@dataclass
class Point:
    x: int
    y: int = 0
    tags: list = field(default_factory=list)

    def norm(self):
        return self.x + self.y


@dataclass(frozen=True, order=True)
class Version:
    major: int


print(dir(Point(1)))
print(dir(Point))
print([n for n in dir(Version) if not n in dir(object())])


class Shape(ABC):
    @abstractmethod
    def area(self):
        pass


class Square(Shape):
    def area(self):
        return 1


class Meta(metaclass=ABCMeta):
    pass


print(dir(Shape))
print(dir(Square()))
print(dir(Meta))


class Color(Enum):
    RED = 1
    GREEN = 2
    CRIMSON = 1
    BLUE = 3

    def describe(self):
        return self.name.lower()

    @property
    def warm(self):
        return self is Color.RED


print(dir(Color))
print(dir(Color.RED))
print(dir(Color.CRIMSON) == dir(Color.GREEN))
