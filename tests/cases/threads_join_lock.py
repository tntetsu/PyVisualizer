import threading

total = 0
lock = threading.Lock()
results = [None] * 3


def work(i, n):
    global total
    s = 0
    for k in range(n):
        s += k
    with lock:
        total += s
    results[i] = s


ts = [threading.Thread(target=work, args=(i, 4 + i)) for i in range(3)]
print([t.name for t in ts])
print(ts[0], ts[0].is_alive(), ts[0].daemon)
for t in ts:
    t.start()
for t in ts:
    t.join()
print(total, results, ts[0].is_alive())
print(threading.current_thread().name, threading.active_count())
print(threading.main_thread() is threading.current_thread())
print(lock.locked(), lock.acquire(blocking=False), lock.locked())
lock.release()
named = threading.Thread(target=work, args=(0, 2), name="worker", daemon=True)
print(named.name, named.daemon, named)
named.start()
named.join()
print(total, results)
