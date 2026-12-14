# __getitem__ のないインスタンスに添字を付けると TypeError（ADR-038）
class Box:
    pass


print(Box()[0])
