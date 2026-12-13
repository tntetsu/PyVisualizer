# itertools.tee：1 つのイテレーターを、それぞれ先頭から読める n 個に分ける（ADR-028）
from itertools import tee, islice, count


def numbers():
    for k in range(5):
        print("make", k)
        yield k


a, b = tee(numbers())
print(next(a), next(a))
print(list(b))
print(list(a))
x, y, z = tee("abc", 3)
print(list(z), list(y), list(x))
print(tee([1, 2], 0), type(tee([1])[0]).__name__)


def pairwise_diff(values):
    left, right = tee(values)
    next(right, None)
    return [r - l for l, r in zip(left, right)]


print(pairwise_diff([1, 4, 9, 16]))
evens, odds = tee(count())
print(list(islice(evens, 0, 6, 2)), list(islice(odds, 1, 6, 2)))
p, q = tee(iter([1, 2, 3]))
print(sum(p), max(q))
first, rest = tee([10, 20, 30])
print(next(first), list(rest), list(first))
