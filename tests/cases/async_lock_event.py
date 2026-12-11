import asyncio

count = 0


async def add(lock, name):
    global count
    async with lock:
        v = count
        await asyncio.sleep(0.1)
        count = v + 1
        print(name, count)


async def waiter(ev, name):
    print(name, "waiting")
    await ev.wait()
    print(name, "woke")


async def main():
    lock = asyncio.Lock()
    await asyncio.gather(add(lock, "a"), add(lock, "b"), add(lock, "c"))
    print(lock.locked(), count)
    ev = asyncio.Event()
    ts = [asyncio.create_task(waiter(ev, n)) for n in ["x", "y"]]
    await asyncio.sleep(0.2)
    print(ev.is_set())
    ev.set()
    await asyncio.gather(*ts)
    print(ev.is_set())


asyncio.run(main())
