class R:
    def __iter__(self):
        return [1, 2]


for x in R():
    print(x)
