# 括弧で次の行に続く見出しの行（for・if・def。ADR-040 で見つけて直した）
total = 0
for n in [1, 2,
          3, 4]:
    total += n
print(total)
if (total > 5 and
        total < 20):
    print("between")


def add(a,
        b):
    return a + b


print(add(1,
          2))
