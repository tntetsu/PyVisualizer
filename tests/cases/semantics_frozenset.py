# frozenset（ADR-039）と、集合のメソッドの残り（symmetric_difference・isdisjoint・*_update）
a = frozenset([1, 2, 3, 1])
b = frozenset([5, 6])
e = frozenset()
print(a, b, e, len(a), 2 in a, type(a).__name__, isinstance(a, frozenset), isinstance(a, set), isinstance({1}, frozenset))
print(a | {9}, sorted({9} | a), a & {1, 2, 5}, a - {1}, a ^ {1, 7}, type({9} | a).__name__)
print(a.union([4]), a.intersection({1, 3}), a.difference([1]), a.symmetric_difference({3, 4}), a.issubset({1, 2, 3, 4}), a.issuperset([1]), a.isdisjoint([7, 8]))
print(a == {1, 2, 3}, frozenset([1, 2]) == frozenset([2, 1]), a <= {1, 2, 3}, a < frozenset([1, 2, 3, 4]))
d = {frozenset([1, 2]): "pair", a: "triple"}
print(d[frozenset([2, 1])], d)
seen = {frozenset([1, 2]), frozenset([2, 1]), frozenset([3])}
print(len(seen))
print(a.copy() is a, frozenset(a) is a, set(a), sorted(a), list(frozenset([5])))
s = {1, 2, 3}
s.intersection_update([2, 3, 4])
print(s)
s.difference_update({3})
print(s)
s.symmetric_difference_update([2, 9])
print(s, s.symmetric_difference({9, 10}), s.isdisjoint([1]))
f = frozenset([1])
f |= {2}
print(f, type(f).__name__)
print(hash(frozenset([1, 2])) == hash(frozenset([2, 1])))
groups = {}
for word in ["listen", "silent", "enlist", "google"]:
    key = frozenset(word)
    groups.setdefault(key, []).append(word)
print(list(groups.values()))
print(dir(frozenset()) == dir(frozenset), [n for n in dir(slice(1)) if not n.startswith("_")], [n for n in dir(frozenset([1])) if not n.startswith("_")])
