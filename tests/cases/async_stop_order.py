# run() は、main が終わった回りを終えたら止める。その回りの途中で待ち行列に入った物は動かさない（CPython の _run_once。ADR-020）
import asyncio


async def spin(name):
    for i in range(4):
        print(name, i)
        await asyncio.sleep(0)


async def main():
    asyncio.create_task(spin("a"))
    await asyncio.sleep(0)
    print("main done")


asyncio.run(main())
