# cached_property のメソッドが例外を投げると、結果は入らない（ADR-026）
from functools import cached_property


class Config:
    def __init__(self, text):
        self.text = text

    @cached_property
    def number(self):
        return int(self.text)


ok = Config("12")
print(ok.number, ok.__dict__)
bad = Config("x")
try:
    bad.number
except ValueError:
    print("not cached:", "number" in bad.__dict__)
print(bad.number)
