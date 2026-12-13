# __dict__ のない値を vars() に渡すと TypeError（ADR-027）
items = [1, 2]
print(len(items))
print(vars(items))
