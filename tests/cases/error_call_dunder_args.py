class Greeter:
    def __call__(self, name):
        return "Hi, " + name


g = Greeter()
print(g("Ann"))
g()
