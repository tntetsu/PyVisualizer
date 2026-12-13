# 自作のクラスを反復可能にする（__iter__・__next__。台帳 XR-048）：呼ばれる順まで CPython と同じ
class Countdown:
    def __init__(self, n):
        self.n = n

    def __iter__(self):
        return self

    def __next__(self):
        if self.n <= 0:
            raise StopIteration
        self.n -= 1
        return self.n + 1


for x in Countdown(3):
    print(x)
print(list(Countdown(2)), sum(Countdown(4)), sorted(Countdown(3)), max(Countdown(5)))
print(2 in Countdown(3), 7 in Countdown(3))
a, b = Countdown(2)
print(a, b, [*Countdown(2), 0], tuple(Countdown(1)))
print(list(enumerate(Countdown(2))), list(zip(Countdown(3), "ab")), list(map(str, Countdown(2))))
print({k: k * k for k in Countdown(3)}, sorted(set(Countdown(2))))
c = Countdown(2)
print(list(c), list(c))
it = iter(Countdown(2))
print(it is iter(it), next(it), next(it), next(it, "end"))
try:
    next(it)
except StopIteration:
    print("stop")


class Bag:
    def __init__(self, *items):
        self.items = list(items)

    def __iter__(self):
        for x in self.items:
            yield x * 10


print(list(Bag(1, 2, 3)), sum(Bag(4, 5)))


class Wrapper:
    def __init__(self, data):
        self.data = data

    def __iter__(self):
        return iter(self.data)


w = Wrapper(["x", "y"])
print(list(w), "".join(w), next(iter(w)))


class Node:
    def __init__(self, value, nxt=None):
        self.value = value
        self.nxt = nxt


class LinkedList:
    def __init__(self):
        self.head = None

    def push(self, v):
        self.head = Node(v, self.head)

    def __iter__(self):
        return LinkedListIterator(self.head)


class LinkedListIterator:
    def __init__(self, node):
        self.node = node

    def __iter__(self):
        return self

    def __next__(self):
        if self.node is None:
            raise StopIteration
        v = self.node.value
        self.node = self.node.nxt
        return v


ll = LinkedList()
for val in [1, 2, 3]:
    ll.push(val)
print(list(ll), [v * 2 for v in ll])


class Squares:
    def __getitem__(self, i):
        if i >= 4:
            raise IndexError(i)
        return i * i


print(list(Squares()), 9 in Squares(), next(iter(Squares())))


class Loud:
    def __init__(self, name, n):
        self.name = name
        self.n = n

    def __iter__(self):
        print("iter", self.name)
        return self

    def __next__(self):
        print("next", self.name)
        if self.n == 0:
            raise StopIteration
        self.n -= 1
        return self.n


print(list(zip(Loud("a", 2), Loud("b", 1))))
