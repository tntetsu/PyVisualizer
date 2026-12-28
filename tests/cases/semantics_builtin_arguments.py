import random
import sys

print("a\nb\r\nc".splitlines(True))
print("a\nb\r\nc".splitlines(keepends=True))
print("a\nb\r\nc".splitlines())
print("aXbXc".replace("X", "-", 1), "aXb".replace("X", "-", -1), "ab".replace("", "."))
print("banana".find("a", 2), "banana".find("a", 2, 3), "banana".find("a", -1))
print("banana".rfind("a", 0, 4), "banana".rindex("n", 0, 4), "banana".index("a", 2))
print("banana".count("a", 2), "banana".count("an", 0, 4), "banana".count(""))
print("banana".startswith("na", 2), "banana".endswith("na", 0, 4), "banana".startswith(("x", "ba")))
print([1, 2, 1, 3].index(1, 1), (1, 2, 1).index(1, 1, 3), [5, 6, 5].index(5, -2))
print(min([], default=0), max([], default="none"), max([3, 1], default=0))
print(min("bb", "a", key=len), max([1, -5], key=abs))
print(list(zip([1, 2], "ab", strict=True)))
values = iter([3, 2, 1, 0, 5])


def next_value():
    return next(values)


print(list(iter(next_value, 0)))
print("a", "b", sep="", end="!\n", file=sys.stdout)
print("x", "y", sep=None, end=None, flush=True)
print(int("ff", 16), int("0b101", 0), int("z", base=36))
print(sum([1, 2], start=10), sorted([1, 3, 2], reverse=True))
print(list(enumerate("ab", start=5)))
random.seed(3)
first = random.choices([1, 2, 3], weights=[1, 2, 3], k=4)
random.seed(3)
print(first == random.choices([1, 2, 3], cum_weights=[1, 3, 6], k=4))
print("ab".center(6, "*"), "ab".ljust(4, "."), "ab".rjust(4), "7".zfill(3))
print("xxaxx".strip("x"), "xxaxx".lstrip("x"), "xxaxx".rstrip("x"), " a ".strip(None))
print({"a": 1}.get("b", 2), {"a": 1}.pop("b", None), {}.setdefault("k", 1))
