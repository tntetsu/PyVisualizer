# NaN は分数にできない（ADR-025）
x = float("nan")
print(x.is_integer())
print(x.as_integer_ratio())
