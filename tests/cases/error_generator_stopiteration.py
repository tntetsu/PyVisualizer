def leaky(it):
    while True:
        yield next(it)


print(list(leaky(iter([1, 2]))))
