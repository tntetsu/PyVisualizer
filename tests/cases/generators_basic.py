# ジェネレーター（ADR-018）：yield で止まり、next()・for・list() で続きから動く


def count_up(n):
    i = 0
    while i < n:
        print("yield", i)
        yield i
        i += 1
    return "end"


g = count_up(3)
first = next(g)
print("first", first)
for v in g:
    print("loop", v)
print(next(g, "none"))
print(list(count_up(2)))
print(sum(count_up(4)))
print(3 in count_up(5))


def fib():
    a, b = 0, 1
    while True:
        yield a
        a, b = b, a + b


nums = []
for i, f in enumerate(fib()):
    if i == 8:
        break
    nums.append(f)
print(nums)
print(list(zip(range(3), fib())))


def squares(xs):
    for x in xs:
        yield x * x


def evens(xs):
    for x in xs:
        if x % 2 == 0:
            yield x


print(list(squares(evens(range(10)))))
print(list(map(lambda x: x + 1, squares([1, 2]))))
print(list(filter(None, squares([0, 1, 2]))))
total = 0
for s in squares([1, 2, 3]):
    total += s
print(total)
gen = count_up(2)
print(type(gen).__name__, gen.__name__)
a, b = count_up(2)
print(a, b)
print(sorted(squares([3, 1, 2])), max(squares([3, 1, 2])))
print(dict(zip("ab", count_up(2))))
