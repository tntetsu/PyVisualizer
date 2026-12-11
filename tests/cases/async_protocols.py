import asyncio


class Ticker:
    def __init__(self, n):
        self.n = n
        self.i = 0

    def __aiter__(self):
        return self

    async def __anext__(self):
        if self.i >= self.n:
            raise StopAsyncIteration
        await asyncio.sleep(0)
        self.i += 1
        return self.i


class Res:
    async def __aenter__(self):
        print("enter")
        return "res"

    async def __aexit__(self, et, e, tb):
        print("exit", et is None)
        return False


async def main():
    async for v in Ticker(3):
        print("tick", v)
    async with Res() as r:
        print("using", r)
    try:
        async with Res() as r:
            raise ValueError("boom")
    except ValueError:
        print("propagated")
    name = asyncio.current_task().get_name()
    print(name)


asyncio.run(main())
