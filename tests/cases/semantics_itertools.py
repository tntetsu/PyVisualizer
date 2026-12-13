# itertools（ADR-022）：値を取り出すたびに進み、渡した関数を呼ぶ順まで CPython と同じ
import itertools
from itertools import count, cycle, repeat, islice, chain, groupby

c = count(5)
print(next(c), next(c), repr(c))
print(list(islice(count(1, 2), 4)), list(islice(count(0.5, 0.25), 3)))
print(list(islice(cycle("ab"), 5)), list(repeat("x", 3)), repr(repeat(1)))
print(list(itertools.accumulate([1, 2, 3, 4])), list(itertools.accumulate([3, 1, 4], max)))
print(list(itertools.accumulate([1, 2, 3], lambda a, b: a * b, initial=10)))
print(list(itertools.batched("abcdefg", 3)))
print(list(chain([1, 2], "ab", (3,))), list(chain.from_iterable([[1], [2, 3]])))
print(list(itertools.compress("abcdef", [1, 0, 1, 0, 1, 1])))
print(list(itertools.dropwhile(lambda x: x < 3, [1, 2, 3, 1])), list(itertools.takewhile(lambda x: x < 3, [1, 2, 3, 1])))
print(list(itertools.filterfalse(lambda x: x % 2, range(6))), list(itertools.filterfalse(None, [0, 1, "", "a"])))
for key, grp in groupby("aaabccaa"):
    print(key, list(grp))
words = ["apple", "avocado", "banana", "blueberry", "cherry"]
print([(k, len(list(g))) for k, g in groupby(words, key=lambda w: w[0])])
groups = groupby([1, 1, 2, 3, 3])
k1, g1 = next(groups)
k2, g2 = next(groups)
print(k1, list(g1), k2, list(g2))
data = iter(range(10))
print(list(islice(data, 0, 5, 3)), next(data))
print(list(islice("abcdef", 3)), list(islice("abcdef", 2, None)), list(islice("abc", 1, 1)))
print(list(itertools.pairwise("abcd")), list(itertools.pairwise([1])))
print(list(itertools.starmap(pow, [(2, 3), (3, 2)])))
print(list(itertools.zip_longest("ab", [1, 2, 3], fillvalue="-")), list(itertools.zip_longest()))
print(list(itertools.product("ab", [0, 1])), len(list(itertools.product(range(3), repeat=2))))
print(list(itertools.product("ab", repeat=0)))
print(list(itertools.permutations("abc", 2)), len(list(itertools.permutations(range(4)))))
print(list(itertools.combinations("abcd", 2)), list(itertools.combinations("abc", 5)))
print(list(itertools.combinations_with_replacement("abc", 2)))


def noisy(x):
    print("call", x)
    return x < 2


lazy = filter(noisy, range(4))
tw = itertools.takewhile(noisy, range(4))
print("made")
print(next(tw), next(tw), list(tw))

total = 0
for a, b in itertools.product(range(3), range(3)):
    if a < b:
        total += a * b
print(total)
