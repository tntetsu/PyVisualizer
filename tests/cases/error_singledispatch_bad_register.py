# register に型でないものを渡すと TypeError（ADR-030）
from functools import singledispatch


@singledispatch
def show(x):
    return x


def plain(x):
    return x


show.register(5, plain)
