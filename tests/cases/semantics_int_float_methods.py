# int・float のメソッドと属性（ADR-025）
n = 13
big = 2 ** 100
print(n.bit_length(), (-n).bit_length(), (0).bit_length(), big.bit_length(), True.bit_length())
print(n.bit_count(), (-n).bit_count(), big.bit_count(), (255).bit_count())
print(n.as_integer_ratio(), True.as_integer_ratio(), n.is_integer(), n.conjugate())
print(n.real, n.imag, n.numerator, n.denominator, True.real, type(True.numerator).__name__)
x = 0.75
print(x.as_integer_ratio(), (0.1).as_integer_ratio(), (-2.5).as_integer_ratio(), (0.0).as_integer_ratio())
print((1e300).as_integer_ratio()[1], (2.0 ** -1074).as_integer_ratio()[0])
print(x.is_integer(), (2.0).is_integer(), float("inf").is_integer(), x.real, x.imag, x.conjugate())
bits = [k for k in range(10) if k.bit_count() == 2]
print(bits)
total = sum(k.bit_length() for k in range(1, 9))
print(total)
method = n.bit_length
print(method())
try:
    float("nan").as_integer_ratio()
except ValueError as e:
    print("ValueError", type(e).__name__)
try:
    n.bit_count(x=1)
except TypeError as e:
    print("TypeError", type(e).__name__)
try:
    x.is_integer(1)
except TypeError as e:
    print("TypeError", type(e).__name__)
from enum import IntEnum


class Level(IntEnum):
    LOW = 1
    HIGH = 6


print(Level.HIGH.bit_length(), Level.HIGH.bit_count(), Level.LOW.numerator, Level.HIGH.as_integer_ratio())
