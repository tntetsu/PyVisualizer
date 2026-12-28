"""CPython 3.12 にある名前の表（src/engine/known-names.js）を作る（ADR-051）。

    python3 tests/tools/known_names.py > src/engine/known-names.js

まだ対応していない名前と、書き間違いの名前を見分けるために使う。対応するモジュールを足したら、MODULES に足して作り直す。
"""
import builtins
import importlib
import sys
import types

MODULES = """math random time datetime collections copy statistics string asyncio enum dataclasses abc heapq itertools
functools typing json re sys bisect operator threading queue concurrent.futures""".split()

# 属性の名前も見分けるクラス（エンジンにあるもの）。同じ名前のクラス（asyncio と threading の Event など）は合わせる
CLASSES = set("""Task Future Queue LifoQueue PriorityQueue Lock RLock Event Condition Semaphore BoundedSemaphore TaskGroup Thread
ThreadPoolExecutor Counter defaultdict deque date datetime time timedelta Enum IntEnum StrEnum Match Pattern partial TypeVar""".split())
# どのモジュールにもある名前
COMMON = '__all__ __builtins__ __cached__ __doc__ __file__ __loader__ __name__ __package__ __spec__'.split()

OBJECT = set(dir(object))


def public(names):
    """_ で始まる内部の名前を除く（__name__ の形は残す）"""
    return [n for n in names if not n.startswith('_') or (n.startswith('__') and n.endswith('__'))]


def func():
    pass


def gen():
    yield


async def coro():
    pass


c = coro()
TYPES = {
    'function': func, 'builtin_function_or_method': len, 'method': 'x'.join, 'generator': gen(), 'coroutine': c, 'module': sys,
    'type': type, 'property': property(), 'staticmethod': staticmethod(func), 'classmethod': classmethod(func), 'traceback': types.TracebackType,
}
c.close()

classes = {k: public(set(dir(v)) - OBJECT) for k, v in TYPES.items()}
modules = {}
for name in MODULES:
    m = importlib.import_module(name)
    modules[name] = public(set(dir(m)) - set(COMMON))
    for n in public(dir(m)):
        v = getattr(m, n)
        if n in CLASSES and isinstance(v, type):
            classes[n] = sorted(set(classes.get(n, [])) | set(public(set(dir(v)) - OBJECT)))
classes['RLock'] = classes['Lock'] = sorted(set(classes['Lock']) | set(public(set(dir(importlib.import_module('threading').Lock())) - OBJECT)))

print('/**')
print(' * known-names.js — CPython 3.12 にある名前の表（ADR-051）。手で書かない：python3 tests/tools/known_names.py > src/engine/known-names.js')
print(' * まだ対応していない名前（「Python にはありますが、まだ対応していません」）と、書き間違いの名前を見分けるために使う。')
print(f' * 作ったときの版：CPython {sys.version.split()[0]}')
print(' */')
print('const set = (s) => new Set(s.split(\' \'));')
print('/** 標準ライブラリのモジュール */')
print(f"export const STDLIB_MODULES = set('{' '.join(sorted(n for n in sys.stdlib_module_names if not n.startswith('_')))}');")
print('/** 組み込みの名前（モジュールの最上位にあるものも） */')
names = set(public(dir(builtins))) | {'__file__', '__doc__', '__spec__', '__loader__', '__package__', '__builtins__', '__annotations__'}
print(f"export const BUILTIN_NAMES = set('{' '.join(sorted(names))}');")
print('/** どのモジュールにもある名前 */')
print(f"export const COMMON_MODULE_NAMES = set('{' '.join(COMMON)}');")
print('/** モジュール → その中の名前（上のものは除く） */')
print('export const MODULE_NAMES = {')
for k in modules:
    print(f"  '{k}': set('{' '.join(sorted(modules[k]))}'),")
print('};')
print('/** 組み込みの型・標準ライブラリのクラス → 属性の名前（dir(object()) にあるものは除く） */')
print('export const CLASS_NAMES = {')
for k in sorted(classes):
    if classes[k]:
        print(f"  '{k}': set('{' '.join(sorted(classes[k]))}'),")
print('};')
