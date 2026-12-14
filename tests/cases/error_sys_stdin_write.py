# 標準入力に書こうとすると io.UnsupportedOperation（ADR-044）
import sys

sys.stdin.write("x")
