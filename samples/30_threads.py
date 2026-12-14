import threading

count = 0
safe = 0
lock = threading.Lock()
done = []


def work(name, times):
    global count, safe
    for i in range(times):
        count += 1
        with lock:
            safe += 1
    done.append(name)


a = threading.Thread(target=work, args=("a", 3))
b = threading.Thread(target=work, args=("b", 3))
a.start()
b.start()
print("main waits")
a.join()
b.join()
print("done:", sorted(done))
print("count:", count, "safe:", safe)
