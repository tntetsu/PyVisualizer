import asyncio


async def quick(x):
    return x * 2


async def slow(x):
    await asyncio.sleep(1)
    return x


async def nap():
    await asyncio.sleep(1)


async def fail_after(delay, msg):
    await asyncio.sleep(delay)
    raise ValueError(msg)


async def stubborn():
    try:
        await asyncio.sleep(1)
    except asyncio.CancelledError:
        return "kept"


async def angry():
    try:
        await asyncio.sleep(1)
    except asyncio.CancelledError:
        raise ValueError("inner")


async def self_wait():
    await asyncio.current_task()


class NotManager:
    pass


class NoNext:
    def __aiter__(self):
        return self


class BadNext:
    def __aiter__(self):
        return self

    async def __anext__(self):
        raise ValueError("bad")


async def main():
    t = asyncio.create_task(quick(1))
    t.add_done_callback(lambda f: print("callback", f.result()))
    await t
    await asyncio.sleep(0)

    early = asyncio.create_task(nap())
    print("cancel before start", early.cancel())
    try:
        await early
    except asyncio.CancelledError:
        print("early cancelled", early.cancelled())

    for bad in [1, None]:
        try:
            asyncio.create_task(bad)
        except TypeError as e:
            print("create_task", type(e).__name__)
        try:
            asyncio.ensure_future(bad)
        except TypeError as e:
            print("ensure_future", type(e).__name__)

    try:
        await asyncio.create_task(self_wait())
    except RuntimeError as e:
        print("self wait", type(e).__name__)

    print("empty gather", await asyncio.gather())
    g = asyncio.gather(slow(1), slow(2))
    await asyncio.sleep(0)
    print("gather cancel", g.cancel())
    try:
        await g
    except asyncio.CancelledError:
        print("gather cancelled")
    print("gather cancel again", g.cancel())

    try:
        await asyncio.gather(fail_after(0.1, "first"), fail_after(0.2, "second"))
    except ValueError as e:
        print("gather error", e)
    await asyncio.sleep(0.3)

    done = asyncio.create_task(quick(5))
    await asyncio.sleep(0)
    print("wait_for done", await asyncio.wait_for(done, 0))
    try:
        await asyncio.wait_for(nap(), 0)
    except TimeoutError:
        print("wait_for zero timeout")
    s = asyncio.create_task(stubborn())
    await asyncio.sleep(0)
    print("wait_for zero stubborn", await asyncio.wait_for(s, 0))
    try:
        a = asyncio.create_task(angry())
        await asyncio.sleep(0)
        await asyncio.wait_for(a, 0)
    except ValueError as e:
        print("wait_for zero error", e)
    try:
        await asyncio.wait_for(fail_after(0.1, "inner"), 1)
    except ValueError as e:
        print("wait_for error", e)

    q = asyncio.Queue()
    getter = asyncio.create_task(q.get())
    await asyncio.sleep(0)
    getter.cancel()
    try:
        await getter
    except asyncio.CancelledError:
        print("getter cancelled", q.empty())
    q2 = asyncio.Queue(maxsize=1)
    q2.put_nowait(1)
    putter = asyncio.create_task(q2.put(2))
    await asyncio.sleep(0)
    putter.cancel()
    try:
        await putter
    except asyncio.CancelledError:
        print("putter cancelled", q2.qsize())

    lock = asyncio.Lock()
    await lock.acquire()
    waiter = asyncio.create_task(lock.acquire())
    await asyncio.sleep(0)
    waiter.cancel()
    try:
        await waiter
    except asyncio.CancelledError:
        print("lock waiter cancelled", lock.locked())
    lock.release()

    for obj in [q, asyncio.Event(), lock, asyncio.TaskGroup(), t]:
        print(type(obj).__name__, hasattr(obj, "nothing"))

    c = quick(1)
    c.close()
    print("closed")

    try:
        async with NotManager():
            pass
    except TypeError as e:
        print("async with", type(e).__name__)
    try:
        async for x in NotManager():
            pass
    except TypeError as e:
        print("async for", type(e).__name__)
    try:
        async for x in NoNext():
            pass
    except TypeError as e:
        print("async for no next", type(e).__name__)
    try:
        async for x in BadNext():
            pass
    except ValueError as e:
        print("async for error", e)
    try:
        await 3
    except TypeError as e:
        print("await int", type(e).__name__)


asyncio.run(main())
