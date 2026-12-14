import sys
import threading


def bad(n):
    raise ValueError(f"boom {n}")


def quiet():
    sys.exit(3)


t = threading.Thread(target=bad, args=(1,))
t.start()
t.join()
q = threading.Thread(target=quiet)
q.start()
q.join()
print("after", t.is_alive(), q.is_alive())
