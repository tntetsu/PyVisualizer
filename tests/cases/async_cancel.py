import asyncio


async def slow(n):
    try:
        print("slow start", n)
        await asyncio.sleep(10)
        print("never")
    except asyncio.CancelledError:
        print("cancelled", n)
        raise
    finally:
        print("cleanup", n)


async def quick():
    await asyncio.sleep(0.5)
    return "ok"


async def main():
    t = asyncio.create_task(slow(1))
    await asyncio.sleep(0)
    print(t.cancel())
    try:
        await t
    except asyncio.CancelledError:
        print("caught")
    print(t.cancelled(), t.done())
    try:
        await asyncio.wait_for(slow(2), timeout=1)
    except TimeoutError:
        print("timeout")
    r = await asyncio.wait_for(quick(), timeout=1)
    print(r)
    u = asyncio.create_task(slow(3))
    await asyncio.sleep(0.1)
    print("main done")


asyncio.run(main())
print("after run")
