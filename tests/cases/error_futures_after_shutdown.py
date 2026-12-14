from concurrent.futures import ThreadPoolExecutor

with ThreadPoolExecutor(1) as ex:
    f = ex.submit(int, "3")
print(f.result())
ex.submit(int, "4")
