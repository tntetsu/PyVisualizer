# json.dumps：Python の値を JSON の文字列にする（ADR-040）
import json

user = {"name": "Alice", "age": 30, "langs": ["Python", "Go"], "admin": False, "boss": None}
text = json.dumps(user)
print(text)
print(json.dumps(user, indent=2))
print(json.dumps(user, sort_keys=True, separators=(",", ":")))
print(json.dumps({"city": "東京", "emoji": "😀"}))
print(json.dumps({"city": "東京"}, ensure_ascii=False))
print(json.dumps([1, 2.5, 1e16, 10 ** 20, -0.0, (1, 2)]))
print(json.dumps({1: "int", 2.5: "float", True: "bool", None: "none"}))
print(json.dumps({"tags": [], "meta": {}}, indent=4))
print(json.dumps({"a": [1, {"b": 2}]}, indent="\t"))
print(json.dumps([float("nan"), float("inf"), -float("inf")]))
print(json.dumps({(1, 2): "skip", "ok": 1}, skipkeys=True))
print(json.dumps({3, 1, 2}, default=sorted))


class Point:
    def __init__(self, x, y):
        self.x = x
        self.y = y


def to_dict(obj):
    return {"x": obj.x, "y": obj.y}


print(json.dumps([Point(1, 2), Point(3, 4)], default=to_dict))
print(json.dumps("a\"b\\c\n\t\x01"))
