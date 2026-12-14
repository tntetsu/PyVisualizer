# f 文字列の入れ子の書式指定（ADR-042）
x = 3.14159
width = 10
digits = 2
print(f"[{x:{width}}]")
print(f"[{x:>{width}.{digits}f}]")
print(f"[{x=:{width}.{digits}}]")
name = "abc"
align = "^"
print(f"[{name:{align}{width}}]")
print(f"[{name!r:{align}{width}}]")
print(f"[{x:{width:{digits}}}]")
print(f"[{name:{'*'}{'<'}{width}}]")
rows = [("apple", 120), ("banana", 8), ("kiwi", 1500)]
w1 = max(len(n) for n, _ in rows)
w2 = max(len(str(v)) for _, v in rows)
for n, v in rows:
    print(f"{n:<{w1}} | {v:>{w2},}")



def width_of(n):
    print("width_of", n)
    return n


class Value:
    def __repr__(self):
        print("Value.__repr__")
        return "V"


# 値 → 書式指定の中の式 → 変換（!r）→ 書式化の順（CPython 3.12）
print(f"[{Value()!r:>{width_of(6)}}]")
