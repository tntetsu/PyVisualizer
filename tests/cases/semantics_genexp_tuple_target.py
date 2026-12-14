# 括弧のないジェネレーター式の受け手が組のとき（前は読み取りが止まらなかった）
prices = {"apple": 120, "banana": 80, "kiwi": 150}
total = sum(v for k, v in prices.items())
print(total)
cheap = sorted(k for k, v in prices.items() if v < 130)
print(cheap)
rows = [("apple", 120), ("banana", 8)]
width = max(len(n) for n, _ in rows)
print(width)
pairs = dict((v, k) for k, v in prices.items())
print(pairs)
print(list(a + b for a, b in zip([1, 2], [3, 4])))
print(any(i == v for i, (v, w) in enumerate([(0, 1), (5, 6)])))
