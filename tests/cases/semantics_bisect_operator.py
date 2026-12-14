# bisect と operator（ADR-045）
import bisect
import operator
from operator import itemgetter, attrgetter, methodcaller

scores = [10, 20, 20, 30, 40]
print(bisect.bisect_left(scores, 20), bisect.bisect_right(scores, 20), bisect.bisect(scores, 25))
print(bisect.bisect_left(scores, 20, 2), bisect.bisect_right(scores, 20, 0, 2))
bisect.insort(scores, 25)
bisect.insort_left(scores, 20)
print(scores)
grades = "FDCBA"
breakpoints = [60, 70, 80, 90]
print([grades[bisect.bisect(breakpoints, s)] for s in [33, 99, 77, 70, 89, 90, 100]])
people = [("bob", 25), ("amy", 31), ("cat", 40)]
print(bisect.bisect_left(people, 31, key=itemgetter(1)))
bisect.insort(people, ("dan", 35), key=itemgetter(1))
print(people)
rows = [("b", 2), ("a", 3), ("c", 1)]
print(sorted(rows, key=itemgetter(1)), sorted(rows, key=itemgetter(0)))
print(itemgetter(1, 0)(("x", "y")), itemgetter("k")({"k": 9}))


class P:
    def __init__(self, name, age):
        self.name = name
        self.age = age

    def greet(self, other, punct="!"):
        return f"{self.name}->{other}{punct}"


ps = [P("bob", 25), P("amy", 31)]
print([p.name for p in sorted(ps, key=attrgetter("age"), reverse=True)])
print(attrgetter("name", "age")(ps[0]), attrgetter("name.upper")(ps[0])())
print(methodcaller("greet", "amy", punct="?")(ps[0]), list(map(methodcaller("upper"), ["a", "b"])))
print(itemgetter(1), attrgetter("a.b", "c"), methodcaller("f", 1, k=2))
print(operator.add(2, 3), operator.mul("ab", 2), operator.sub(5, 7), operator.truediv(7, 2), operator.floordiv(7, 2))
print(operator.mod(-7, 3), operator.pow(2, 10), operator.neg(4), operator.pos(-3), operator.invert(5))
print(operator.and_(6, 3), operator.or_(6, 3), operator.xor(6, 3), operator.lshift(1, 4), operator.rshift(32, 2))
print(operator.eq(1, 1.0), operator.ne(1, 2), operator.lt(1, 2), operator.le(2, 2), operator.gt("b", "a"), operator.ge(1, 2))
print(operator.not_([]), operator.truth([0]), operator.is_(None, None), operator.is_not(1, None), operator.contains([1, 2], 2))
print(operator.getitem([5, 6], -1), operator.concat([1], [2]), operator.countOf([1, 2, 1], 1), operator.indexOf("abc", "c"))
print(operator.abs(-3.5), operator.index(True))
from functools import reduce
print(reduce(operator.mul, range(1, 6)), reduce(operator.add, ["a", "b", "c"]))
