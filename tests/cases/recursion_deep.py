# 前の評価器（JS のスタックを使う）では 122 段で止まっていた深さの再帰（ADR-015）
def total(n):
    if n == 0:
        return 0
    return n + total(n - 1)


print(total(300))
