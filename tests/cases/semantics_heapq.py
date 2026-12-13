# heapq（ADR-013 の追記、台帳 XR-049）：途中のリストの状態と < の呼ばれ方まで CPython と同じ
import heapq

h = []
for x in [5, 3, 8, 1, 9, 2]:
    heapq.heappush(h, x)
print(h)
out = []
while h:
    out.append(heapq.heappop(h))
print(out)
data = [9, 4, 7, 1, 8, 2, 6]
heapq.heapify(data)
print(data)
print(heapq.heapreplace(data, 5), data)
print(heapq.heappushpop(data, 0), heapq.heappushpop(data, 10), data)
print(heapq.nlargest(3, [4, 1, 7, 3, 7]), heapq.nsmallest(2, [4, 1, 7, 3]))
words = ["pear", "fig", "banana", "kiwi"]
print(heapq.nlargest(2, words, key=len), heapq.nsmallest(2, words, key=len))
m = heapq.merge([1, 4, 7], [2, 5], [0, 9])
print(list(m), list(heapq.merge([5, 3], [4, 1], reverse=True)))
print(list(heapq.merge(["bb", "a"], ["ccc"], key=len)))
print(list(heapq.merge([5, 3], [4, 1], reverse=1)))

tasks = []
heapq.heappush(tasks, (2, "write"))
heapq.heappush(tasks, (1, "read"))
heapq.heappush(tasks, (2, "test"))
while tasks:
    pri, name = heapq.heappop(tasks)
    print(pri, name)


class Job:
    def __init__(self, pri, name):
        self.pri = pri
        self.name = name

    def __lt__(self, other):
        print("cmp", self.name, other.name)
        return self.pri < other.pri


jobs = []
for p, n in [(3, "c"), (1, "a"), (2, "b")]:
    heapq.heappush(jobs, Job(p, n))
first = heapq.heappop(jobs)
print(first.name, [j.name for j in jobs])

graph = {"A": {"B": 4, "C": 1}, "B": {"D": 1}, "C": {"B": 2, "D": 5}, "D": {}}
dist = {"A": 0}
pq = [(0, "A")]
while pq:
    d, u = heapq.heappop(pq)
    if d > dist.get(u, 99):
        continue
    for v, w in graph[u].items():
        nd = d + w
        if nd < dist.get(v, 99):
            dist[v] = nd
            heapq.heappush(pq, (nd, v))
print(dist)
for t in [lambda: heapq.heappop([]), lambda: heapq.heappush((), 1), lambda: heapq.heappush([{}], {})]:
    try:
        t()
    except (IndexError, TypeError) as e:
        print(type(e).__name__)
