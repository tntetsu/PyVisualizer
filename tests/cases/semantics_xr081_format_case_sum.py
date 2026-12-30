# 台帳 XR-081：書式の 0 埋めとそろえ方、title・capitalize・swapcase、sum の初めの値、from __future__
from __future__ import print_function, division
from __future__ import absolute_import, unicode_literals, generators, nested_scopes, with_statement, generator_stop
import __future__

# そろえ方を書いて埋める文字を書かないとき、幅の前の 0 は「0 で埋める」
n = 5
print(f"{n:>05b}", f"{n:>05d}", format(n, '>05'))
print(f"{n:<05d}", f"{n:^05d}", f"{n:=05d}")
print(f"{n:05d}", '%05d' % n, f"{-n:>06d}", f"{-n:06d}")
print(f"{2.5:>08.2f}", f"{2.5:<08.2f}", f"{'ab':>05}", f"{'ab':05}")
print(f"{n: >05d}|", f"{n:*<05d}", '{:>04}'.format(7))
# 書式指定が = で始まっても、代入式（:=）とは読まない
w = 7
print(f"{n:=+5}", f"{-n:=6}|{n:=3}", f"{n:=+{w}d}", f"{(m := 3)}{m:=4}", f"{n=:=4}")
# 0 で埋めるときは、埋めた 0 にも桁区切りが入る
print(f"{1234:09,}", f"{7:06,}", f"{-7:08,d}", f"{255:010_b}", f"{1234.5:012,.2f}")
print(f"{1e20:,}", f"{1234567.0:,}")

# title：大文字・小文字のある文字の直後だけ小文字にする
print("o’hare".title(), "o'hare".title(), "they're bill's".title())
print("hello wORLD-foo_bar 3rd x2y".title(), "été à paris".title())
print('ǆ'.capitalize(), 'ǆ'.title(), 'ǅ'.swapcase(), 'ǆab ǆab'.title())
print('straße'.title(), 'ßa'.capitalize(), 'ﬁsh'.title(), 'ﬁsh'.capitalize())
print('ΟΔΟΣ ΟΔΟΣ'.title(), 'ΟΔΟΣ'.capitalize(), 'ΟΔΟΣ Σ'.swapcase())
print('hELLO wORLD ß 123'.swapcase(), 'aBC'.capitalize(), ''.title(), ''.capitalize())

# sum：初めの値にリスト・タプル、__add__ のある自作のクラス
print(sum([[1], [2]], []), sum(((1,), (2,)), ()), sum([1, 2], 10))
print(sum([[1, 2], [3]], [0]), sum([], []), sum([0.1] * 10), sum([1.5, 2], 1))


class V:
    def __init__(self, x):
        self.x = x

    def __add__(self, other):
        return V(self.x + other.x)

    def __radd__(self, other):
        return V(other + self.x)


print(sum([V(1), V(2)], V(10)).x, sum([V(1), V(2)]).x)

# from __future__：Python 3 でもう決まりになっている名前は、何も変えない
print(7 / 2, 7 // 2)
print(__future__.division)
print(__future__.print_function, __future__.annotations)
