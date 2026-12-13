# abc（ADR-021）：抽象メソッドが残っているとインスタンスを作れない。実装すれば作れる。... の本体
from abc import ABC, ABCMeta, abstractmethod


class Animal(ABC):
    def __init__(self, name):
        self.name = name

    @abstractmethod
    def sound(self):
        raise NotImplementedError

    def speak(self):
        return f"{self.name}: {self.sound()}"


class Dog(Animal):
    def sound(self):
        return "woof"


class Puppy(Dog):
    def sound(self):
        return super().sound() + "!"


for a in [Dog("rex"), Puppy("bit")]:
    print(a.speak())
print(isinstance(Puppy("x"), Animal), issubclass(Dog, ABC))


class Shape(metaclass=ABCMeta):
    @property
    @abstractmethod
    def area(self): ...

    @classmethod
    @abstractmethod
    def unit(cls): ...

    @staticmethod
    @abstractmethod
    def kind(): ...


class Half(Shape):
    @property
    def area(self):
        return 1


class Square(Half):
    @classmethod
    def unit(cls):
        return cls.__name__

    @staticmethod
    def kind():
        return "square"


s = Square()
print(s.area, s.unit(), Square.kind())
x = ...
print(x, type(x).__name__, ... is Ellipsis)
for cls in [Animal, Shape, Half]:
    try:
        cls()
    except TypeError as e:
        print(type(e).__name__)
ABC()
