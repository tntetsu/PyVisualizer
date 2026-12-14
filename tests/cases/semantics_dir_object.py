# dir(obj)：自作のクラス・そのインスタンス・モジュールの属性の名前（ADR-035）
import math


class Animal:
    kind = "animal"

    def __init__(self, name):
        self.name = name

    def speak(self):
        return "..."

    @property
    def label(self):
        return self.kind + ":" + self.name

    @staticmethod
    def create(name):
        return Animal(name)


class Dog(Animal):
    legs: int = 4

    def speak(self):
        return "woof"


pet = Dog("Pochi")
print(dir(Animal))
print(dir(pet))
public = [n for n in dir(pet) if not n.startswith("_")]
print(public)
pet.age = 3
print("age" in dir(pet), "age" in dir(Dog))
del pet.age
print("age" in dir(pet))
setattr(pet, "color", "white")
print([n for n in dir(pet) if not n.startswith("_")])
print(dir(Dog) == sorted(dir(Dog)), len(dir(object())) <= len(dir(Animal)))


class Box:
    def __init__(self):
        self.size = 1

    def __dir__(self):
        return ["size", "open", "close"]


print(dir(Box()), "size" in dir(Box))
print("sqrt" in dir(math), "pi" in dir(math), "nothing" in dir(math))
