# re.error：パターンの誤り（ADR-041）
import re

for pat in ["(a", "a)", "[a", "*a", "a**", r"\1", "(?P<1>a)", "a{2,1}", r"\q", "(?P=x)", "(?z)", "[z-a]", "a\n(b"]:
    try:
        re.compile(pat)
    except re.error as e:
        print(repr(pat), e.msg, e.pos, e.lineno, e.colno)
try:
    re.compile("(?<=a+)b")
except re.error as e:
    print(e.msg, e.pos, e.pattern)
m = re.match(r"(\d+)", "42")
try:
    m.group(3)
except IndexError as e:
    print(type(e).__name__)
print(issubclass(re.error, Exception), re.error)
