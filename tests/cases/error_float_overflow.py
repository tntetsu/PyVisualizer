# 有限の小数どうしの累乗があふれたら OverflowError（inf にしない）
import math

try:
    print(math.pow(10, 400))
except OverflowError as e:
    print('math.pow:', type(e).__name__)
try:
    print(math.exp(1000))
except OverflowError as e:
    print('math.exp:', type(e).__name__)
print(1e308 * 10)
print(10.0 ** 400)
