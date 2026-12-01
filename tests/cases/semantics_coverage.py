# カバレッジの確認（npm run coverage:check）で、どのテストも通っていなかった組み込み・モジュールの機能（2026-11-30）
import copy
import math
import random
import statistics
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta


def kind(f):
    try:
        f()
        return 'ok'
    except Exception as e:
        return type(e).__name__


# 組み込み関数の誤った使い方
print(kind(lambda: isinstance(1, 5)), kind(lambda: abs(1, 2)), kind(lambda: bin(1.5)))
print(kind(lambda: len(5)), kind(lambda: float('abc')), kind(lambda: ord('ab')))
print(len(range(5)), len(range(2, 20, 3)), ord('a'), ord('あ'))
print(pow(3, -1, 7), pow(38, -1, 97), kind(lambda: pow(2, -1, 4)))

# 書式
class Pt:
    v = 'pv'


print('%g %g %g %.3g %G' % (0.0001, 1234567.0, 1e20, 3.14159, 1e-10))
print('%.0f %.0f %#.0f %+.2e %8.3f|%-8g|' % (0.5, 2.5, 3.0, 12345.678, -3.14159, 0.5))
print('{0[1]} {d[k]} {d[2]} {p.v}'.format([5, 6], d={'k': 'v', 2: 'two'}, p=Pt()))
print(float('inf'), float('-Infinity'), float(' nan '), float('1_000.5'), float('.5e1'), float('+2.'))
print(kind(lambda: float('0x10')), kind(lambda: float('1__0')), kind(lambda: float('')), kind(lambda: float('e5')))

# id と hash（値は CPython と違うので、比べた結果だけ）
xs = [1, 2]
ys = xs
print(id(xs) == id(ys), id(xs) == id([1, 2]), hash(3) == hash(3.0), hash((1, 'a')) == hash((1, 'a')))
print(hash('abc') == hash('ab' + 'c'), hash(-1), hash(2 ** 70) == hash(2 ** 70))

# getattr の既定値と、それ以外の例外
print(getattr(5, 'nothing', 'default'), kind(lambda: getattr(5, 1)))

# list・dict・set のメソッド
xs = [3, 1, 3, 2]
xs.remove(3)
print(xs, kind(lambda: xs.remove(9)))
d = {'a': 1, 'b': 2}
print(d.pop('a'), d.pop('z', 'none'), kind(lambda: d.pop('z')))
d.update({'c': 3, 'b': 20})
print(d)
s = {1, 2, 3}
s.remove(2)
print(s, kind(lambda: s.remove(9)))
t = {7}
print(t.pop(), t, kind(lambda: t.pop()))
print({1, 2, 3, 4}.intersection([2, 3, 9], (3, 2)), {1, 2, 3, 4}.difference([2], {4}))

# 属性の追加・削除
class Box:
    pass


b = Box()
b.v = 1
del b.v
print(kind(lambda: setattr(5, 'foo', 1)), hasattr(b, 'v'), kind(lambda: delattr(b, 'v')))

# 添字・スライス・呼び出しの誤り
t = (1, 2, 3)


def set_item():
    t[0] = 9


def del_item():
    del t[0]


def assign_ext():
    a = [1, 2, 3, 4]
    a[::2] = [1]


one = [1]
five = 5
half = 0.5
print(kind(lambda: one[half]), kind(lambda: one['a']), kind(lambda: five[0]), kind(set_item))
print(kind(lambda: five[1:2]), kind(lambda: five()), kind(del_item), kind(assign_ext))


# with の誤りと、__exit__ が例外を止めない場合
class Quiet:
    def __enter__(self):
        return self

    def __exit__(self, t, v, tb):
        return t is KeyError


def with_int():
    with 5:
        pass


def with_raise(e):
    with Quiet():
        raise e
    return 'stopped'


print(kind(with_int), with_raise(KeyError('k')), kind(lambda: with_raise(ValueError('v'))))


# 内包表記の中の :=（外の関数の変数になる）
def walrus():
    ys = [(last := x * 2) for x in range(3)]
    total = sum([(acc := x) for x in ys if x > 0])
    return ys, last, acc, total


print(walrus())

# 繰り返しに使えない値、__contains__
class Evens:
    def __contains__(self, x):
        return x % 2 == 0


print(kind(lambda: [x for x in 5]), 4 in Evens(), 3 in Evens())

# 型の名前
print(type(Box).__name__, type(len).__name__, type(walrus).__name__, type(lambda: 0).__name__)


class K:
    @staticmethod
    def s():
        return 1

    @classmethod
    def c(cls):
        return 2


print(K.s(), K.c(), {walrus: 1, Box: 2, b: 3}[Box])

# math
print(math.fsum([0.1] * 10), sum([0.1] * 10), math.fsum([1e100, 1.0, -1e100]), math.fsum(range(5)))

# random（種を決めれば CPython と同じ）
random.seed(7)
print(random.getrandbits(40), random.getrandbits(70), random.randrange(5), random.sample(range(10), 4))
random.seed(3.0)
print(random.random())
print(kind(lambda: random.randint('a', 3)), kind(lambda: random.choice(5)), kind(lambda: random.randrange(0)))
print(kind(lambda: random.randint(5, 1)))

# collections
c = Counter(a=3, b=1)
c.update({'a': 1, 'z': 2})
c.subtract({'b': 5})
print(c, c['nothing'])
print(defaultdict(list, {'x': [1]}), defaultdict(int, [('y', 2)]))
dd = defaultdict(None)
print(kind(lambda: dd['missing']))

# copy の dict・インスタンス・tuple
grid = {'row': [1, 2]}
shallow = copy.copy(grid)
deep = copy.deepcopy(grid)
grid['row'].append(3)
print(shallow, deep, copy.copy(5), copy.deepcopy((1, 'a')), copy.deepcopy(([1],)))
b2 = Box()
b2.items = [1]
cb = copy.copy(b2)
db = copy.deepcopy(b2)
b2.items.append(2)
print(cb.items, db.items)
cnt = copy.deepcopy(Counter('aab'))
print(cnt, copy.copy(defaultdict(int, {'k': 1})), copy.deepcopy(defaultdict(list)))

# statistics
print(statistics.fmean([1, 2, 4]), statistics.median_high([1, 3, 5, 7]), statistics.pvariance([1, 2, 3, 4]))

# datetime
print(kind(lambda: date(2026, 1.5, 1)), date(2026, 1, 1) == datetime(2026, 1, 1), date(2026, 1, 1) != 5)
print(kind(lambda: date(2026, 1, 1) < datetime(2026, 1, 1)))
dt = datetime(2026, 11, 30, 9, 15)
print(dt.replace(hour=10, day=1), kind(lambda: dt - 5), kind(lambda: date(2026, 1, 1) - 5))
td = timedelta(hours=3)
print(td * 0.5, td / timedelta(minutes=45), td // 4, kind(lambda: td / timedelta(0)), kind(lambda: td // 0))
print(kind(lambda: td * 'x'), kind(lambda: td / 'x'), kind(lambda: td // 'x'), kind(lambda: td // timedelta(0)))

# そのほか：整数が要る所の小数、小数の和に整数、引数が 2 つの例外、getattr が AttributeError 以外を通す
print(kind(lambda: chr(1.5)), sum([0.5, 1, 0.25]), str(ValueError(1, 2)), copy.deepcopy(5), copy.deepcopy(date(2026, 1, 1)))


class Broken:
    @property
    def p(self):
        raise ValueError('broken')


print(kind(lambda: getattr(Broken(), 'p', 0)), [a + b for a, b in [(1, 2), (3, 4)]])


# match の値のパターン（Color.RED）と、ドット付きのクラスのパターン
class Color:
    RED = 'red'
    BLUE = 'blue'


class Point:
    __match_args__ = ('x', 'y')

    def __init__(self, x, y):
        self.x = x
        self.y = y


class Shapes:
    Point = Point


def describe(v):
    match v:
        case Color.RED:
            return 'red!'
        case Shapes.Point(x=0):
            return 'on the y axis'
        case Shapes.Point(x, y):
            return f'point {x} {y}'
        case _:
            return 'other'


print(describe('red'), describe('blue'), describe(Point(0, 5)), describe(Point(1, 2)))
