# locals() は呼び出しごとに 1 つの辞書で、呼ぶたびに変数の値に戻る。globals() は変数そのもの（ADR-032。
# 辞書を変数に入れると自分自身を含むので、変数の状態は比べず出力だけを比べる）
def snapshot(a, b=2):
    c = a + b
    loc = locals()
    loc["c"] = 99
    loc["extra"] = 0
    d = 1
    print(loc, locals() is loc, c, loc["c"])


snapshot(1)


def comps():
    a = 1
    r = [locals() for i in range(2)]
    print(r[0], r[0] is r[1])
    print([dir() for k in [1]])


comps()
g = globals()
x = 1
print(g["x"], g["g"] is g)
g.update(y=2, x=3)
print(x, y)
g.pop("y")
print("y" in dir())
