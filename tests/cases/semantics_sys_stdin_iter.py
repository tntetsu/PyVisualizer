# for line in sys.stdin・read()（ADR-044）
import sys

first = sys.stdin.readline().strip()
print("first:", first)
total = 0
for line in sys.stdin:
    if line.strip() == "end":
        break
    total += int(line)
print("total:", total)
rest = sys.stdin.read()
print(repr(rest))
print(repr(sys.stdin.read()))
print(repr(sys.stdin.readline(0)), repr(sys.stdin.read(0)), repr(sys.stdin.read(None)))
sys.stdout.writelines(["line a\n", "line b\n"])
