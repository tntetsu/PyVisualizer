# JSON にできない値（ADR-040）
import json

print(json.dumps({"ok": [1, 2]}))
print(json.dumps({"tags": {"a", "b"}}))
