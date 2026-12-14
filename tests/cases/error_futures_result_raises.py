from concurrent.futures import ThreadPoolExecutor


def bad():
    raise KeyError("k")


with ThreadPoolExecutor(1) as ex:
    f = ex.submit(bad)
    print(f.result())
