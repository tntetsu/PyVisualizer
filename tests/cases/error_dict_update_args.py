# update に位置引数を 2 つ渡すと TypeError（ADR-031）
d = {"a": 1}
d.update({"b": 2}, {"c": 3})
