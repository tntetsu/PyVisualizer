# 無限大は分数にできない（ADR-025）
x = float("inf")
print(x.is_integer())
print(x.as_integer_ratio())
