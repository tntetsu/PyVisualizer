def selfish():
    yield next(me)


me = selfish()
print(next(me))
