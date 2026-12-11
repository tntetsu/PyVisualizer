import asyncio


async def bad(n):
    await asyncio.sleep(0.1 * n)
    raise ValueError(f"bad {n}")


async def good(n):
    await asyncio.sleep(0.1 * n)
    return n


async def main():
    try:
        await bad(1)
    except ValueError as e:
        print("caught", e)
    t = asyncio.create_task(bad(2))
    try:
        await t
    except ValueError as e:
        print("task", e)
    print(type(t.exception()).__name__)
    res = await asyncio.gather(good(1), bad(1), good(2), return_exceptions=True)
    print([type(x).__name__ for x in res])
    try:
        await asyncio.gather(good(1), bad(2))
    except ValueError as e:
        print("gather", e)
    return "finished"


print(asyncio.run(main()))
