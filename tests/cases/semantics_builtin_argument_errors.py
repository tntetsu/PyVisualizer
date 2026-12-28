import copy
import datetime
import random
import statistics
from collections import deque


def kind(action):
    try:
        return action()
    except Exception as e:
        return type(e).__name__


print(kind(lambda: "abc".find("a", "x")))
print(kind(lambda: [1, 2].index(1, "x")))
print(kind(lambda: int(base=16)))
print(kind(lambda: int(12, 16)))
print(kind(lambda: [1, 2].index(5)))
print(kind(lambda: (1, 2).index(5)))
print(kind(lambda: deque([1, 2]).index(5)))
print(kind(lambda: ValueError("x", code=1)))
print(kind(lambda: [1, 2].insert(1)))
print(kind(lambda: random.randint(1)))
print(kind(lambda: random.randint(1, 2, 3)))
print(kind(lambda: random.randint()))
print(kind(lambda: random.randrange(1, 2, 3, 4)))
print(kind(lambda: statistics.mean()))
print(kind(lambda: copy.copy(1, 2)))
print(kind(lambda: datetime.datetime.strptime("2026")))
