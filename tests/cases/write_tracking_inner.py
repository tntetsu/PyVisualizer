# 内側の呼び出しが、外側のフレームの変数（の中身）を書き換える形を集めたもの（ADR-016。書き込みの追跡のテスト）
import random
from collections import Counter, defaultdict, deque


class Box:
    def __init__(self):
        self.items = []
        self.n = 0

    @property
    def size(self):
        return self.n

    @size.setter
    def size(self, v):
        self.n = v


total = 0


def deep(k, xs, d, s, box, q, c, dd, it, dd2):
    global total
    if k > 0:
        deep(k - 1, xs, d, s, box, q, c, dd, it, dd2)
        return
    got = dd2["q"]
    xs[::2] = [0]
    del xs[0:1]
    box.items += ["y"]
    xs.append(1)
    xs.extend([2, 3])
    xs.insert(0, 9)
    xs.pop()
    xs.remove(9)
    xs[0] = 5
    xs[1:2] = [6, 7]
    del xs[0]
    xs += [8]
    xs.sort()
    xs.reverse()
    random.shuffle(xs)
    xs.sort()
    d["a"] = 1
    d.update({"b": 2})
    d.setdefault("c", 3)
    d.pop("a")
    del d["b"]
    s.add(4)
    s.discard(4)
    s.add(5)
    box.items.append("x")
    box.n += 1
    box.size = 10
    box.extra = "e"
    del box.extra
    setattr(box, "tag", "t")
    q.append(1)
    q.appendleft(0)
    q.rotate(1)
    c.update("aab")
    c["z"] += 1
    dd["k"].append(1)
    next(it)
    for v in it:
        if v == 3:
            break
    total += 1


def outer():
    count = 0

    def inc():
        nonlocal count
        count += 1

    def go(k):
        if k > 0:
            go(k - 1)
            return
        inc()

    go(3)
    return count


xs = [3, 1]
d = {}
s = set()
box = Box()
q = deque()
c = Counter()
dd = defaultdict(list)
dd2 = defaultdict(lambda: 7)
it = iter([1, 2, 3, 4, 5])
random.seed(1)
deep(3, xs, d, s, box, q, c, dd, it, dd2)
print(xs, d, s, box.items, box.n, box.size, box.tag, q, c, dd["k"], next(it), total)
print(outer(), dict(dd2))
