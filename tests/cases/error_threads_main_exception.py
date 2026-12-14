import threading
import time


def worker():
    time.sleep(0.05)
    print("worker done")


threading.Thread(target=worker).start()
print("main start")
x = 1 / 0
