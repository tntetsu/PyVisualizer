# class N(int, Enum) の値が整数にできなければ ValueError（ADR-029）
from enum import Enum


class Size(int, Enum):
    SMALL = 1
    LARGE = "big"
