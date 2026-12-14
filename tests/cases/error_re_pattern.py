# 捕まえない re.error（ADR-041）
import re

words = re.findall(r"(\w+", "a b c")
print(words)
