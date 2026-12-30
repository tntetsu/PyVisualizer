# 台帳 XR-081：sum() の初めの値に文字列は渡せない（CPython と同じ文面）
print(sum([[1], [2]], []))
print(sum(['a', 'b'], ''))
