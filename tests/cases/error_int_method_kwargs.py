# int のメソッドにキーワード引数を渡すと TypeError（ADR-025）
n = 6
print(n.bit_count())
print(n.bit_count(x=1))
