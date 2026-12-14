# 数・文字列でない値に書式指定を付けると TypeError（ADR-043）
result = None
print(f"[{result:>8}]")
