# str.translate・maketrans・casefold など、dict.fromkeys・popitem、math.prod など、str.upper を関数として渡す形（ADR-052）
import math

t = str.maketrans("abc", "xyz", "!")
print(t, "aabbcc!d".translate(t))
print("a1b2".translate({ord("a"): "AA", ord("1"): None, 98: 66}), "x".translate({}))
print(str.maketrans({"a": 1, 98: "q", "c": None}), "".maketrans("a", "b"))
print("Straße ΣΑΣ İı ǅ".casefold(), "ß".casefold() == "SS".casefold(), "ﬁ".casefold(), "\u13a0\uab70".casefold())
print(repr("a\tbc\td\n\te".expandtabs()), repr("a\tb".expandtabs(4)), repr("a\tb".expandtabs(0)), repr("a\tb".expandtabs(tabsize=2)))
for s in ["Hello World", "Hello world", "HELLO", "", "1a", "A1B", "It's", "日本", "aé", "class", "x1", "1x", "a b", "a\n", "_"]:
    print(repr(s), s.istitle(), s.isascii(), s.isidentifier(), s.isprintable())
print("{a}-{b:>3}".format_map({"a": 1, "b": 2}))
print(list(map(str.upper, ["a", "b"])), sorted(["b", "A", "c"], key=str.lower), list(map(str.strip, [" a ", "b "])))
print(str.split("a-b", "-"), str.join("-", ["a", "b"]), list.append([], 1), dict.get({"a": 1}, "a"), int.bit_length(5), set.union({1}, [2]))
for f in [lambda: str.upper(), lambda: str.upper(1), lambda: str.maketrans("ab", "c"), lambda: str.maketrans("ab"), lambda: str.maketrans({"ab": 1}), lambda: str.maketrans(1, "a"), lambda: str.maketrans("a", 1), lambda: str.maketrans({1.5: 1}), lambda: "a".translate({97: 1.5}), lambda: {}.popitem(), lambda: math.dist([1], [1, 2]), lambda: math.prod(3), lambda: math.lcm(1.5), lambda: math.fmod(1, 0), lambda: math.acosh(0.5), lambda: math.atanh(1), lambda: math.log1p(-1)]:
    try:
        print(f())
    except Exception as e:
        print(type(e).__name__)
d = dict.fromkeys("aba", 0)
print(d, dict.fromkeys([1, 2]), {}.fromkeys((1,), []))
d["c"] = 3
print(d.popitem(), d, len(d))
print(math.prod([1, 2, 3]), math.prod([]), math.prod([1.5, 2]), math.prod([2, 3], start=10), math.prod(range(1, 26)))
print(math.lcm(4, 6), math.lcm(), math.lcm(0, 3), math.lcm(-4, 10, 3), math.lcm(2**60, 3**30))
print(math.dist([0, 0], [3, 4]), math.dist((1,), (4,)), math.fmod(-7, 3), math.fmod(7.5, -2), math.copysign(3, -0.0), math.copysign(-3, 1))
print(math.modf(3.25), math.modf(-3.25), math.modf(2), math.modf(-0.0), math.modf(math.inf))
print(math.sinh(1), math.tanh(0.5), math.asinh(2), math.acosh(2), math.atanh(0.5), math.log1p(0.1), math.expm1(0.1))
