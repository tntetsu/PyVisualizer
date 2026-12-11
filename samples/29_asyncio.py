import asyncio


async def download(name, seconds):
    print("start", name)
    await asyncio.sleep(seconds)
    print("done", name)
    return len(name)


async def producer(q):
    for item in ["a", "b", "c"]:
        await q.put(item)
        print("put", item)
    await q.put(None)


async def consumer(q):
    got = []
    while True:
        item = await q.get()
        if item is None:
            break
        got.append(item)
        await asyncio.sleep(0.1)
    return got


async def main():
    sizes = await asyncio.gather(download("page", 0.2), download("img", 0.1))
    print(sizes)
    q = asyncio.Queue(maxsize=1)
    _, got = await asyncio.gather(producer(q), consumer(q))
    print(got)


asyncio.run(main())
