# ジェネレーター式は 1 つずつ計算する（ADR-018）


def show(x):
    print("calc", x)
    return x * 10


g = (show(x) for x in [1, 2, 3])
print("made")
print(next(g))
print("between")
for v in g:
    print("got", v)
print(sum(x * x for x in range(5)))
print(any(show(x) > 10 for x in [1, 2, 3]))
print(list(x for x in "abc" if x != "b"))
pairs = list((x, y) for x in range(2) for y in "ab")
print(pairs)
data = [1, 2]
lazy = (d * 2 for d in data)
data.append(3)
print(list(lazy))
m = map(show, [4, 5])
print("map made")
print(next(m))
z = zip([1, 2], "xy")
print(list(z), list(z))
e = enumerate("pq", 1)
print(next(e), list(e))
print(max((len(w), w) for w in ["aa", "b", "ccc"]))
