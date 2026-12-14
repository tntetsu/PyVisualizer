import threading

lock = threading.Lock()
rlock = threading.RLock()
t = threading.Thread(target=print, args=("hi",))
try:
    t.join()
except RuntimeError as e:
    print("join:", type(e).__name__)
t.start()
t.join()
try:
    t.start()
except RuntimeError as e:
    print("start:", type(e).__name__)
try:
    lock.release()
except RuntimeError as e:
    print("release:", type(e).__name__)
try:
    rlock.release()
except RuntimeError as e:
    print("rlock:", type(e).__name__)
try:
    threading.current_thread().join()
except RuntimeError as e:
    print("self:", type(e).__name__)
try:
    t.daemon = True
except RuntimeError as e:
    print("daemon:", type(e).__name__)
try:
    lock.acquire(False, 1)
except ValueError as e:
    print("acquire:", type(e).__name__)
try:
    lock.acquire(timeout=-2)
except ValueError as e:
    print("timeout:", type(e).__name__)
