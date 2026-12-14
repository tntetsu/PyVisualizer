# dict.update と dict() のキーワード引数・組の並び・keys() を持つ物（ADR-031）
d = {"a": 1}
d.update(b=2, c=3)
d.update([("x", 9), ["y", 8]], z=7)
d.update(zip("pq", [1, 2]))
d.update(("k" + str(i), i) for i in range(2))
d.update()
d.update({"a": 0}, a=5)
print(d)
e = dict([("k", 1)], k=2)
print(e, dict(a=1), dict(["ab", "cd"]))


class Pairs:
    def keys(self):
        return ["u", "v"]

    def __getitem__(self, k):
        return k * 2


f = {}
f.update(Pairs())
print(f, dict(Pairs(), t=0))


class Config:
    def __init__(self, **options):
        self.__dict__.update(options, ready=True)


cfg = Config(debug=False, level=3)
print(cfg.debug, cfg.level, cfg.ready)
for bad in ([1], [(1, 2, 3)]):
    try:
        g = {}
        g.update(bad)
    except (TypeError, ValueError) as ex:
        print(type(ex).__name__)
try:
    dict({}, {})
except TypeError as ex:
    print(type(ex).__name__)


class NoGet:
    def keys(self):
        return ["w"]


try:
    f.update(NoGet())
except TypeError as ex:
    print(type(ex).__name__)
