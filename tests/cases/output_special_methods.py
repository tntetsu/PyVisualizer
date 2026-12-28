# 特殊メソッドのうち、呼び出しの記録が CPython とそろわないもの（raise のときの __str__、deepcopy の memo の中身。ADR-052）
import copy


class Bad:
    def __int__(self):
        return "1"

    def __float__(self):
        return 1

    def __index__(self):
        return 1.5


for f in (int, float, lambda v: [1][v], lambda v: divmod(v, 2)):
    try:
        f(Bad())
    except TypeError as e:
        print(type(e).__name__)


class CodeError(Exception):
    def __new__(cls, *args):
        self = super().__new__(cls, *args)
        self.code = 42
        return self

    def __str__(self):
        return "E:" + super().__str__()


try:
    raise CodeError("boom")
except CodeError as e:
    print(e, e.code, e.args)


class Node:
    copies = 0

    def __init__(self, v, items):
        self.v = v
        self.items = items

    def __copy__(self):
        return Node(self.v + 1, self.items)

    def __deepcopy__(self, memo):
        Node.copies += 1
        return Node(self.v * 10, copy.deepcopy(self.items, memo))


shared = [1]
p = Node(1, shared)
q = copy.copy(p)
r = copy.deepcopy([p, p, shared])
print(q.v, q.items is shared, r[0].v, r[0] is r[1], r[0].items is r[2], r[2] is shared, Node.copies)
