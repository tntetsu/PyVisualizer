import asyncio


async def producer(q, n):
    for i in range(n):
        await q.put(i)
        print("put", i, q.qsize())
    await q.put(None)


async def consumer(q, name):
    total = 0
    while True:
        item = await q.get()
        if item is None:
            q.task_done()
            break
        print(name, "got", item)
        total += item
        await asyncio.sleep(0.1)
        q.task_done()
    return total


async def main():
    q = asyncio.Queue(maxsize=2)
    p = asyncio.create_task(producer(q, 5))
    c = asyncio.create_task(consumer(q, "c1"))
    await q.join()
    print("joined", q.empty())
    print(await c)
    await p


asyncio.run(main())
