import asyncio


async def work(name, n):
    print("start", name)
    await asyncio.sleep(n)
    print("end", name)
    return name * 2


async def main():
    t = asyncio.create_task(work("a", 0.2))
    print("created")
    c = work("x", 0)
    await c
    r = await asyncio.gather(work("b", 0.1), work("c", 0))
    print(r)
    v = await t
    print(v)
    print(t.done(), t.result())


asyncio.run(main())
