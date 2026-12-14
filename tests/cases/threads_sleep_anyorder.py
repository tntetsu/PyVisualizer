import threading
import time


def worker(name, delay):
    print("start", name)
    time.sleep(delay)
    print("end", name)


a = threading.Thread(target=worker, args=("a", 0.2))
b = threading.Thread(target=worker, args=("b", 0.05))
a.start()
b.start()
print("main waits")
a.join(timeout=0.01)
print("a alive", a.is_alive())
a.join()
b.join()
print("done")
