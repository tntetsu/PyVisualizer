from dataclasses import dataclass


@dataclass
class P:
    x: int
    y: int = 0


p = P(1, 2, 3)
