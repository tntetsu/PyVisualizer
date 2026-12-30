# 台帳 XR-081：sum() の途中で足せないものに当たると、+ と同じ TypeError
print(sum([1, 2.5]))
print(sum([1, [2]]))
