# operator.itemgetter に引数を 2 つ渡す（ADR-045）
from operator import itemgetter

second = itemgetter(1)
print(second((1, 2), (3, 4)))
