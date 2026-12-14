# concurrent.futures の ThreadPoolExecutor・Future・as_completed・wait（ADR-048 の段階 2）
import threading
import time
import concurrent.futures
from concurrent.futures import ThreadPoolExecutor, as_completed, wait, FIRST_COMPLETED


def square(x):
    return x * x


def who(x):
    return threading.current_thread().name, x


def bad(x):
    raise ValueError(f"bad {x}")


ex = ThreadPoolExecutor(max_workers=1)
fs = [ex.submit(who, i) for i in range(3)]
print([f.result() for f in fs])
print(fs[0].done(), fs[0].running(), fs[0].cancelled(), fs[0].exception())
fb = ex.submit(bad, 1)
try:
    fb.result()
except ValueError as e:
    print("ValueError", e, type(fb.exception()).__name__)
ex.shutdown()
try:
    ex.submit(square, 2)
except RuntimeError as e:
    print("RuntimeError")

with ThreadPoolExecutor(1, thread_name_prefix="w") as pool:
    print(list(pool.map(square, [1, 2, 3])))
    print(list(pool.map(pow, [2, 3], [5, 2])))
    futs = [pool.submit(square, n) for n in [4, 5, 6]]
    got = []
    for f in as_completed(futs):
        got.append(f.result())
    print(sorted(got))
    done, not_done = wait(futs)
    print(len(done), len(not_done))
    res = wait([pool.submit(who, 7)], return_when=FIRST_COMPLETED)
    print(len(res.done), len(res.not_done), res.done.pop().result())
    try:
        for r in pool.map(bad, [1, 2]):
            print("no", r)
    except ValueError as e:
        print("map", e)

f = concurrent.futures.Future()
print(f.cancel(), f.cancelled(), f.done())
try:
    f.result()
except concurrent.futures.CancelledError as e:
    print("CancelledError", repr(e), isinstance(e, Exception))
print(concurrent.futures.TimeoutError is TimeoutError)
calls = []
with ThreadPoolExecutor(1) as pool2:
    g = pool2.submit(square, 9)
    g.result()
    g.add_done_callback(lambda fut: calls.append(fut.result()))
print(calls)
left = ThreadPoolExecutor(2)
print(left.submit(square, 11).result())
reuse = ThreadPoolExecutor(2)
first = reuse.submit(who, 1).result()
time.sleep(0.05)
second = reuse.submit(who, 2).result()
print(first, second)
print(sorted(t.name for t in threading.enumerate() if t.name.startswith("ThreadPoolExecutor-3")))
reuse.shutdown()
