# sys の標準入出力・setrecursionlimit・exit（ADR-044）
import sys

n = int(sys.stdin.readline())
nums = list(map(int, sys.stdin.readline().split()))
print(n, sum(nums))
name = input()
print("hi", name)
rest = sys.stdin.readlines()
print(rest)
print(repr(sys.stdin.readline()))
sys.stdout.write("written\n")
print(sys.stdout.write("abc"), end="!\n")
print(sys.maxsize, sys.getrecursionlimit(), len(sys.argv) >= 1)
print(repr(sys.stdin), sys.stdin.name)
sys.setrecursionlimit(5000)


def depth(k):
    if k == 0:
        return 0
    return 1 + depth(k - 1)


print(depth(3000), sys.getrecursionlimit())
try:
    sys.stdin.write("x")
except Exception as e:
    print(type(e).__name__, isinstance(e, OSError), isinstance(e, ValueError))
try:
    sys.setrecursionlimit(0)
except ValueError:
    print("ValueError")
try:
    sys.exit(3)
except SystemExit as e:
    print("exit", e.code)
