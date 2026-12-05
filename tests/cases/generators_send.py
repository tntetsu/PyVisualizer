# send・close・yield from・return の値（ADR-018）


def averager():
    total = 0
    count = 0
    avg = None
    while True:
        x = yield avg
        if x is None:
            break
        total += x
        count += 1
        avg = total / count
    return count


a = averager()
print(next(a))
print(a.send(10))
print(a.send(20))
try:
    a.send(None)
except StopIteration as e:
    print("stop", e.value)


def inner():
    got = yield "i1"
    print("inner got", got)
    yield "i2"
    return "inner done"


def outer():
    r = yield from inner()
    print("r", r)
    yield from [1, 2]
    yield "o"


o = outer()
print(next(o))
print(o.send("hello"))
print(list(o))


def with_finally():
    try:
        yield 1
        yield 2
    finally:
        print("cleanup")


w = with_finally()
print(next(w))
w.close()
print("closed")
print(list(w))
w2 = with_finally()
w2.close()
print("closed before start")


def gen_return():
    yield 1
    return 5


r = gen_return()
print(next(r))
try:
    next(r)
except StopIteration as e:
    print("value", e.value)
try:
    next(r)
except StopIteration as e:
    print("again", e.value)
