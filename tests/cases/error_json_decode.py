# 捕まえない JSONDecodeError（CPython は json.decoder.JSONDecodeError と表示する。ADR-040）
import json

config = json.loads('{"debug": true, "level": 3,}')
print(config)
