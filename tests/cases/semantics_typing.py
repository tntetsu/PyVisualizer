# typing（ADR-022）：型注釈は評価しない。型を値として使う所（別名・TypeVar・Generic・Protocol・TypedDict・cast）が CPython と同じ
from __future__ import annotations

from typing import Any, Callable, Dict, Generic, Iterable, List, Optional, Protocol, Tuple, TypedDict, TypeVar, Union, cast
import typing

Vector = list[float]
Matrix = List[List[int]]
Handler = Callable[[str], None]
MaybeInt = int | None
print(Vector, Matrix, Handler, MaybeInt, Optional[str], Union[int, str], Dict[str, Any], Tuple[int, ...])


def scale(v: Vector, k: float) -> Vector:
    return [x * k for x in v]


def first(items: Iterable[int], default: Optional[int] = None) -> Optional[int]:
    for x in items:
        return x
    return default


print(scale([1.0, 2.5], 2), first([]), first([7, 8]))

T = TypeVar("T")


class Stack(Generic[T]):
    def __init__(self) -> None:
        self.items: list[T] = []

    def push(self, item: T) -> None:
        self.items.append(item)

    def pop(self) -> T:
        return self.items.pop()


s = Stack[int]()
s.push(1)
s.push(2)
print(T, Stack[str], s.pop(), s.items, type(s).__name__)


class Greeter(Protocol):
    def greet(self, name: str) -> str: ...


class English:
    def greet(self, name: str) -> str:
        return "Hello, " + name


def welcome(g: Greeter) -> str:
    return g.greet("Ann")


print(welcome(English()), Greeter.__mro__)


class Point(TypedDict):
    x: int
    y: int


p = Point(x=1, y=2)
q = Point({"x": 3, "y": 4})
print(p, q, type(p).__name__, p["x"] + q["y"])

UserId = typing.NewType("UserId", int)
uid = UserId(42)
print(UserId, uid, cast(str, 3), typing.TYPE_CHECKING)
count: int = 0
names: List[str] = []
names.append("a")
count += len(names)
print(count, names, list[int]((1, 2)))


# 型の引数の表示（CPython 3.12 と同じ。添字・呼び出しができないときの文面は tests/messages-en.test.js）
print(List["Foo"], list["Foo"], list[1], typing.Literal["a", None, int])
