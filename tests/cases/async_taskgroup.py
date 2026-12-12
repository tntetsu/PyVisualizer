import asyncio


async def job(name, n):
    await asyncio.sleep(n)
    print("done", name)
    return name


async def failing():
    await asyncio.sleep(0.15)
    raise KeyError("x")


async def main():
    async with asyncio.TaskGroup() as tg:
        t1 = tg.create_task(job("a", 0.2))
        t2 = tg.create_task(job("b", 0.1))
    print(t1.result(), t2.result())
    try:
        async with asyncio.TaskGroup() as tg:
            tg.create_task(job("c", 0.1))
            tg.create_task(failing())
            tg.create_task(job("d", 0.3))
    except ExceptionGroup as eg:
        print("group", len(eg.exceptions), type(eg.exceptions[0]).__name__)
    # コルーチンをそのまま渡すと、CPython はタスクにする順が決まらない（集合に入れてから作る）。先にタスクにして渡す
    jobs = [asyncio.create_task(job("e", 0.3)), asyncio.create_task(job("f", 0.1)), asyncio.create_task(job("g", 0.2))]
    for coro in asyncio.as_completed(jobs):
        r = await coro
        print("first", r)


asyncio.run(main())
