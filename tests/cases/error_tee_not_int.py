# tee の n が整数でなければ TypeError（ADR-028）
from itertools import tee

n = 1.5
print(tee([1, 2], n))
