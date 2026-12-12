# 値を書かない yield（yield だけの行）は None を出す（ADR-018）
def ticks(n):
    for i in range(n):
        print("tick", i)
        yield


def echo():
    while True:
        got = yield
        if got is None:
            yield
            return
        print("got", got)


values = list(ticks(3))
print(values)
e = echo()
next(e)
e.send("a")
e.send("b")
print(e.send(None))
