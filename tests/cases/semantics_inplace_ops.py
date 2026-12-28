# 複合代入：リスト・deque・集合・辞書・Counter はその場で書き換わる（同じ物を指す別の名前からも見える。ADR-051）
from collections import Counter, defaultdict, deque

a = [1, 2]
b = a
a *= 2
print(b, a is b)
a *= True
a += a
print(b)
a *= 0
print(b, a is b)
q = deque([1, 2], 3)
r = q
q += [3, 4]
print(r, q is r)
s = {1, 2, 3}
t = s
s |= {4}
print(t)
s &= {1, 2, 4}
print(t)
s -= {1}
print(t)
s ^= {2, 9}
print(sorted(t), s is t)
f = frozenset([1])
g = f
f |= {2}
print(g, sorted(f), f is g)
d = {"a": 1}
e = d
d |= {"b": 2, "a": 3}
print(e, d is e)
d |= [("c", 4)]
print(e)
print(d | {"z": 0}, {"z": 0} | d)
dd = defaultdict(list, {"k": [1]})
m = dd | {"x": [2]}
print(m["new"], m)
c = Counter("aab")
k = c
c += Counter("bc")
print(sorted(k.items()), c is k)
c -= Counter("a")
print(sorted(k.items()))
print(sorted((Counter("aab") & Counter("abb")).items()), sorted((Counter("aab") | Counter("abb")).items()))
c &= Counter("ab")
print(sorted(k.items()))
c |= Counter("zz")
print(sorted(k.items()))
grid = [[1], [2]]
row = grid[0]
grid[0] += [5]
grid[1] *= 2
print(row, grid)


class Box:
    def __init__(self):
        self.items = {1}


box = Box()
items = box.items
box.items |= {7}
print(items)
n = 5
n *= 2
w = "ab"
w *= 2
u = (1,)
v = u
u += (2,)
print(n, w, u, v)
for left, right in [({"a": 1}, [1]), ({1}, [1]), ([1], "x")]:
    try:
        print(left - right)
    except TypeError as err:
        print("TypeError")
try:
    s |= [1]
except TypeError:
    print("TypeError")
try:
    a *= 1.5
except TypeError:
    print("TypeError")
