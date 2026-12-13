# tee の n が負なら ValueError（ADR-028）
from itertools import tee

print(len(tee([1, 2], 1)))
print(tee([1, 2], -1))
