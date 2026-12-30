# py-interpreter: the Python interpreter on its own (library and CLI)

> [日本語](library.md)

The PyVisualizer engine, distributed on its own as a Python interpreter, separate from the visualizer screen ([ADR-019](adr/ADR-019-interpreter-library.md), in Japanese). It runs Python programs **in the browser alone** and returns the execution process (the trace) **at the granularity of each expression evaluation**, so you can build it into your own visualizations, automatic grading, or learning-log analysis.

- Pyodide and Skulpt run Python in the browser but do not expose the execution process. Python Tutor needs CPython on a server, records line by line, and cannot be embedded as a library
- It is the same engine as the PyVisualizer screen (tested against CPython 3.12 for output, exceptions, and the sequence of variable states). The stops of the human-sized step are the same as on the screen
- **In 0.x versions the trace format may change.** To reproduce research results, use a URL pinned to a version

## Usage

### Browser

A single ES module with no other dependencies (the shared core and `@lezer/python` are bundled in).

```html
<script type="module">
  import { run, createDebugger, toJSON } from 'https://tntetsu.github.io/PyVisualizer/lib/py-interpreter-0.1.27.js';

  const result = run('x = 1 + 2 * 3\nprint(x)\n');
  console.log(result.status);        // 'ok'
  console.log(result.output);        // ['7']
  console.log(result.trace.length);  // 24 (events, one per start/end of each evaluation)
</script>
```

| URL | Contents |
|---|---|
| `https://tntetsu.github.io/PyVisualizer/lib/py-interpreter-X.Y.Z.js` | That version (never changes; use this for research) |
| `https://tntetsu.github.io/PyVisualizer/lib/py-interpreter.js` | The latest released version (changes when a new version is released) |
| `https://tntetsu.github.io/PyVisualizer/lib/example.html` | A minimal example (write code, run it, and show the trace as a table; one HTML file) |

### Node

Download `py-interpreter-X.Y.Z.js` from the [GitHub Releases](https://github.com/tntetsu/PyVisualizer/releases) and import it (not on npm yet; Node 22 or later).

```js
import { run } from './py-interpreter-0.1.27.js';
const { status, output, error } = run(source, { stdin: '3\n4\n' });
```

### CLI

`py-interpreter-cli-X.Y.Z.mjs` in the Releases (one file with the library bundled in).

```bash
node py-interpreter-cli-0.1.27.mjs program.py                  # print the output
node py-interpreter-cli-0.1.27.mjs program.py input.txt        # input() reads input.txt line by line
node py-interpreter-cli-0.1.27.mjs program.py --trace out.json # write the trace as JSON (the traceToJSON form)
```

| Option | Meaning |
|---|---|
| `--lang en\|ja` | Language of error messages (default `en`) |
| `--max-steps N` | Maximum number of events to record (default 2,000,000) |
| `--trace FILE` | Write `{ version, status, output, error, trace }` as JSON |
| `--no-env` | With `--trace`, omit the variables (`env`) of each event |
| `--version` | Print the version |

Without an input file, `program.stdin` is read if it exists. The program's output goes to standard output; the error and the number of events go to standard error. Exit code 0 means success, 1 a Python error or the step limit, 2 a usage error. Inside the repository, `node scripts/run.mjs` is the same program.

## API

Only the following exports are promised. The engine's internals (the internal representation of values, the contents of the AST, names starting with `_`) are not.

| Export | Description |
|---|---|
| `run(source, options?)` | Run a program and return the result. **Does not throw on Python errors** |
| `createDebugger(result)` | Make a stepping tool from the result of `run` (also works for a trace that stopped with an error) |
| `toJSON(value)` | Convert a trace value into a fixed JSON form (see "JSON form of values" below) |
| `repr(value)` | The same string as Python's `repr()` |
| `typeName(value)` | The same string as Python's `type(x).__name__` |
| `traceToJSON(trace, options?)` | Convert a whole trace into JSON-ready form (for storing learning logs) |
| `VERSION` | The version (`'0.1.27'`) |
| `BUILD` | Build information `{ version, core, coreCommit, commit, source }` (tag and commit of the shared core, PyVisualizer commit) |

### run(source, options?)

| Option | Default | Meaning |
|---|---|---|
| `maxSteps` | 100,000 | Maximum number of events to record (a stopped trace has exactly the limit or one more). Beyond it, execution stops with `status: 'step-limit'` (guards against infinite loops) |
| `stdin` | `''` | Text that `input()` reads line by line (`EOFError` when it runs out). Each line read also appears in the output, as when typed in a terminal (it shows in `output`) |
| `lang` | `'en'` | Language of error messages. `'en'` gives the same wording as CPython; `'ja'` gives explanations in Japanese for beginners. `str(e)` of exceptions caught with `except` follows this language too |

The result `{ status, source, trace, output, consoleLogs, error }`:

| Field | Description |
|---|---|
| `status` | `'ok'`, `'syntax-error'`, `'runtime-error'` (uncaught exception), `'step-limit'`, or `'internal-error'` (a bug in the engine; please report it) |
| `trace` | Array of events (see "Trace format" below). On errors, the events up to where execution stopped. Empty for syntax errors |
| `output` | Array of output lines (fragments from `print(..., end="")` are joined into lines) |
| `consoleLogs` | Output fragments `{ atIndex, text, eol }`. `atIndex` is the index of the event that printed; `eol: false` marks a fragment that ends mid-line |
| `error` | `null`, or `{ type, message, line, column }`. `type` is the Python exception name (`'ZeroDivisionError'`, `'SyntaxError'`, or the name of a user-defined exception class); `null` for `step-limit` and `internal-error`. `message` is the body only (without the type and line; wording may change between versions). Anything not supported yet is `'NotImplemented'` (for syntax, `status` is `'syntax-error'`). Indentation errors are also `'SyntaxError'` (CPython says `IndentationError`) |

`exit()` and `quit()` end the program normally at that point (`status: 'ok'`). Only usage errors (`source` not a string, an unknown `lang`) throw a `TypeError`.

### createDebugger(result)

A tool to walk the result of `run` forwards and backwards (the trace already exists, so stepping back is instant).

| Operation | Description |
|---|---|
| `stepIn()`, `stepBack()` | Move one event forward / back |
| `stepOver()`, `stepOut()` | Skip the inside of the current node / run until the current function returns |
| `humanStep()`, `humanStepBack()` | Move by the steps a person reads (assignments, conditions, each loop iteration, function calls and returns). Stops at the same places as the step buttons of the PyVisualizer screen. The stops may change between versions |
| `continue(breakpoints)` | Run until a line such as `[{ line: 3 }]` |
| `getCurrentEvent()` | The current event (`null` at the end) |
| `getVariables('local' \| 'all')` | Current variables (name → value; read values with `toJSON` / `repr`) |
| `getCallStack()` | The current call stack |
| `getConsoleOutput()` | Output fragments so far |
| `isDone()` | Whether the end has been reached |
| `cursor`, `trace` | The current position and the trace (read only) |

```js
const dbg = createDebugger(run('total = 0\nfor i in range(3):\n    total += i\n'));
for (dbg.humanStep(); !dbg.isDone(); dbg.humanStep()) {
  const ev = dbg.getCurrentEvent();
  console.log(ev.loc.line, repr(dbg.getVariables('all').total));
}
// 1 0 → 2 0 → 3 0 → 2 0 → 3 1 → 2 1 → 3 3 (stops at each iteration of the for loop)
```

### repr and typeName

`repr` calls `__repr__` of user classes. Calling it does not change the recorded execution (`trace`, `output`): it runs on a throwaway recorder. If `__repr__` raises or does not finish within 10,000 steps, the default form (`<__main__.P object>`) is returned.

## Trace format

`trace` is an array of events. One event is recorded when the evaluation of an expression or statement starts (`enter`) and one when it finishes (`exit`). Each event holds a copy (snapshot) of the variables at that point, so you can go back to any point (omniscient debugging).

| Field | Description |
|---|---|
| `phase` | `'enter'` (evaluation starts) or `'exit'` (finishes) |
| `nodeType` | The kind of node (table below) |
| `loc`, `end` | Source position `{ line, column }` (both 1-based; `end` includes the last character). `end` is set only for expression nodes and is `null` for statements. Cut the source from `loc` to `end` to get the node's text |
| `depth` | Nesting depth of the node |
| `callDepth` | Depth of function calls |
| `callStack` | Call stack `[{ name, loc, args, callId }]` (`callId` is a serial number per call, to tell calls of the same function apart) |
| `env` | Copy of the variables: an array of name → value maps, innermost scope first (the last one holds the module's variables) |
| `value` | Result of the evaluation (`exit` only; read with `toJSON` / `repr`) |
| `matchIdx` | Index of the matching `enter` / `exit` |
| `flow` | Number of the execution flow (only in programs with generators, asyncio tasks or threads; 1 is the main program) |

Other fields (`frameEnvs`, `globalBlockVars`, etc.) are for the screen and are not promised (`traceToJSON` omits them).

### Example: `x = 1 + 2 * 3`

This becomes 16 events.

| Index | phase | nodeType | value |
|---|---|---|---|
| 0 | enter | Program | |
| 1 | enter | ExpressionStatement | |
| 2 | enter | AssignmentExpression | |
| 3 | enter | BinaryExpression (`1 + 2 * 3`) | |
| 4 | enter | Literal | |
| 5 | exit | Literal | `1` |
| 6 | enter | BinaryExpression (`2 * 3`) | |
| 7 | enter | Literal | |
| 8 | exit | Literal | `2` |
| 9 | enter | Literal | |
| 10 | exit | Literal | `3` |
| 11 | exit | BinaryExpression | `6` |
| 12 | exit | BinaryExpression | `7` |
| 13 | exit | AssignmentExpression | `7` |
| 14 | exit | ExpressionStatement | `7` |
| 15 | exit | Program | `7` |

### Node types

Constructs with the same meaning reuse the JavaScript (ESTree) names; Python-specific constructs get new names.

| nodeType | Python |
|---|---|
| `Program` | The whole program |
| `ExpressionStatement` | Expression statements and the outside of assignment statements |
| `AssignmentExpression` | Assignment (`=`, `+=`, etc.; also unpacking and chained assignment) |
| `NamedExpression` | `:=` |
| `Identifier`, `Literal`, `TemplateLiteral` | Names, literals, f-strings |
| `BinaryExpression`, `UnaryExpression`, `LogicalExpression` | Binary operators, unary operators, `and` / `or` |
| `CompareChain` | Comparison chains (`1 < x <= 3`) |
| `ConditionalExpression` | Conditional expressions (`a if c else b`) |
| `CallExpression`, `MemberExpression` | Calls; attributes, subscripts and slices |
| `ArrayExpression`, `TupleExpression`, `DictExpression`, `SetExpression` | list, tuple, dict and set displays |
| `ListComprehension`, `DictComprehension`, `SetComprehension`, `GeneratorExpression` | Comprehensions and generator expressions |
| `ArrowFunctionExpression` | `lambda` |
| `YieldExpression` | `yield`, `yield from` |
| `AwaitExpression` | `await` |
| `IfStatement`, `WhileStatement`, `ForOfStatement` | `if`, `while`, `for` |
| `BreakStatement`, `ContinueStatement`, `ReturnStatement`, `EmptyStatement` | `break`, `continue`, `return`, `pass` |
| `FunctionDeclaration`, `ClassDeclaration`, `DecoratedStatement` | `def`, `class`, decorators |
| `BlockStatement` | Function bodies |
| `TryStatement`, `RaiseStatement`, `AssertStatement` | `try`, `raise`, `assert` |
| `WithStatement`, `MatchStatement`, `DeleteStatement`, `GlobalStatement` | `with`, `match`, `del`, `global` / `nonlocal` |
| `ImportStatement`, `ImportFromStatement` | `import`, `from … import` |
| `LoopBinding` | Assignment to the loop variable at each iteration of `for` and comprehensions (not in the AST; created only when recording) |
| `ExceptBinding` | Where `except` catches an exception |
| `CaseTest`, `CaseBinding` | Where a `case` of `match` is tried / matches |
| `WithBinding` | The assignment of `with … as` |

## JSON form of values

Trace values stay in the engine's internal representation, which is not promised. Read them through `toJSON` / `traceToJSON`, which give the following form (this form is promised).

| Python | JSON |
|---|---|
| `int` (within ±(2^53−1)) | A number (`3`) |
| `int` (larger) | `{"type": "int", "value": "1180591620717411303424"}` |
| `float` | `{"type": "float", "value": 2.5}` (`inf`, `-inf`, `nan` as strings) |
| `str`, `bool`, `None` | A string, a boolean, `null` |
| `list`, `tuple`, `set`, `frozenset`, `deque` | `{"type": "list", "items": [...]}` (only `type` differs; `deque` also has `maxlen`) |
| Named tuples (`namedtuple`, `NamedTuple`) | `{"type": "tuple", "class": "Point", "fields": ["x", "y"], "items": [...]}` (the tuple form plus `class` and `fields`; ADR-023) |
| `dict`, `Counter`, `defaultdict` | `{"type": "dict", "entries": [[key, value], ...]}` (`Counter` etc. add `"subtype": "Counter"`) |
| Instances | `{"type": "object", "class": "Dog", "attrs": {...}}` (`datetime` etc. add `"module"`) |
| Exception instances | `{"type": "exception", "class": "ValueError", "args": [...], "attrs": {...}}` |
| Functions, `lambda` | `{"type": "function", "name": "f"}` (`lambda` is `"<lambda>"`) |
| Built-in functions | `{"type": "builtin_function", "name": "len"}` |
| Classes (including built-in types such as `int`) | `{"type": "class", "name": "Dog"}` |
| Modules | `{"type": "module", "name": "math"}` |
| `range` | `{"type": "range", "start": 0, "stop": 5, "step": 1}` |
| `slice` | `{"type": "slice", "repr": "slice(1, 5, None)"}` (ADR-038) |
| Iterators, generators | `{"type": "generator", "repr": "<generator object gen>"}`, etc. |
| Coroutines, asyncio tasks, etc. | `{"type": "coroutine", "repr": "<coroutine object f>"}`, `{"type": "Task", "repr": "<Task pending name='Task-2' coro=<f()>>"}`, etc. (`Task`, `Future`, `Queue`, `Lock`, `Event`, and `TaskGroup` carry the `repr` of their state at that time) |

An object referenced from two or more places (including cycles) gets `"id": n` at its first occurrence and is written as `{"type": "ref", "id": n}` afterwards. `traceToJSON` numbers objects within one event (identity across events is not recorded).

`traceToJSON(trace, { env: false })` omits `env` from each event. With `env`, the size grows with the number of events times the amount of data in variables (100,000 events can reach hundreds of MB).

## Known Limitations

### Syntax, built-in functions, modules

The following examples produce errors (`tests/library.test.js` checks that the examples here really are unsupported; when one becomes supported, remove it from this table).

| What | Example | Result |
|---|---|---|
| Async generators (`yield` inside `async def`) | `async def f():\n    yield 1` | NotImplemented (not supported) |
| Async comprehensions | `async def f(y):\n    return [x async for x in y]` | NotImplemented (not supported) |
| Complex numbers | `x = 1j` | NotImplemented (not supported) |
| The `@` operator | `x = a @ b` | NotImplemented (not supported) |
| Module names with dots | `import os.path` | ModuleNotFoundError (not supported) |
| `metaclass` other than `ABCMeta` | `class A(metaclass=M): pass` | NotImplemented (not supported) |
| `Flag`, `IntFlag`, and the form `Enum("C", "A B")` | `from enum import Flag\nclass N(Flag):\n    ONE = 1` | NotImplemented (not supported) |
| `slots`, `kw_only` and similar arguments of `dataclass`; `kw_only`, `metadata` and similar arguments of `field` | `from dataclasses import dataclass\n@dataclass(slots=True)\nclass P:\n    x: int` | NotImplemented (not supported) |
| The `type` statement | `type X = int` | NotImplemented (not supported) |
| Reading and writing files | `open("a.txt")` | NotImplemented (not supported) |
| `json.dump` and `json.load` (they use files), and `cls=` in `json` | `import json\njson.dump([1], None)` | NotImplemented (not supported) |
| Modules other than these 24 (and `__future__`): `math`, `random`, `time`, `datetime`, `collections`, `copy`, `statistics`, `string`, `asyncio`, `threading`, `queue`, `concurrent.futures`, `enum`, `dataclasses`, `abc`, `heapq`, `itertools`, `functools`, `typing`, `json`, `re`, `sys`, `bisect`, `operator` | `import os` | ModuleNotFoundError |
| `\N{name}` in regular expressions | `import re\nre.compile(r"\N{EM DASH}")` | NotImplemented (not supported) |
| `eval`, `exec`, `compile` | `eval("1")` | NotImplemented (not supported) |
| `complex` | `complex(1, 2)` | NotImplemented (not supported) |
| `bytes` literals | `x = b"ab"` | NotImplemented (not supported) |
| `bytearray`, `memoryview` | `bytearray(2)` | NotImplemented (not supported) |
| Exception groups (`except*`) | `try:\n    pass\nexcept* ValueError:\n    pass` | NotImplemented (not supported) |
| Type parameters (Python 3.12) | `def f[T](x): return x` | NotImplemented (not supported) |
| `dir()` of a function, an enum mixed with `int` or `str`, a named tuple, a class with `__slots__`, etc. | `dir(print)` | NotImplemented (not supported) |
| `vars()` of a class or module | `class A:\n    pass\nvars(A)` | NotImplemented (not supported) |
| `ascii` | `ascii("a")` | NotImplemented (not supported) |
| `aiter`, `anext` | `anext(iter([]))` | NotImplemented (not supported) |

Using a name that Python has but this interpreter does not support yet (a built-in, a method or attribute, or a name in a supported module) stops with `… exists in Python, but it is not supported yet` (the type is `NotImplemented`, which the program's `except` does not catch; `from … import` raises `ImportError`). A name that Python does not have is a misspelling and gives `AttributeError` or `NameError` ([ADR-051](adr/ADR-051-unsupported-names.md), in Japanese).

Among the special methods of user classes, `__del__`, `__getattribute__`, and `__new__` of an enum stop with `NotImplemented` when the class is defined (the others are supported; [ADR-052](adr/ADR-052-special-methods.md), in Japanese).

Interactive built-ins such as `breakpoint` and `help` are also missing. Within the supported modules, `functools.partialmethod` raises NotImplemented when used, and `sys.stdin.buffer`, `sys.path`, `sys.version_info` and the like are missing.

Behaviour that differs from CPython:

- Lines read by `input()` or `sys.stdin` appear in the output (they do not when CPython reads piped standard input; when comparing with CPython's output for grading, remove the lines read). What is written to `sys.stderr` goes to the output with `level: 'warn'`. `sys.argv` is `['main.py']` ([ADR-044](adr/ADR-044-sys.md))
- The message of `exit("text")` or `sys.exit("text")` goes to the output with `level: 'warn'` (CPython writes it to standard error and exits with status 1; PyVisualizer's `status` is `'ok'`; [ADR-047](adr/ADR-047-exit-message-and-c-type-names.md))
- At module level, `globals()`, `locals()`, `vars()` and `dir()` hold only the names the program defines (CPython also has module names such as `__name__` and `__builtins__`)
- `dir()` of a module, such as `dir(math)`, holds only the names the engine has (CPython also has `__doc__`, `__loader__` and so on, and the functions the engine does not have yet). Some names that `dir()` lists (such as `__sizeof__`, or `__traceback__` of an exception) cannot be read with `getattr()`. The names of built-in values and exceptions are those of CPython 3.12 ([ADR-035](adr/ADR-035-dir-object.md), [ADR-036](adr/ADR-036-dir-builtins.md))
- An enum's `__members__` is a dict (CPython: `mappingproxy`), and a `Field` from `dataclasses.fields()` only has its name (`Field(name='x')`). The `__init__` generated by a dataclass makes no frame in the trace ([ADR-021](adr/ADR-021-enum-dataclasses-abc.md), Japanese)

- Type annotations are not evaluated (`def f(x: Undefined)` runs even if the name in the annotation is undefined, as in CPython with `from __future__ import annotations`). `typing` types are not checked at run time (as in CPython). [ADR-022](adr/ADR-022-itertools-functools-typing.md) (Japanese)

The full supported range is the same as [the "Supported Python" section of the README](../README.en.md#supported-python).

### Execution

| Topic | Description |
|---|---|
| Call depth | `RecursionError` at 1000 levels, as in CPython (`sys.setrecursionlimit()` changes it). However, recursion through functions passed to built-ins (`map`, `sorted`, etc.) or through special methods (`__str__`, etc.) stops at the host JavaScript stack (about 500 levels in Node) |
| Length of execution | Stops at `maxSteps` (default 100,000 events). The whole trace is kept in memory, so raising the limit uses much memory |
| Non-deterministic values | Unseeded `random`, `time.time()` and `datetime.now()` change on every run. For identical results, use `random.seed(integer)` (it gives the same sequence as CPython) |
| `time.sleep()` | Does not wait; only advances the clock |
| `asyncio` | The event loop runs on a virtual clock (`asyncio.sleep()` does not wait; it only advances the clock). The order matches CPython, but if a long computation runs in between, the order of timers can differ (in CPython the clock keeps moving during the computation). When tasks are waiting and nothing can proceed, it stops with `RuntimeError` instead of hanging like CPython. Notices about task exceptions that were never retrieved and coroutines that were never awaited (CPython's stderr text) are written to the output at the end of the program (`level` `'warn'` in `consoleLogs`). The supported range of asyncio is in [ADR-020](adr/ADR-020-async-await-asyncio.md) (Japanese) |
| `threading` | Threads switch only where step execution stops, in a fixed order (the same on every run; in CPython it varies). `time.sleep()` uses the virtual clock, and 0 seconds yields to the next thread. When no thread can proceed, it stops with an error whose `error.type` is `'Deadlock'` instead of hanging like CPython (it is not a Python exception, so `try` cannot catch it). An uncaught exception in a thread writes `Exception in thread NAME:` and the last line (`ValueError: boom`) to the output with `level` `'warn'` (the traceback lines in between are not written). Threads cannot be made to wait inside functions passed to `map`, `sorted` and the like, or inside generators (`NotImplementedError`). `ThreadPoolExecutor.map()` waits at the call until all tasks finish. The default `max_workers` is 8 (CPython: the number of CPUs + 4). Unsynchronized shared reads and writes go into the event's `races` (the data race candidates on screen; not a promised field). See [ADR-048](adr/ADR-048-threads.md) (Japanese) |
| Display | Sets are shown in insertion order (CPython uses hash order). Default instance forms (`<__main__.Dog object>`) and `<generator object f>` have no address |
| `re` | Flags (`re.I` and so on) are plain `int`s (`print(re.I)` prints `2`, not CPython's `re.IGNORECASE`). Matching backtracks; a repeat whose body is not a run of single-character items (such as `(?:ab|c)*`) raises `RecursionError` from the host stack after a few hundred repetitions (`\w+`, `(?:ab)*`, `(\d,)*`, and `(?:a|b)*` are fine on long strings). See [ADR-041](adr/ADR-041-re.md) |
| Concurrency | Execution runs synchronously to the end (`run` blocks until it returns). To keep a page responsive during long runs, call it in a Web Worker |

## Versions and change log

Versions are `0.MINOR.PATCH`, counted separately from releases of the PyVisualizer screen.

- **MINOR**: an incompatible change to the promised API, the trace fields, or the JSON form of values
- **PATCH**: the same form, but the contents of the trace for the same program change (stops, error wording, newly supported syntax), including updates of the shared core

Old versions are not patched (a fix is a new PATCH). The contents behind a pinned URL never change.

### Change log

| Version | Date | Changes |
|---|---|---|
| 0.1.27 | 2026-12-30 | Fixed differences from CPython ([ADR-053](adr/ADR-053-format-zero-fill-title-sum-future.md), in Japanese): format specs with both an alignment and zero padding (`f"{5:>05b}"` is `00101`; it used to pad with spaces), format specs that start with `=` (`f"{n:=05d}"`; it used to be a `SyntaxError`), zero padding with a thousands separator (`f"{1234:09,}"` is `0,001,234`), `str.title()`, `capitalize()` and `swapcase()` (`"o’hare".title()` is `O’Hare`, `'ǆ'.capitalize()` is `ǅ`), `sum()` with a list, tuple or user class as the start value (it used to be a `TypeError`; the message for values that cannot be added is now the same as for `+`), and `from __future__ import print_function, division` and the like (it used to be an `ImportError`) |
| 0.1.26 | 2026-12-29 | More special methods of user classes ([ADR-052](adr/ADR-052-special-methods.md), in Japanese): augmented assignment (`__iadd__` and the like), `__and__`, `__or__`, `__xor__`, `__lshift__`, `__rshift__` and their `__r…__` forms, `__invert__`, `__int__`, `__float__`, `__index__`, `__round__`, `__trunc__`, `__floor__`, `__ceil__`, `__divmod__`, `__reversed__`, `__copy__`, `__deepcopy__`, `__getattr__`, `__setattr__`, `__delattr__`, `__new__`, `__init_subclass__` (with `class A(Base, flag=True)`), `__set_name__` and descriptors (`__get__`, `__set__`, `__delete__`), and `__class_getitem__`. `super().__init__()` in a class without a base, `object.__new__`, `object.__setattr__`, etc. Methods taken from a type, such as `str.upper` (`map(str.upper, xs)`, `key=str.lower`). `translate`, `maketrans`, `casefold`, `expandtabs`, `format_map`, `istitle`, `isascii`, `isidentifier` and `isprintable` of `str`; `fromkeys` and `popitem` of `dict`; `prod`, `lcm`, `dist`, `fmod`, `copysign`, `modf`, `sinh`, `tanh`, `asinh`, `acosh`, `atanh`, `log1p` and `expm1` of `math`. Fixed: `int(None)` and `float([1])` raise `TypeError` (before, `ValueError`); `reversed()` of a set etc. raises `TypeError`; `round("a")` caused an internal error; the message for `+=`; `__r…__` of a derived class is tried first; `hasattr` with a property that raises `AttributeError` |
| 0.1.25 | 2026-12-29 | Names and syntax that are not supported yet are no longer reported as if they were mistakes ([ADR-051](adr/ADR-051-unsupported-names.md), in Japanese): names that Python has (`str.encode`, `ascii`, `math.prod`, etc.) give `NotImplemented: … exists in Python, but it is not supported yet` (before, `AttributeError` or `NameError`). For unsupported syntax, `error.type` is `'NotImplemented'` (before, `'SyntaxError'`; `status` is still `'syntax-error'`). The message for a module that cannot be imported now distinguishes the standard library from other names. Special methods of user classes that are not called yet (`__getattr__`, `__iadd__`, `__int__`, etc.) are reported instead of silently ignored. `hasattr` is `True` for names that Python has. Fixed: augmented assignment (`|=`, `&=`, `-=`, `^=`, `*=`, `a[i] += [...]`, and on `deque` and `Counter`) was not visible through other names for the same object; `|` and `|=` of dicts, `&` and `|` of `Counter`; formats such as `%#x` and `%.3d`; line continuation after a string containing `#`; an unterminated quote (`s = 'abc`) was accepted |
| 0.1.24 | 2026-12-28 | Built-in functions and methods no longer silently drop arguments ([ADR-049](adr/ADR-049-builtin-arguments.md), in Japanese): the count of `split`, `splitlines(keepends)`, the ranges of `find` and `startswith`, `default` of `min`/`max`, `zip(strict=True)`, `print(file=…)` and others now work; arguments CPython does not have raise the same `TypeError`, and arguments not supported yet raise `NotImplemented`. `str.rsplit`. Instances of classes with `__call__` can be called like functions ([ADR-050](adr/ADR-050-call-dunder.md), in Japanese). `pow` with 3 arguments, `round`, `range`, `enumerate`, `math.log` and comparison with floats are exact for large integers. Arithmetic on integers too large for a float raises `OverflowError` instead of giving `inf`. Floats ending with a point (`90.`). Programs whose functions are indented differently (tabs in one, spaces in another). In the value JSON, the ends of a `range` beyond the safe integer range are `{"type": "int", "value": "…"}` |
| 0.1.23 | 2026-12-15 | Added `Event`, `Condition`, `Semaphore` and `BoundedSemaphore` to `threading`, plus `queue` (`Queue`, `LifoQueue`, `PriorityQueue`, `Empty`, `Full`) and `concurrent.futures` (`ThreadPoolExecutor`, `Future`, `as_completed`, `wait`; threads are created and named by the same steps as CPython, default `max_workers` is 8). Imports of the form `import a.b`. `str(KeyError("k"))` is now `'k'` as in CPython (previously `k`). The repr of an unlocked `RLock` now shows `owner=0` as in CPython (previously `owner=None`). Because the `threading` module has more members, the module value in traces of programs that import it changes. The list of importable modules in the error message now includes `queue` and `concurrent.futures`. Stage 2 of [ADR-048](adr/ADR-048-threads.md) (Japanese) |
| 0.1.22 | 2026-12-15 | Added `threading` (`Thread`, `Lock`, `RLock`, `current_thread`, `main_thread`, `active_count`, `enumerate`). Threads switch only where execution stops (in a fixed order), and `time.sleep` uses the virtual clock (0 seconds yields). Threads become execution flows (`flow`, kind `thread` in `flows`). When no thread can proceed, `error.type` is `'Deadlock'`. An uncaught exception in a thread is written to the output with `level: 'warn'`. Recursion through a method taken from an object (`obj.m(…)`) now goes up to 1000 levels as in CPython (previously `RecursionError` at about 550). [ADR-048](adr/ADR-048-threads.md), addendum to [ADR-015](adr/ADR-015-evaluator-trampoline.md) (Japanese) |
| 0.1.21 | 2026-12-14 | The message of `exit("text")` or `sys.exit("text")` is written to the output with `level: 'warn'` (CPython writes it to standard error; previously nothing was written). Error messages now name C-implemented types with their module, as CPython does (`datetime.date`, `datetime.time`, `datetime.timedelta`, `re.Pattern`, `re.Match`, `_io.TextIOWrapper`; previously `date` and so on). `type(x).__name__`, `typeName()` and the value JSON are unchanged (`date`). Messages of caught exceptions shown in the trace change accordingly. [ADR-047](adr/ADR-047-exit-message-and-c-type-names.md) |
| 0.1.20 | 2026-12-14 | Added `sys` (`readline()`, `read()`, `readlines()` and `for line in sys.stdin` on `stdin`, `write()` on `stdout` and `stderr`, `exit()`, `setrecursionlimit()`, `getrecursionlimit()`, `maxsize`, `argv`; `sys.stdin` continues reading the same `stdin` lines as `input()` and writes the lines read to the output; `sys.stderr` output has `level: 'warn'`; [ADR-044](adr/ADR-044-sys.md)), `bisect` and `operator` (`itemgetter`, `attrgetter`, `methodcaller` and the operator functions; [ADR-045](adr/ADR-045-bisect-operator.md)). Added `datetime.time` and `time()` / `combine(date, time)` on `datetime` ([ADR-046](adr/ADR-046-datetime-time.md)). `aiter`, `anext` (previously `NameError`) and `functools.partialmethod` (previously `ImportError`) raise `NotImplemented` when used. The list of importable modules in the error message now includes `sys`, `bisect` and `operator`. The trace shape and value JSON shape are the same as 0.1.19 |
| 0.1.19 | 2026-12-14 | Nested format specs in f-strings (`f"{x:>{w}.{p}f}"`; the spec is built after the value and before `!r`; [ADR-042](adr/ADR-042-fstring-nested-spec.md)). Formatting now calls `__format__` of user classes (even with an empty spec; previously it silently used `str()`). Format specs for `date` and `datetime` are `strftime` formats (`f"{d:%Y/%m/%d}"`; previously `NotImplemented`). A format spec on `None`, a list or an instance without `__format__` raises the same `TypeError: unsupported format string passed to NoneType.__format__` as CPython (previously it was accepted). The exception types, English messages and order of checks for format errors now match CPython (`Unknown format code 'd' for object of type 'float'`, `Cannot specify ',' with 's'.`, etc.). The `z` option, and `1.e+20` for `format(1e20, "#")` ([ADR-043](adr/ADR-043-format-dunder.md)). Fixed: a parenthesis-free generator expression with a tuple target (`sum(v for k, v in d.items())`) made parsing hang (with other arguments it is now `SyntaxError: Generator expression must be parenthesized`). The trace shape and value JSON shape are the same as 0.1.18 (formatting a value of a user class with `__format__` adds a `__format__` frame) |
| 0.1.18 | 2026-12-14 | `json` (`dumps`, `loads`, `JSONDecodeError`; messages, positions and attributes for invalid JSON match CPython; [ADR-040](adr/ADR-040-json.md)) and `re` (regular expressions; syntax, matching, and `re.error` messages and positions match CPython; flags are plain `int`s; [ADR-041](adr/ADR-041-re.md)) can be imported. Added `frozenset` and the remaining set methods ([ADR-039](adr/ADR-039-frozenset.md)), `slice` and `__getitem__`/`__setitem__`/`__delitem__` on user classes ([ADR-038](adr/ADR-038-slice-and-subscript-methods.md)), and `%(name)s` in `%` formatting ([ADR-037](adr/ADR-037-percent-mapping.md)). Fixed: a header line continued inside brackets (`for x in [1,\n 2]:`) raised `SyntaxError`; `repr()` printed non-printable characters as is (now `\x00`, `\ufeff` as in CPython); `\U` and octal escapes in string literals were not read. The trace format and the value JSON shape are the same as 0.1.17 (`frozenset` has the `set` shape with `type` `frozenset`, `slice` is a repr copy, and `re` Pattern and Match objects are instances of built-in classes) |
| 0.1.17 | 2026-12-14 | `dir()` now works for built-in values and types (`int`, `float`, `bool`, `str`, `list`, `tuple`, `dict`, `set`, `None`, `range`), built-in exceptions and user-defined exceptions based on them, dataclasses, ABCs, and enum (`Enum`) classes and members (before, `NotImplemented`). The names are the same as CPython 3.12. Fixed `dir(object())`, which also listed `__dict__`, `__module__` and `__weakref__` (a bug in 0.1.16; it now lists the same 24 names as CPython). Functions, enums mixed with `int` or `str`, named tuples and classes with `__slots__` raise `NotImplemented` (with a new message). The trace format and the value JSON shape are the same as 0.1.16. [ADR-036](adr/ADR-036-dir-builtins.md) |
| 0.1.16 | 2026-12-14 | `**` unpacking in a dict display (`{**defaults, **options}`) now works (before, `SyntaxError`). `f(**obj)` also takes objects with `keys()` and `__getitem__` (before, only a dict). A non-mapping after `**` raises `TypeError: 'list' object is not a mapping`, as in CPython. `dir(obj)` now works for a user-defined class, its instances and modules (before, `NotImplemented`). The names are the same as CPython 3.12, and a `__dir__` method's result is sorted (a module lists only the names the engine has). Built-in values, dataclasses, exceptions, enums and so on raise `NotImplemented` (with a new message). `dir()` with two arguments raises `TypeError`, as in CPython. The trace format and the value JSON shape are the same as 0.1.15. [ADR-034](adr/ADR-034-dict-unpacking.md), [ADR-035](adr/ADR-035-dir-object.md) |
| 0.1.15 | 2026-12-14 | `d.update()` now takes keyword arguments, a sequence of (key, value) pairs, and objects with `keys()` and `__getitem__` (before, only a dict; anything else raised `NotImplemented`). The English messages of `dict()`/`update()` for a pair of wrong length, a non-sequence element and two positional arguments are now the same as CPython (they name the element index). `locals()`, `globals()`, `vars()` without an argument and `dir()` without an argument now work (before, `NameError`/`NotImplemented`). In a function, `locals()` returns one dict per call that is refreshed on each call, as in CPython 3.12; writing to `globals()` changes the variables. At module level they hold only the names the program defines. `__name__` is `'__main__'` (before, `NameError`). `functools.singledispatchmethod` now works (before, `ImportError`). `dir(obj)`, `locals()` in a class body and `singledispatchmethod` over `classmethod` raise `NotImplemented`. The trace format and the value JSON shape are the same as 0.1.14. [ADR-031](adr/ADR-031-dict-update-arguments.md), [ADR-032](adr/ADR-032-locals-globals-dir.md), [ADR-033](adr/ADR-033-singledispatchmethod.md) |
| 0.1.14 | 2026-12-14 | `class C(str, Enum)` and `class N(int, Enum)` now work (before, `TypeError: bases must be classes`). Members compare and compute as their values, and `str()`/`print` give `C.RED` (as for Enum). `int`/`str` as a base of a non-enum class gives `NotImplemented`. `functools.singledispatch` now works (before, `ImportError`): it picks the implementation in the MRO order of the first argument's type, with `@f.register(type)`, plain `@f.register` on an annotated function, `f.register(type, func)`, `f.registry` and `f.dispatch(type)`. Fixed classes used as dict keys sometimes colliding from the second `run` in the same page on. The trace format and the value JSON shape are the same as 0.1.13. [ADR-029](adr/ADR-029-enum-mixin-bases.md), [ADR-030](adr/ADR-030-singledispatch.md) |
| 0.1.13 | 2026-12-14 | `itertools.tee` now works (before, `ImportError`). Every split iterator reads all values from the start, and the source iterator advances only once. The `__name__` of built-in types no longer includes the module name (`type(chain(...)).__name__` is `chain`, likewise `partial`; before, `itertools.chain`). The type name of `cached_property` is now `functools.cached_property`, as in CPython (this changes the value JSON `type` and the message `'functools.cached_property' object has no attribute ...`; 0.1.11 and 0.1.12 used `cached_property`). The trace format is the same as 0.1.12. [ADR-028](adr/ADR-028-itertools-tee.md) (Japanese) |
| 0.1.12 | 2026-12-14 | `vars(obj)` now works (before, `NameError`). `vars(obj)` and `obj.__dict__` are one dict per instance: writing to the dict changes the instance attributes, and changing the attributes shows in the dict (before, `obj.__dict__` was a copy and `self.__dict__.update(...)` silently did nothing). `vars()` without an argument and `vars()` of a class or module raise `NotImplemented`; a value without `__dict__` raises `TypeError`. The trace format and the value JSON are the same as 0.1.11. [ADR-027](adr/ADR-027-vars-instance-dict.md) (Japanese) |
| 0.1.11 | 2026-12-14 | `functools.cached_property` now works (before, `ImportError`). The method is called only on the first access (it makes a frame in the trace), and the result is stored as an instance attribute of the same name; later accesses do not call the method. `del` makes the next access compute it again. The trace format and the value JSON are the same as 0.1.10 (a `cached_property` class attribute appears as a repr copy). [ADR-026](adr/ADR-026-cached-property.md) (Japanese) |
| 0.1.10 | 2026-12-13 | `int` (and `bool`) methods `bit_length()`, `bit_count()`, `as_integer_ratio()`, `is_integer()`, `conjugate()` and attributes `real`, `imag`, `numerator`, `denominator`, and `float` methods `is_integer()`, `as_integer_ratio()` (the exact fraction), `conjugate()` and attributes `real`, `imag` now work (before, `AttributeError`). Passing arguments raises the same `TypeError` as CPython; `as_integer_ratio()` of `nan` or infinity raises `ValueError` or `OverflowError`. They also work on `IntEnum` members. The trace format and the value JSON are the same as 0.1.9. [ADR-025](adr/ADR-025-int-float-methods.md) (Japanese) |
| 0.1.9 | 2026-12-13 | `enum.IntEnum` and `enum.StrEnum` now work (before, `NotImplemented`). Members behave like their values (`int`, `str`) in arithmetic, comparison, `hash`, dict keys, indexing, `int()`, `len()`, `str` methods and formatting; `str()`, `print` and f-strings give the value, and `repr` gives `<Priority.HIGH: 3>`. `auto()` in a `StrEnum` gives the lowercased name. A wrong value raises `ValueError` or `TypeError`. `Flag` and `IntFlag` are not supported yet (Known Limitations). The trace format and the value JSON are the same as 0.1.8 (a member has the same form as an `Enum` member). [ADR-024](adr/ADR-024-intenum-strenum.md) (Japanese) |
| 0.1.8 | 2026-12-13 | Named tuples: `collections.namedtuple` (with `defaults=`) and `typing.NamedTuple` (the class syntax and `NamedTuple("P", [...])`) now work (before, `ImportError` or `NotImplemented`). Indexing, comparison, `hash` and dict keys work as for tuples, and field names, `_asdict()`, `_replace()`, `_make()` and class patterns in `match` work too. Addition to the value JSON: a named tuple keeps `type: "tuple"` and adds `class` and `fields`. `typeName()` gives the class name. Other value forms are the same as 0.1.7. [ADR-023](adr/ADR-023-namedtuple.md) (Japanese) |
| 0.1.7 | 2026-12-13 | `itertools` (19 functions such as `count`, `chain`, `groupby`, `islice`, `product`, `permutations`, `combinations`), `functools` (`reduce`, `partial`, `lru_cache`, `cache`, `wraps`, `total_ordering`, `cmp_to_key`), `typing` (types as values; reprs match CPython 3.12) and `from __future__ import annotations` can be imported. The built-in `list[int]` and `int \| None` also work. A call that hits the `lru_cache` cache does not call the wrapped function and makes no frame in the trace. Classes have `__mro__`. `typing.NamedTuple` is not supported yet (Known Limitations). The trace format is the same as 0.1.6 (the new values go in as repr snapshots, like asyncio tasks). [ADR-022](adr/ADR-022-itertools-functools-typing.md) (Japanese) |
| 0.1.6 | 2026-12-13 | User-defined `__iter__` and `__next__` (the iterator protocol) now work with `for`, comprehensions, `list()`, `sum()`, `zip()`, `in`, `iter()`, `next()` and so on (before, `TypeError: ... is not iterable`). `__iter__` and `__next__` make frames in the trace like other user functions. If `__iter__` does not return an iterator, `TypeError` (`iter() returned non-iterator of type ...`). A class with only `__getitem__` can be iterated from index 0 until `IndexError`. The trace format is the same as 0.1.5. Addendum to [ADR-006](adr/ADR-006-classes-and-exceptions.md) (Japanese) |
| 0.1.5 | 2026-12-13 | `heapq` (`heappush`, `heappop`, `heapify`, `heapreplace`, `heappushpop`, `nlargest`, `nsmallest`, `merge`) can be imported (a heap is a plain list; the order of its items along the way and the order of `__lt__` calls match CPython). With `reverse=True`, `sorted` and `list.sort` now keep equal items in their original order (they were reversed). As in CPython, the items are also reversed before sorting, so the calls to a user-defined `__lt__` and the stops change too. `heapq` is added to the list of importable modules in the error message. The trace format is the same as 0.1.4. Addendum to [ADR-013](adr/ADR-013-more-modules.md) (Japanese) |
| 0.1.4 | 2026-12-13 | `enum` (`Enum`, `auto`, `unique`), `dataclasses` (`dataclass`, `field`, `asdict`, etc.) and `abc` (`ABC`, `abstractmethod`) can be imported. `...` (`Ellipsis`) is now read (it was a syntax error). `class A(metaclass=ABCMeta)` is handled (other metaclasses give NotImplemented). The English message for a wrong number of arguments to a function with default arguments now matches CPython (`takes from 2 to 4 positional arguments`). The `__init__` generated by a dataclass makes no frame. The trace format is the same as 0.1.3. [ADR-021](adr/ADR-021-enum-dataclasses-abc.md) (Japanese) |
| 0.1.3 | 2026-12-12 | A `yield` statement without a value (a line with just `yield`) now works (before, a syntax error; addendum to [ADR-018](adr/ADR-018-generators-as-flows.md)). `SystemExit.code` can now be read (before, AttributeError; addendum to [ADR-011](adr/ADR-011-common-beginner-features.md)). The trace format is unchanged from 0.1.2 |
| 0.1.2 | 2026-12-11 | Added `async def`, `await`, `async for`, `async with`, and `asyncio` (`run`, `sleep`, `create_task`, `gather`, `wait_for`, `as_completed`, `Queue`, `Lock`, `Event`, `TaskGroup`, etc.). Tasks become execution flows (`flow`). Added built-in exceptions such as `TimeoutError`, `StopAsyncIteration`, and `ExceptionGroup`. [ADR-020](adr/ADR-020-async-await-asyncio.md) |
| 0.1.1 | 2026-12-11 | Error messages now match CPython (the English message for division by zero depends on the operator and type: `7 // 0` gives `integer division or modulo by zero`, etc.; the Japanese messages also name the operator and type). The message for `b"..."` is now in English. `except*` and type parameters (`def f[T]`) are now "not supported" syntax errors (before, `except*` gave a misleading message and type parameters were ignored) |
| 0.1.0 | 2026-12-11 | First version. Shared core `multilang-core-2026.12.08` |

## For maintainers (procedures inside this repository)

- Build: `node scripts/build-lib.mjs` (writes `py-interpreter.js` and `py-interpreter-cli.mjs` from the current source to `dist/`). The site build (`scripts/build.mjs`) also places them in `web/lib/` for local checks
- Release: update the version in `src/lib/version.js` and the change log in this document, commit, then `node scripts/build-lib.mjs --release` (checks a clean working tree, that the shared core's worktree matches the CI tag, and that the tag does not exist yet). See differences from the previous version with `node scripts/compare-lib-release.mjs`. Creating the Release (tag `py-interpreter-vX.Y.Z`) requires the maintainer's confirmation each time
- Publishing: the publish workflow replaces `lib/` on Pages with the released versions only (`scripts/lib-releases.mjs`)
- `npm run doctor` reports changes not yet released
- Plan and background: [library-plan.md](library-plan.md) (Japanese); decision: [ADR-019](adr/ADR-019-interpreter-library.md) (Japanese)
