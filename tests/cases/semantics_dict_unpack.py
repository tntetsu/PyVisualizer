# 辞書の ** 展開 {**a}、keys() を持つ物の ** 展開（ADR-034）
defaults = {"color": "red", "size": 1}
options = {"size": 3}
merged = {**defaults, **options}
print(merged)
print({**defaults, "size": 0, "shape": "circle"}, {"size": 9, **defaults})
print({**{}}, {**{"a": 1}, **{"a": 2}})
order = []


def mark(name, value):
    order.append(name)
    return value


print({mark("k1", "a"): 1, **mark("m", {"b": 2}), mark("k2", "c"): 3}, order)


class Pairs:
    def keys(self):
        return ["u", "v"]

    def __getitem__(self, k):
        return k * 2


def show(**kw):
    return kw


print({**Pairs(), "w": 0}, show(**Pairs()), show(**{"x": 1}, y=2))
for bad in ([("a", 1)], 3):
    try:
        print({**bad})
    except TypeError:
        print("TypeError")
