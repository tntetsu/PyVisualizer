# __eq__ だけを書いたクラスは、dict のキーにできない（CPython は __hash__ を None にする。ADR-017）
class Card:
    def __init__(self, n):
        self.n = n

    def __eq__(self, other):
        return self.n == other.n


print(Card(1) == Card(1))
d = {Card(1): "one"}
