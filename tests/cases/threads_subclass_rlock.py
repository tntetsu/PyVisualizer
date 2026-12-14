import threading

log = []
rlock = threading.RLock()


class Counter(threading.Thread):
    def __init__(self, label, times):
        super().__init__(name=label)
        self.label = label
        self.times = times
        self.done = 0

    def run(self):
        for k in range(self.times):
            self.step(k)

    def step(self, k):
        with rlock:
            with rlock:
                self.done += 1
                log.append((self.label, k))


a = Counter("A", 2)
b = Counter("B", 3)
print(a.name, b.name, a.done)
a.start()
b.start()
a.join()
b.join()
print(a.done, b.done, len(log))
print(sorted(log))
a.name = "renamed"
print(a.name, a.is_alive())
print(rlock.acquire(), rlock.acquire(), rlock.acquire(timeout=0.01))
rlock.release()
rlock.release()
rlock.release()
