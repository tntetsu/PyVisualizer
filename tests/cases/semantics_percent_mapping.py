# % 書式の名前付きの形 %(名前)s（ADR-037）
from collections import Counter, defaultdict

user = {"name": "Ann", "age": 20, "score": 87.456}
print("%(name)s is %(age)d years old" % user)
print("%(name)-6s|%(age)05d|%(score).1f|%(name)r" % user)
print("%(score)10.2f%%" % user)
print("%s" % {"a": 1})
print("%(a(b))s" % {"a(b)": "paren"})
counts = Counter("banana")
print("a=%(a)d z=%(z)d" % counts)
groups = defaultdict(list)
print("%(x)s" % groups, dict(groups))


class Upper:
    def __getitem__(self, key):
        return key.upper()


print("%(hello)s %(world)s" % Upper())
template = "%(first)s-%(second)s"
values = dict(first=1, second=2)
line = template % values
print(line)
