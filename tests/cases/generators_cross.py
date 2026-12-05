# ジェネレーター・ジェネレーター式・遅延の map を、作った所と違う関数の中で進める（ADR-018）

def count_up(n):
    i = 0
    while i < n:
        yield i
        i += 1


def total(it):
    s = 0
    for x in it:
        s += x
    return s


def pairs(it):
    return list(zip(it, "abc"))


print(total(count_up(3)))
print(pairs(count_up(2)))
print(total(x for x in count_up(3)))


def double(v):
    return v * 2


xs = [1, 2, 3]
print(total(x * x for x in xs))
print(total(map(double, xs)))


def make(n):
    return (i + 1 for i in range(n))


print(list(make(3)))
