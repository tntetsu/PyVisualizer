import itertools
import math
import statistics

big = 12345678901234567890
print(pow(big, 2, 10**25 + 13))
print(pow(2, 200, big))
print(pow(3, -1, 7), pow(2, 10, -7), pow(-5, 3, 7), pow(5, 0, 1))
print(round(big, -2), round(-big, -5), round(big, 2), round(big, -25))
print(round(15, -1), round(25, -1), round(-15, -1), round(5, -3), round(500, -3), round(1500, -3))
print(2**53 + 1 == 2.0**53, 2**53 + 1 > 2.0**53, 2**70 == 2.0**70)
print(sorted([2**53 + 1, 2.0**53, 2**53 - 1]))
print({2**70: "big"}[2.0**70], {2**53 + 1: 1}.get(2.0**53))
numbers = range(10**20, 10**20 + 5)
print(len(numbers), list(numbers)[-1], numbers[2], numbers[1:3])
print(10**20 + 3 in numbers, 10**20 + 9 in numbers, big in range(10**19, 10**20, 10))
print(list(range(10**20, 10**20 - 9, -4)))
print(range(10**20)[-1], numbers == range(10**20, 10**20 + 5))
print(list(enumerate("ab", 10**20)))
print(list(itertools.islice(itertools.count(10**20), 2)))
print(math.log(10**400), math.log10(10**400), math.log2(2**2000), math.log(8, 2))
print(statistics.mean([10**20, 10**20 + 2]))
for make in (lambda: float(10**400), lambda: 10**400 * 1.5, lambda: 10**400 / 2.0, lambda: math.sqrt(10**400), lambda: len(range(10**20))):
    try:
        print(make())
    except OverflowError as e:
        print("OverflowError")
try:
    math.log(-(10**400))
except ValueError as e:
    print("ValueError")
