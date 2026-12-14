# Lock を待っているスレッドに、手放したときに渡す・timeout で諦める・kwargs・daemon の代入・enumerate（ADR-048）
import threading
import time

lock = threading.Lock()
log = []


class Counter:
    def __init__(self):
        self.n = 0


class Box:
    def __init__(self):
        self.inner = Counter()


box = Box()
boxes = [Counter()]


def holder():
    with lock as got:
        log.append(("holder", got))
        time.sleep(0.05)
        box.inner.n += 1
        boxes[0].n += 1


def waiter(tag, extra=0):
    time.sleep(0.01)
    ok = lock.acquire(timeout=0.01)
    log.append((tag, "timeout", ok))
    with lock:
        box.inner.n += 1 + extra
        boxes[0].n += 1
        log.append((tag, "got"))


h = threading.Thread(target=holder)
w = threading.Thread(target=waiter, args=("w",), kwargs={"extra": 1})
w.daemon = False
h.start()
w.start()
names = sorted(t.name for t in threading.enumerate())
print(names)
h.join()
w.join()
print(log)
print(box.inner.n, boxes[0].n, w.daemon)
