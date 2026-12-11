# TaskGroup の取り消し・BaseException（ADR-020）。出力だけを比べる：TaskGroup が __aexit__ で止まっている間の
# 状態（tasks=1 cancelling）を、CPython は止まった後に見るが、PyVisualizer は止まる前の最後のイベントで見るため
import asyncio


async def nap():
    await asyncio.sleep(1)


class Stop(BaseException):
    pass


async def grouped():
    async with asyncio.TaskGroup() as tg:
        tg.create_task(nap())
        await asyncio.sleep(1)


async def stop_later():
    await asyncio.sleep(0.1)
    raise Stop()


async def main():
    outer = asyncio.create_task(grouped())
    await asyncio.sleep(0)
    outer.cancel()
    try:
        await outer
    except asyncio.CancelledError:
        print("group cancelled", outer.cancelled())
    try:
        async with asyncio.TaskGroup() as tg:
            tg.create_task(nap())
            raise Stop()
    except BaseExceptionGroup as eg:
        print("group base error", type(eg).__name__, type(eg.exceptions[0]).__name__)
    try:
        async with asyncio.TaskGroup() as tg:
            tg.create_task(stop_later())
            tg.create_task(nap())
    except BaseExceptionGroup as eg:
        print("group child base error", type(eg).__name__, type(eg.exceptions[0]).__name__)
    try:
        async with asyncio.TaskGroup() as tg:
            tg.create_task(nap())
            raise SystemExit(3)
    except SystemExit as e:
        print("group exit", e.args)


asyncio.run(main())
