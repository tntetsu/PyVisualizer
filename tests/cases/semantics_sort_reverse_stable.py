xs = [(1, "a"), (2, "b"), (1, "c")]
ys = sorted(xs, key=lambda t: t[0], reverse=True)
print(ys)
xs.sort(key=lambda t: t[0], reverse=True)
print(xs)
