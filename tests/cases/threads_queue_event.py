# queue の生産者と消費者・Event・Condition.wait_for・Semaphore・LifoQueue・PriorityQueue（ADR-048 の段階 2）
import threading
import queue
import time

q = queue.Queue(maxsize=2)
ready = threading.Event()
cond = threading.Condition()
sem = threading.BoundedSemaphore(2)
puts = []
gots = []
items = []


def producer(n):
    for i in range(n):
        q.put(i * 10)
        puts.append(i)
    q.put(None)


def consumer():
    while True:
        x = q.get()
        if x is None:
            q.task_done()
            break
        with sem:
            gots.append(x)
        q.task_done()
    ready.set()


p = threading.Thread(target=producer, args=(5,))
c = threading.Thread(target=consumer)
p.start()
c.start()
flag = ready.wait()
q.join()
p.join()
c.join()
print(flag, puts, gots, q.qsize(), q.empty(), q.full())


def waiter():
    with cond:
        got = cond.wait_for(lambda: len(items) >= 3)
        print("ready", got, items)


w = threading.Thread(target=waiter)
w.start()
for k in range(3):
    with cond:
        items.append(k)
        cond.notify_all()
w.join()

lq = queue.LifoQueue()
pq = queue.PriorityQueue()
for v in [(3, "c"), (1, "a"), (2, "b"), (1, "z")]:
    lq.put(v)
    pq.put(v)
print([lq.get() for _ in range(4)])
print([pq.get_nowait() for _ in range(4)])
try:
    q.get(timeout=0.01)
except queue.Empty as e:
    print("Empty", repr(e), str(e) == "", isinstance(e, Exception))
small = queue.Queue(1)
small.put_nowait("x")
try:
    small.put("y", block=False)
except queue.Full as e:
    print("Full", repr(e))
ev = threading.Event()
print(ev.is_set(), ev.wait(0.01), ev.wait(timeout=-1))
ev.set()
print(ev.is_set(), ev.wait())
ev.clear()
print(ev.is_set())
s = threading.Semaphore(0)
print(s.acquire(blocking=False), s.acquire(timeout=0.01))
s.release(2)
print(s.acquire(), s.acquire(False))
with cond:
    print(cond.wait(0.01))
c2 = threading.Condition(threading.Lock())
with c2:
    c2.notify(2)
    print("notified")
gate = threading.Semaphore(0)
passed = []


def gated():
    gate.acquire()
    passed.append("in")


g = threading.Thread(target=gated)
g.start()
time.sleep(0.01)
gate.release()
g.join()
print(passed)
