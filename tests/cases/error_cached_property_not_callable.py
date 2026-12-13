# 呼べない値を cached_property にすると、引いたときに TypeError（ADR-026）
from functools import cached_property


class A:
    size = cached_property(3)


a = A()
print(type(A.size).__name__)
print(a.size)
