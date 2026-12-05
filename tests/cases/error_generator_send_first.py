def count():
    yield 1


g = count()
print(g.send(5))
