# readline() の文字数に整数でない値を渡す（ADR-044）
import sys

sys.stdin.readline(1.5)
