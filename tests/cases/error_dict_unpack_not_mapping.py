# 辞書の ** の後ろが辞書でないと TypeError（ADR-034）
pairs = [("a", 1)]
d = {"b": 2, **pairs}
