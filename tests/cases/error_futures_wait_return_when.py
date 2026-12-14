# wait の return_when に決まった値のほかを渡す（ADR-048 の段階 2）
import time
from concurrent.futures import ThreadPoolExecutor, wait

with ThreadPoolExecutor(max_workers=1) as pool:
    f = pool.submit(time.sleep, 0.1)
    wait([f], return_when="SOMETIME")
