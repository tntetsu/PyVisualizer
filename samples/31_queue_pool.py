import threading
import queue
import time
from concurrent.futures import ThreadPoolExecutor

tasks = queue.Queue(maxsize=2)
results = []


def producer():
    for n in [3, 1, 4]:
        tasks.put(n)
    tasks.put(None)


def consumer():
    while True:
        n = tasks.get()
        if n is None:
            break
        results.append(n * n)


p = threading.Thread(target=producer)
c = threading.Thread(target=consumer)
p.start()
c.start()
p.join()
c.join()
print("queue:", results)


def cube(x):
    time.sleep(0.1 * x)
    return x ** 3


with ThreadPoolExecutor(max_workers=2) as pool:
    futures = [pool.submit(cube, x) for x in [1, 2, 3]]
    print("pool:", [f.result() for f in futures])
