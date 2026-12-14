# __format__ が文字列でない値を返すと TypeError（ADR-043）
class Score:
    def __format__(self, spec):
        return 100


print(f"{Score()}")
