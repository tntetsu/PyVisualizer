# singledispatch の関数を引数なしで呼ぶと TypeError（ADR-030）
from functools import singledispatch


@singledispatch
def show(x):
    return x


print(show(1))
print(show())
