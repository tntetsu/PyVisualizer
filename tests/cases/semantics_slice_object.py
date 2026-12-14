# slice() と、自作のクラスの添字の特殊メソッド __getitem__・__setitem__・__delitem__（ADR-038）
s = slice(1, 5)
print(repr(s), s.start, s.stop, s.step, s.indices(3), slice(None, -1, 2).indices(10), s == slice(1, 5, None), type(s).__name__, str(s), isinstance(s, slice))
print([0, 1, 2, 3, 4, 5][slice(None, None, -2)], "abcdef"[slice(2)], (1, 2, 3)[slice(1, None)])
class C:
    def __getitem__(self, k):
        return k
    def __setitem__(self, k, v):
        print("set", k, v)
    def __delitem__(self, k):
        print("del", k)
c = C()
print(c[1:3], c[::2], c[1:2, 3], c[5])
c[1:2] = [9]
c["k"] = 1
del c[::3]
del c[0]
print(slice(1, 2.5), [1, 2, 3][slice(True, None)], slice(1, 2) < slice(1, 3))
print(range(10)[2:8:2], range(10)[::-1], range(0, 10, 3)[1:], range(5).start, range(1, 9, 2).step)
d = {slice(1, 2): "x"}
print(d[1:2], hash(slice(1, 2)) == hash(slice(1, 2)))
a = [0, 1, 2, 3, 4, 5]
a[1:3] += [7]
print(a)
a[slice(0, 2)] = ["a", "b", "c"]
del a[slice(None, None, 2)]
print(a)
items = list(range(10))
evens = slice(None, None, 2)
print(items[evens], items[slice(-3, None)])
