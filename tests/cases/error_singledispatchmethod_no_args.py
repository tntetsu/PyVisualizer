# singledispatchmethod を self だけで呼ぶと IndexError（CPython と同じ。ADR-033）
from functools import singledispatchmethod


class A:
    @singledispatchmethod
    def m(self, x):
        return x


print(A().m(1))
A().m()
