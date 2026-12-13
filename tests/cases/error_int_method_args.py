# int のメソッドに引数を渡すと TypeError（ADR-025）
n = 5
print(n.bit_length())
print(n.bit_length(2))
