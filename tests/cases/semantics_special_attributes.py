# 自作のクラスの属性とクラス作りの特殊メソッド（ADR-052）
from dataclasses import dataclass


class Plain:
    def __init__(self):
        super().__init__()
        self.x = 1


print(Plain().x)


class Lazy:
    def __init__(self):
        self.real = 1

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return f"<{name}>"

    @property
    def broken(self):
        raise AttributeError("inner")


z = Lazy()
print(z.real, z.foo, z.broken, hasattr(z, "bar"), hasattr(z, "_bar"), getattr(z, "_x", "default"))
try:
    z._y
except AttributeError as e:
    print(e)


class Proxy:
    def __init__(self, target):
        object.__setattr__(self, "target", target)

    def __getattr__(self, name):
        return getattr(self.target, name)

    def __setattr__(self, name, value):
        setattr(self.target, name, value)


t = Plain()
w = Proxy(t)
w.x = 5
w.x += 1
print(t.x, w.x, sorted(w.__dict__))


class Checked:
    def __setattr__(self, name, value):
        if name == "age" and value < 0:
            raise ValueError("negative")
        super().__setattr__(name, value)

    def __delattr__(self, name):
        print("del", name)
        super().__delattr__(name)


c = Checked()
c.age = 3
try:
    c.age = -1
except ValueError as e:
    print(e)
setattr(c, "name", "a")
print(c.age, c.name)
del c.name
print(hasattr(c, "name"))


class Single:
    made = None

    def __new__(cls, *args):
        if cls.made is None:
            cls.made = super().__new__(cls)
        return cls.made

    def __init__(self, *args):
        self.args = args


s1 = Single(1)
s2 = Single(2, 3)
print(s1 is s2, s1.args)


class Other:
    def __new__(cls, n):
        return n * 2

    def __init__(self, n):
        print("never")


print(Other(4))


class NoInit:
    def __new__(cls, v):
        self = object.__new__(cls)
        self.v = v
        return self


class NoInitSub(NoInit):
    pass


print(NoInit(7).v, type(NoInitSub(8)).__name__, NoInitSub(9).v)


class Plugin:
    registry = []

    def __init_subclass__(cls, /, tag=None, **kwargs):
        super().__init_subclass__(**kwargs)
        cls.tag = tag
        Plugin.registry.append(cls.__name__)


class A(Plugin, tag="a"):
    pass


class B(A):
    pass


print(Plugin.registry, A.tag, B.tag)


class Typed:
    def __init__(self, kind):
        self.kind = kind

    def __set_name__(self, owner, name):
        print("set_name", owner.__name__, name)
        self.name = name

    def __get__(self, obj, owner=None):
        if obj is None:
            return self
        return obj.__dict__[self.name]

    def __set__(self, obj, value):
        if not isinstance(value, self.kind):
            raise TypeError(f"{self.name}: {type(value).__name__}")
        obj.__dict__[self.name] = value


class Person:
    name = Typed(str)
    age = Typed(int)

    def __init__(self, name, age):
        self.name = name
        self.age = age


p = Person("Ann", 20)
p.age += 1
print(p.name, p.age, Person.age.kind is int)
try:
    p.age = "x"
except TypeError as e:
    print(e)


class Once:
    def __get__(self, obj, owner):
        return "computed" if obj else owner.__name__


class Holder:
    value = Once()


h = Holder()
print(h.value, Holder.value)
h.value = 3
print(h.value)


class Box:
    def __class_getitem__(cls, item):
        return f"{cls.__name__}[{item.__name__}]"


print(Box[int])


@dataclass
class Point:
    x: int

    def __setattr__(self, name, value):
        super().__setattr__(name, value * 2)


print(Point(4))


class Eq:
    def __eq__(self, o):
        return super().__eq__(o)


e1 = Eq()
print(e1 == e1, e1 == Eq())


class Different:
    def __init__(self, n):
        self.n = n


class Maker:
    def __new__(cls, n):
        return Different(n + 1)

    def __init__(self, n):
        self.n = "never"


m = Maker(1)
print(type(m).__name__, m.n)


class Upper:
    def __get__(self, obj, owner=None):
        return obj.__dict__["word"].upper()

    def __set__(self, obj, value):
        obj.__dict__["word"] = value


class Text:
    word = Upper()


x = Text()
x.word = "abc"
print(x.word, x.__dict__["word"])
