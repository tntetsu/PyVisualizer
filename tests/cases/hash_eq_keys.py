# 利用者の __hash__・__eq__ を持つインスタンスを dict・set のキーにする（ADR-017）
class Point:
    def __init__(self, x, y):
        self.x = x
        self.y = y

    def __eq__(self, other):
        return isinstance(other, Point) and self.x == other.x and self.y == other.y

    def __hash__(self):
        return hash((self.x, self.y))


class Same:
    def __init__(self, k):
        self.k = k

    def __eq__(self, other):
        return self.k == other.k

    def __hash__(self):
        return 1


class Plain:
    pass


d = {Point(1, 2): "a"}
d[Point(1, 2)] = "b"
d[Point(3, 4)] = "c"
print(len(d), d[Point(1, 2)], Point(3, 4) in d, Point(5, 6) in d)
del d[Point(3, 4)]
print(len(d), d.get(Point(3, 4), "none"))
s = {Point(0, 0), Point(0, 0), Point(1, 1)}
print(len(s), Point(1, 1) in s)
s.discard(Point(1, 1))
print(len(s))
t = {Same(1): 1, Same(2): 2, Same(1): 3}
print(len(t), t[Same(1)], t[Same(2)])
print(hash(Point(1, 2)) == hash(Point(1, 2)), hash(Same(5)))
p = Plain()
q = Plain()
e = {p: 1, q: 2}
print(len(e), e[p], Plain() in e)
pairs = {(Point(1, 1), 2): "pair"}
print(pairs[(Point(1, 1), 2)])
visited = set()
for xy in [(0, 0), (0, 1), (0, 0)]:
    visited.add(Point(xy[0], xy[1]))
print(len(visited))
# 辞書は 15 組・集合は 30 個を超えると、CPython は 1 つずつ入れる（__hash__・__eq__ を呼ぶ順が変わる）
big = {Same(0): 0, Same(1): 1, Same(2): 2, Same(0): 3, Same(1): 4, Same(2): 5, Same(0): 6, Same(1): 7, Same(2): 8, Same(0): 9, Same(1): 10, Same(2): 11, Same(0): 12, Same(1): 13, Same(2): 14, Same(0): 15}
many = {Same(0), Same(1), Same(2), Same(3), Same(0), Same(1), Same(2), Same(3), Same(0), Same(1), Same(2), Same(3), Same(0), Same(1), Same(2), Same(3), Same(0), Same(1), Same(2), Same(3), Same(0), Same(1), Same(2), Same(3), Same(0), Same(1), Same(2), Same(3), Same(0), Same(1), Same(2)}
print(len(big), big[Same(0)], len(many))
print(hash(p) == hash(p), hash(p) == hash(q))
d.clear()
d[Point(7, 7)] = "again"
s.clear()
s.add(Point(7, 7))
print(d[Point(7, 7)], Point(7, 7) in s, len(d), len(s))
