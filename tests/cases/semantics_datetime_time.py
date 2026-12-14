# datetime.time（ADR-046）
import datetime
from datetime import time, date

t = time(9, 5)
print(t, repr(t), t.hour, t.minute, t.second, t.microsecond)
print(repr(time()), repr(time(9, 5, 7)), repr(time(9, 5, 7, 10)), str(time(9, 5, 7, 10)))
print(time(hour=13, minute=30).isoformat(), t.strftime("%H時%M分 %I %p"), f"{t:%H:%M}", f"[{t}]")
print(t < time(10), t == time(9, 5, 0), t != time(9, 6), max(time(8), time(23, 59), time(12)))
print(t.replace(minute=45), {time(1): "a"}[time(1)])
dt = datetime.datetime.combine(date(2026, 12, 14), time(18, 30))
print(dt, repr(dt.time()), dt.time() == time(18, 30))
opening = [time(9), time(13, 30), time(7, 15)]
print(sorted(opening))
print(time(9) == datetime.datetime(2026, 1, 1, 9), "{:%H:%M:%S}".format(time(1, 2, 3)))
