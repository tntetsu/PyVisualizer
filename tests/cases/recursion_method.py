class Node:
    def __init__(self, value, rest):
        self.value = value
        self.rest = rest

    def total(self):
        if self.rest is None:
            return self.value
        return self.value + self.rest.total()


class Counter:
    @classmethod
    def down(cls, n):
        if n == 0:
            return 0
        return 1 + cls.down(n - 1)


head = None
for i in range(1, 31):
    head = Node(i, head)
print(head.total())
print(Counter.down(300))


class Order:
    def __init__(self, first):
        self.first = first

    def key(self, x):
        return (x != self.first, x)


print(sorted([3, 1, 2], key=Order(2).key))
