import threading

lock = threading.Lock()
lock.acquire(timeout=-2)
