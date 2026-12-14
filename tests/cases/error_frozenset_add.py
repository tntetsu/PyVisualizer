# frozenset は変えられない：add は AttributeError（ADR-039）
colors = frozenset(["red", "blue"])
colors.add("green")
