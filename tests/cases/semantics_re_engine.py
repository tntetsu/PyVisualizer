# re の照合の細かい所を CPython と比べる（ADR-041）
import re

cases = [
    (r"a+?", "aaa"), (r"a*?b", "aab"), (r"a{2,3}?", "aaaa"), (r"(ab)+?c", "ababc"), (r"(?:ab){2,}?", "ababab"),
    (r"a++a", "aaa"), (r"(?:ab)++a", "ababa"), (r"(?:a|bc)++d", "abcd"), (r"(?>a+)b", "aab"), (r"(?>a|ab)c", "abc"),
    (r"(a)?(?(1)b|c)", "ab"), (r"(a)?(?(1)b|c)", "c"), (r"(?P<x>a)?(?(x)b)", "b"), (r"(?<!x)y", "xy zy"), (r"(?<=ab)c", "abc"),
    (r"(?!ab)a\w", "ab ac"), (r"(?=(\d+))\w", "x12"), (r"(a|ab)(c|bcd)(d*)", "abcd"), (r"(a*)*", "b"), (r"(a|)*", "aa"),
    (r"((a)|b)+", "ab"), (r"(?:(a)|b)*", "ab"), (r"(\w)\1", "abccd"), (r"(?i)(a)\1", "aA"), (r"(?i)[^a]", "Ab"),
    (r"(?i)[k-m]+", "KLmn"), (r"(?x) a b  # comment", "ab"), (r"(?s:.)(?-s:.)?", "\n\n"), (r"(?m)^b", "a\nb"), (r"(?a)\w+", "é_x"),
    (r"x$", "x\n"), (r"x\Z", "x\n"), (r"\Ax", "x"), (r"\B\w", "ab"), (r"\bb", "a b"), (r"[\d\s]+", "1 2a"), (r"[^\D]+", "a12"),
    (r"[a\-z]+", "a-z"), (r"[\]]", "]"), (r"[\x41-\x43]+", "ABCD"), (r"あ+", "ああい"), (r"\x41\101\0", "AA\0"), (r"\.\*", ".*"),
    (r"a{,2}", "aaa"), (r"a{1", "a{1"), (r"a{}", "a{}"), (r"[\w.-]+", "a.b-c d"), (r"\S+\s*", "ab  cd"), (r"\W+", "a, b"),
    (r"(?#note)a", "a"), (r"(a)|b", "b"), (r"(?:x|(y))+", "xyx"), (r"(\d)(?:,(\d))*", "1,2,3"), (r"(a)(?:b|(c))", "ac"),
]
for pat, s in cases:
    m = re.search(pat, s)
    print(repr(pat), m and (m.span(), m.groups(), m.lastindex))
bad = ["(?", "(?P", "(?Px", "(?<x", "(?P<a>x)(?P<a>y)", "(?P<>x)", "(?P=1)", "(?(x)a)", "(?(0)a)", "(a)(?(1)b|c|d)", "(?i-i:a)",
       "(?-q:a)", "(?a-a:x)", "a(?i)b", "(?x", "(?#abc", "x{3,2}", r"[\d-z]", r"\x4", r"\u12", r"\777", r"[\777]", "(?<=(a)\\1)b",
       "(?L)a", "(?au)a", "(?i", "(?-", "(?-i", "(?-i)", "(?i-", "(?q)", "(?<q)", "+", "\\", "[", "[^]", "(?P<a>a)(?P=a", "(a)\\2"]
for pat in bad:
    try:
        re.compile(pat)
        print(repr(pat), "ok")
    except re.error as e:
        print(repr(pat), e.msg, e.pos)
for tmpl in [r"\g<1>", r"\g<x>", r"\g<9>", r"\g", r"\g<", r"\9", r"\q", r"\n\t\\", r"\012", r"\0", r"\11"]:
    try:
        print(repr(tmpl), repr(re.sub(r"(?P<x>a)", tmpl, "a")))
    except (re.error, IndexError) as e:
        print(repr(tmpl), type(e).__name__, getattr(e, "msg", ""))
m = re.search(r"(\w+) (\w+)", "hello world")
print(m[0], m[1], m.expand(r"\2 \1"), m.regs, m.re.pattern, m.string, m.pos, m.endpos)
print(re.compile("a", re.S | re.X | re.A), re.compile("(?im)a"), re.compile("a", re.U).flags, re.purge())
print(re.compile(r"\d").search("a1b", 2), re.compile(r"\d").search("a12", -5, 99), re.compile("a").findall("aaa", 1, 2))
print(re.compile("(a)(b)").subn(r"\2\1", "abab", 1), re.compile(",").split("a,b,c", 1), re.compile("a").fullmatch("ab", 0, 1))
print(re.split(r"\b", "hi you"), re.findall(r"(a)(b)?", "ab a"), re.compile(re.compile("x")).pattern)
for bad_arg in [lambda: re.search(5, "a"), lambda: re.search("a", 5), lambda: re.compile(re.compile("x"), re.I),
                lambda: re.sub("a", lambda m: 1, "a"), lambda: re.search("a", "a", "x"), lambda: m.group("nope")]:
    try:
        bad_arg()
    except (TypeError, ValueError, IndexError) as e:
        print(type(e).__name__)
print(re.search(r"(a)(?<=\1)b", "ab"), re.search(r"(a)?x(?<=(?(1)x|x))y", "axy"))
print(re.findall(r"[\U00000041-\U00000043]", "ABCD"), re.findall(r"(?:a|[bc])+", "abcd"), re.search(r"(?:ab)+?c", "abab"))
print(re.search(r"(?:ab|c)*?d", "abcabd"), re.search(r"(?:ab|c){2,}?d", "abd"), re.compile(r"\d").sub("#", "a1b2"))
for pat in [r"[\8]", "a{4294967296}", r"(a)?(?<=(?(1)a))b"]:
    try:
        re.compile(pat)
    except re.error as e:
        print(e.msg, e.pos)
    except OverflowError as e:
        print(type(e).__name__)
try:
    re.search("a", "b", 0, 1)
except TypeError as e:
    print(type(e).__name__)
print(re.findall(r"[\101\102]", "ABC"), re.search(r"(?:ab)+c", "abab"))
