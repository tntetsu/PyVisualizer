# 入れ子で作った書式指定が値の型に合わないとき（ADR-042）
count = 42
width = 8
digits = 2
print(f"[{count:>{width}.{digits}d}]")
