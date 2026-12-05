def count_down(n):
    while n > 0:
        yield n
        n -= 1

def evens(limit):
    i = 0
    while i < limit:
        if i % 2 == 0:
            yield i
        i += 1

g = count_down(3)
print(next(g))
print(next(g))
for x in count_down(2):
    print("loop", x)
total = sum(n * n for n in evens(6))
print(total)
