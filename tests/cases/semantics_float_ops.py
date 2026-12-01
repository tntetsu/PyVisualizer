# float の //・%・** と -0.0、not と and・or の優先順位（tests/precedence.test.js が見つけた食い違い。2026-11-30）
import math

# -0.0 の表記
x = 7 / 6 // 5
y = -x
print(x, y, -0.0, 0.0 * -1, repr(-0.0), str(-0.0), f"{-0.0}")
z = 0.0
z *= -1
print(z, abs(z), -0.0 - 0.0, -0.0 + 0.0)

# float の // と %（CPython の float_divmod と同じ。Math.floor(x / y) では 125.0 になる）
print(5 // 0.04, 5 % 0.04, 1.0 // 0.1, 1.0 % 0.1)
print(-7.5 // 2, -7.5 % 2, 7.5 // -2, 7.5 % -2)
print(0.0 % -5, 6.0 % -3, -6.0 % 3, -0.0 % 5)
print(divmod(5, 0.04), divmod(-7.5, 2), divmod(1, -0.3))

# float の累乗（指数が整数なら正確な値を 1 回だけ丸める）
print(144 ** -3, (144 ** -3) ** 2, 3 ** -5, 7 ** -6)
print(1.05 ** 10, (10 / 7) ** 5, (-2.5) ** 3, 0.1 ** 3)
print(2.0 ** -1074, 0.5 ** 1074, 2.0 ** -1075, 1.0000001 ** 1000)
print(math.pow(144, -3), math.pow(1.05, 10), math.pow(2, 0.5))
r = 1000
for year in range(5):
    r = r * 1.03 ** 2
print(r)

# not は and・or より強い（not a and b は (not a) and b）
a = 0
b = 5
c = 7
print(not a and b, not a or b, not 1 < 0 and 0, not 0 or 5)
print(not a and b or c, a or not b and c, not not a and b, not (a and b))
t = not a and b
print(t, [not a and b for _ in range(2)])
