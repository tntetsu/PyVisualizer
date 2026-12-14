# 引数のない locals()・vars()・dir()、globals()、__name__（ADR-032）
def describe(name, age=20):
    label = "adult" if age >= 20 else "child"
    return "{name} ({age}, {label})".format(**locals())


print(describe("Ann"), describe("Bob", 12))


def names(a, b=2):
    c = a + b
    first = sorted(locals())
    d = 1
    print(first, sorted(vars()), dir())
    print([sorted(locals()) for i in range(1)])
    return len(locals())


print(names(1))
total = 1
globals()["added"] = 2
print(added, "total" in globals(), "total" in dir(), "names" in vars())
total = 10
print(globals()["total"])
del globals()["added"]
try:
    print(added)
except NameError:
    print("NameError")


def bump():
    globals()["counter"] = globals().get("counter", 0) + 1


bump()
bump()
print(counter, locals() is globals(), vars() is globals())
if __name__ == "__main__":
    print(__name__)
print([("q" in locals(), "total" in locals(), "q" in globals()) for q in [1]])
