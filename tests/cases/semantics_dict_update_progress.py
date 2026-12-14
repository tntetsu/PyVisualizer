# d.update(obj) は組を 1 つ読むごとに入れる：__getitem__ の中から見た d に、前のキーが入っている（ADR-031・ADR-034）
class Pairs:
    def keys(self):
        return ["u", "v", "w"]

    def __getitem__(self, k):
        print("get", k, target)
        return k * 2


target = {}
target.update(Pairs())
print(target)
target = {"a": 1}
merged = {**Pairs(), "z": 0}
print(merged)
