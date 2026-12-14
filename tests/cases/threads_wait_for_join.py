# Condition.wait_for が条件を待つ回り・Queue.join の待ち・shutdown(cancel_futures=True)（ADR-048 の段階 2）
import threading
import queue
import time
from concurrent.futures import ThreadPoolExecutor

cond = threading.Condition()
count = 0


def bump():
    global count
    for _ in range(3):
        time.sleep(0.1)
        with cond:
            count += 1
            cond.notify_all()


t = threading.Thread(target=bump)
t.start()
with cond:
    ok = cond.wait_for(lambda: count >= 3)
print("wait_for:", ok, count)
t.join()

with cond:
    late = cond.wait_for(lambda: count >= 10, timeout=0.25)
print("timeout:", late, count)

jobs = queue.Queue()
done = []


def worker():
    while True:
        n = jobs.get()
        time.sleep(0.05)
        done.append(n)
        jobs.task_done()


w = threading.Thread(target=worker, daemon=True)
w.start()
for n in [1, 2, 3]:
    jobs.put(n)
jobs.join()
print("join:", done)


def slow(x):
    time.sleep(0.2)
    return x


pool = ThreadPoolExecutor(max_workers=1)
fs = [pool.submit(slow, x) for x in [1, 2, 3]]
time.sleep(0.05)
pool.shutdown(cancel_futures=True)
print("cancel:", [f.cancelled() for f in fs])
print("result:", fs[0].result(timeout=-1))
