# エラーの文面の型の名前は datetime.date（ADR-047）
import datetime

d = datetime.date(2026, 12, 14)
print(type(d).__name__)
print(d + 1)
