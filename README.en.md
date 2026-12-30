# PyVisualizer

<!-- 反映済み: ADR-053 -->

> 🚀 **[Live Demo](https://tntetsu.github.io/PyVisualizer/)** — Hosted on GitHub Pages

> [日本語版 README はこちら](README.md)

> 📖 **[User manual](https://tntetsu.github.io/PyVisualizer/manual.en.html)** — also available from the “?” button at the top right of the app

An interactive, educational web application that visualizes Python program execution step by step.

PyVisualizer shares its screen and its **12 visualization views** with [JSVisualizer](https://github.com/tntetsu/JSVisualizer), the JavaScript version. Step through a Python program by expression, statement, or function call, and see how the program behaves — how the contents of memory change over time — from several angles.

![PyVisualizer in run mode](manual/en/screen-run.png)

No installation or sign-in is needed: just open it in a browser. All code runs inside your browser and is never sent to a server.

---

## Features

### An interpreter written for Python

Programs run on a Python interpreter built into PyVisualizer (written in JavaScript). Python code is not translated into JavaScript, so expressions whose meaning differs between the two languages — `[1, 2] + [3]`, `-7 % 3`, `if []:` — are evaluated the Python way.

Correctness is checked by running the same programs on CPython (`python3`) and comparing **the output, the exception type, and the sequence of variable states** (see [Testing](#testing)).

### Step granularity (8-direction buttons)

Four granularities × backward/forward = 8 step operations.

| Granularity | Buttons | Keyboard | Description |
|------|--------|-----------|------|
| **Expr** | ◀Expr / ▶Expr | `b`/`←`, `n`/`→` | One expression at a time (finest) |
| **Human** | ◁Human / ▷Human | `H` / `h` | Only meaningful changes: assignments, condition checks, the `for` loop variable taking its next value, function calls, etc. |
| **Stmt** | ◀◀Stmt / ▶▶Stmt | `V` / `v` | One statement at a time (skips sub-expressions) |
| **Func** | ⏪Func / ⏩Func | `F` / `f` | Jumps to the next function entry or return |

Also: `Home` → first step, `End` → last step, `1`–`9` → switch tabs, and a slider to jump to any point.

For Python, the Human step also stops at:

- each iteration of a `for` loop (where the loop variable takes its next value)
- each iteration of a comprehension
- the point where an `except` clause catches an exception

### Code highlighting (3 layers)

| Layer | Color | Meaning |
|----|-----|------|
| Line | 🟦 Blue (left border + background) | The line being executed |
| Expression | 🟧 Orange (translucent) | The range of the expression being evaluated |
| Caller | 🟣 Purple (dashed underline) | While inside a function, the expression that called it |

### Visualization views (12)

The views are shared with JSVisualizer. They are organized along two axes: **what is visualized** and **how time is shown** (a single moment, or the whole course of execution).

| Category | Target | Single moment (animation) | Over time (timeline) |
|----------|-----------|------------------|----------------|
| **State** | Variable values | Variable | Exec Trace |
| | Call stack | Call Stack | Lifetime |
| | Memory layout | Memory | — |
| **Behavior** | Expression evaluation | Expr | Subst |
| | Statement execution | Control Flow | Heatmap |
| | Function calls | Call Tree | — |
| **Composite** | Arrays (lists) | Arrays | Exec Trace |
| | Objects (dicts, instances) | Objects | — |

| Tab | Description |
|--------|------|
| Variable | A table of code lines × variables, showing each line's values as of its last execution; changed values are bold orange |
| Exec Trace | Lists the steps where assignments and condition checks happened, in execution order, with True / False for conditions and small diagrams of lists and index positions |
| Call Stack | Variable values for Global and for each active function call |
| Lifetime | Time on the horizontal axis and call depth on the vertical axis; each function call is a bar showing when it started and ended |
| Memory | Variables (stack) and the list / dict / instance objects (heap) drawn separately, with arrows for references |
| Expr | Shows a one-line expression being reduced to its final value part by part; parts skipped by `and`/`or` stay as written |
| Subst | Expands recursive calls with the substitution model: `fib(5)` → `fib(4) + fib(3)` → … |
| Control Flow | A flowchart with the branches of `if` in separate columns; shows how many times each line ran and greys out lines that never ran |
| Heatmap | How many times each line has run, by color and as “so far / total”, plus dots showing when each line ran |
| Call Tree | Function calls as a tree, with arguments, return values, and the number of calls below each node (cost) |
| Arrays | List elements as a row of cells, with index variables such as `i` and `j` shown under the cells they point to |
| Objects | A graph of references between dicts and instances (useful for linked lists and trees) |

See the [user manual](https://tntetsu.github.io/PyVisualizer/manual.en.html) for each view and the [JSVisualizer README](https://github.com/tntetsu/JSVisualizer/blob/main/README.en.md) for the rationale behind the classification. Values are shown in Python notation (`True`/`False`/`None`, `'text'`, tuples as `(1, 2)`, dicts as `{'a': 1}`, `range(0, 5)`, etc.).

### Input box for input()

PyVisualizer runs the whole program first and then lets you step through the recorded execution. Lines for `input()` are therefore written in advance, one per line, in the “Input” box below the source. As in a terminal, the console shows the prompt followed by the line that was read.

### Clear error messages

Syntax errors show the offending line and an explanation of common causes (a missing `:`, misaligned indentation, an unclosed bracket, etc.). Runtime exceptions show the Python exception name (such as `IndexError`) with an explanation, and you can step through the execution up to the point where the exception occurred. In English display the messages are the same as CPython's; in Japanese display they are explanations for beginners.

### Other features

- **28 built-in samples** ([below](#sample-programs-28))
- **Your own code** — paste and run any Python code within the [supported subset](#supported-python)
- **Loading code by URL** — the `code`, `exercise`, and `view` query parameters open code hosted elsewhere (same format as JSVisualizer; see the [JSVisualizer README](https://github.com/tntetsu/JSVisualizer/blob/main/README.en.md))
- **Themes** — light / dark (⚙ at the top right)
- **Display language** — Japanese / English (EN / 日 at the top right)
- **Saved settings** — theme, language, pane widths, and the last tab are kept in the browser

---

## Supported Python

| | Supported |
|---|---|
| Values | `int` (arbitrary precision; methods such as `bit_length()` and `bit_count()`), `float` (`is_integer()`, `as_integer_ratio()`), `str`, `bool`, `None`, `list`, `tuple`, `dict`, `set`, `frozenset`, `range` |
| Statements | assignment (unpacking, `first, *rest = xs`, `+=` etc., `a = b = 0`, slice assignment, annotated assignment), `del`, `if`/`elif`/`else`, `while`, `for` (both with optional `else`), `break`/`continue`, `def`/`return` (type annotations allowed), `yield`/`yield from`, `async def`/`await`/`async for`/`async with`, `pass`, `global`/`nonlocal`, `class`, decorators (your own, `@property`, `@staticmethod`, `@classmethod`), `try`/`except`/`else`/`finally`, `raise`, `assert`, `with` (your own context managers), `match`/`case`, `import`/`from … import …` |
| Expressions | arithmetic (`//`, `%`, `**` with Python semantics), chained comparisons, `and`/`or`/`not`, `in`, `is`, negative indices, slices, conditional expressions, `lambda`, `:=`, `[*a, *b]`, `{**a, **b}`, `\|` of dicts, f-strings (`{x=}`, `!r`, format specs, nested `{x:>{w}}`), `"{}".format()`, `%` formatting (including `%(name)s`), comprehensions (list / dict / set), generator expressions |
| Arguments | default arguments, keyword arguments, `*args`/`**kwargs`, keyword-only arguments, `f(*xs, **d)` |
| Classes | `__init__`, methods, attributes, inheritance (C3 MRO), `super()`, special methods (`__str__`, `__eq__`, `__lt__`, `__add__`, `__iter__`, `__next__`, `__getitem__`, `__setitem__`, `__call__`, `__format__`, `__iadd__`, `__getattr__`, `__new__`, `__index__`, `__get__`, etc.; all but `__del__` and `__getattribute__`), user-defined exceptions, enums (`Enum`), `@dataclass`, abstract classes (`ABC`, `@abstractmethod`) |
| Built-ins | `print`, `input`, `len`, `range`, `abs`, `min`, `max`, `sum`, `sorted`, `reversed`, `enumerate`, `zip`, `map`, `filter`, `any`, `all`, `divmod`, `pow`, `round`, `str`, `int` (with base), `float`, `bool`, `list`, `tuple`, `dict`, `set`, `frozenset`, `repr`, `format`, `hex`/`bin`/`oct`, `chr`, `ord`, `iter`, `next`, `isinstance`, `issubclass`, `type`, `callable`, `id`, `hash`, `slice`, `hasattr`, `getattr`, `setattr`, `delattr`, `vars` (of an instance or without an argument), `locals`, `globals`, `dir` (without an argument, or of a user-defined class, an instance, a module, a built-in value, an exception, a dataclass or an enum), `exit`, and the main methods of list, str, dict, and set (including optional arguments such as the count of `split` and `rsplit`). Unknown or unsupported arguments raise an error; they are never silently dropped |
| Modules | `math`, `random` (`seed(integer)` gives the same sequence as CPython), `time`, `datetime` (`date`, `datetime`, `time`, `timedelta`; also `f"{d:%Y/%m/%d}"`), `collections` (`Counter`, `defaultdict`, `deque`, `namedtuple`), `copy`, `statistics`, `string`, `asyncio` (`run`, `sleep`, `create_task`, `gather`, `wait_for`, `as_completed`, `Queue`, `Lock`, `Event`, `TaskGroup`; ADR-020), `threading` (`Thread`, `Lock`, `RLock`, `Event`, `Condition`, `Semaphore`, `current_thread`, etc.), `queue` (`Queue`, `LifoQueue`, `PriorityQueue`), `concurrent.futures` (`ThreadPoolExecutor`, `Future`, `as_completed`, `wait`; ADR-048), `enum` (`Enum`, `IntEnum`, `StrEnum`, `class C(str, Enum)`, `auto`, `unique`), `dataclasses` (`dataclass`, `field`, `asdict`, `astuple`, `fields`, `replace`), `abc` (`ABC`, `ABCMeta`, `abstractmethod`; ADR-021), `heapq` (`heappush`, `heappop`, `heapify`, `heapreplace`, `heappushpop`, `nlargest`, `nsmallest`, `merge`; ADR-013), `itertools` (`count`, `cycle`, `chain`, `groupby`, `islice`, `product`, `permutations`, `combinations`, `tee`, etc.), `functools` (`reduce`, `partial`, `lru_cache`, `cache`, `wraps`, `total_ordering`, `cmp_to_key`, `cached_property`, `singledispatch`, `singledispatchmethod`), `typing` (`Optional`, `Union`, `List`, `Callable`, `TypeVar`, `Generic`, `Protocol`, `TypedDict`, `NamedTuple`, etc.; type annotations are not evaluated; ADR-022, ADR-023), `json` (`dumps`, `loads`, `JSONDecodeError`; ADR-040), `re` (`search`, `match`, `findall`, `sub`, `split`, `compile`, etc.; ADR-041), `sys` (`stdin.readline`, `stdout.write`, `exit`, `setrecursionlimit`, `maxsize`, `argv`; ADR-044), `bisect`, `operator` (`itemgetter`, `attrgetter`, operator functions; ADR-045) |
| Not yet supported | file I/O (`open()`), async generators and async comprehensions, `Flag`, `IntFlag`, modules not listed above. Anything Python has but PyVisualizer does not support yet is reported as “not supported yet”, separately from misspellings |

Differences from CPython:

- Exception messages produced by PyVisualizer are the same as CPython's in English display, and beginner-oriented explanations in Japanese display (messages you pass to `raise` are shown as written)
- Sets are shown in insertion order (CPython uses hash order)
- The default display of an instance (`<__main__.Dog object>`), of `<map object>` and of `<generator object f>` has no address
- `time.sleep()` does not wait; it only advances times such as `time.time()`
- At module level, `globals()`, `locals()` and `dir()` hold only the names the program defines (CPython also has module names such as `__name__` and `__builtins__`)
- An enum's `__members__` is shown as a dict (CPython: `mappingproxy`). The `__init__` generated by a dataclass is not stepped into (`__post_init__` is)
- `asyncio` runs on a virtual clock (`asyncio.sleep()` does not wait either; the order is the same as CPython). When tasks are waiting and nothing can proceed, it stops with an error instead of hanging like CPython. Notices about task exceptions never retrieved and coroutines never awaited are written to the console at the end of the program
- `threading` threads switch only where step execution stops (the order is fixed and the same on every run; in CPython it varies). `time.sleep()` uses the virtual clock, and 0 seconds yields to the next thread. Reading and writing a shared variable, attribute or element without synchronization is marked as a data race candidate. When no thread can proceed, it stops with a `Deadlock` error instead of hanging like CPython. Threads cannot be made to wait inside functions passed to `map`, `sorted` and the like, or inside generators (`NotImplementedError`; rewrite it with a for statement). `ThreadPoolExecutor.map()` waits at the call until all tasks finish (the results and their order are the same as CPython). The default `max_workers` is 8 (CPython: the number of CPUs + 4)
- The call depth limit is 1000, the same as CPython (ADR-015). Recursion that keeps calling through functions passed to built-in functions (such as `map` and `sorted`) or special methods (such as `__str__`) stops at about 500 levels. Execution stops after 50,000 steps

---

## Using it as a library (py-interpreter)

The same engine as the screen is also distributed as a standalone Python interpreter (0.x; the trace format may change). It runs Python in the browser alone and returns the execution process (the trace) at the granularity of each expression evaluation, so you can build it into your own visualizations, automatic grading, or learning-log analysis.

```js
import { run, createDebugger, toJSON } from 'https://tntetsu.github.io/PyVisualizer/lib/py-interpreter-0.1.27.js';

const result = run('total = 0\nfor i in range(3):\n    total += i\nprint(total)\n');
result.status;   // 'ok' (does not throw on Python errors; returns 'runtime-error' etc. with error)
result.output;   // ['3']
result.trace;    // array of events (start and end of each evaluation, each with a snapshot of the variables)

const dbg = createDebugger(result);   // human-sized stepping, the same as the screen
```

There is also a Node CLI (`node py-interpreter-cli-0.1.27.mjs program.py --trace out.json`). See [docs/library.en.md](docs/library.en.md) for the API, the trace format, the JSON form of values, Known Limitations, and versioning; [lib/example.html](lib/example.html) is a minimal example.

---

## Sample programs (28)

| Category | Samples |
|---------|---------|
| **Search** | Linear Search, Binary Search |
| **Sort (basic)** | Bubble Sort, Selection Sort |
| **Sort (advanced)** | Quick Sort, Merge Sort |
| **Sort (dicts)** | Sort dicts (numeric key), Sort dicts (string key) |
| **Math / Algorithms** | Euclid GCD (loop / recursive), Factorial (recursive), Fibonacci (recursive / DP), Big integers (factorial), math module |
| **Data Structures** | Binary Tree (dict), Linked List (dict), Word Count (dict) |
| **Scope / Python** | Closure (`nonlocal`), Python features (f-string, slice, …), Comprehensions, Generators (`yield`), Exceptions (`try` / `except`) |
| **Classes** | Class & Inheritance |
| **Study Tasks** | [Warm-up] Factorial (loop), [Task 1] Selection Sort — find the bug, [Task 2] Fibonacci — count function calls, [Task 3] Bubble Sort — trace intermediate state |

The samples live in [samples/](samples/) as `.py` files; their names and categories are defined in [samples/samples.json](samples/samples.json).

---

## Intended users

- **Python learners** — check how their own code runs, one step at a time
- **Teachers** — explain programs in class while showing them run
- **Course material authors** — create trace diagrams and animations easily

---

## Development

### Structure

PyVisualizer uses the JSVisualizer frontend and the JSInterpreter shared core, and contains only the Python-specific parts.

| Part | Location |
|------|----------|
| Python engine (parser, evaluator, built-ins) | [src/engine/](src/engine/) in this repository |
| Python language profile (editor, syntax colors, value display) | [src/lang/python.js](src/lang/python.js) in this repository |
| Entry point of the standalone interpreter (library API) and the example | [src/lib/](src/lib/) and [lib/example.html](lib/example.html) in this repository (`node scripts/build-lib.mjs` builds the files to distribute) |
| Execution recording and stepping (shared core `js-interpreter/core`) | `feature/interp-core` branch of [JSInterpreter](https://github.com/tntetsu/JSInterpreter) |
| Screen and the 12 views | `feature/multilang` branch of [JSVisualizer](https://github.com/tntetsu/JSVisualizer) |

The shared core and the language profiles are not yet on the main (master) branches of JSInterpreter and JSVisualizer, so the working branches are checked out into sibling directories with `git worktree`.

### Setup

Requires Node.js 22+ and, for the tests, Python 3.12+ (`python3`). Place the following five directories under one parent directory:

```
parent/
├── PyVisualizer/
├── JSInterpreter/            # master
├── JSInterpreter-core/       # feature/interp-core of JSInterpreter (worktree)
├── JSVisualizer/             # main
└── JSVisualizer-multilang/   # feature/multilang of JSVisualizer (worktree)
```

```bash
git clone https://github.com/tntetsu/PyVisualizer.git
git clone https://github.com/tntetsu/JSInterpreter.git
git clone https://github.com/tntetsu/JSVisualizer.git
git -C JSInterpreter worktree add ../JSInterpreter-core feature/interp-core
git -C JSVisualizer worktree add ../JSVisualizer-multilang feature/multilang

# JSVisualizer's dependencies and the JS engine bundle the tests import (built from JSInterpreter master)
(cd JSVisualizer-multilang && npm ci && npm run build:interp)

cd PyVisualizer
npm install
```

### Build and preview

```bash
node scripts/build.mjs --serve   # build into web/ and serve at http://127.0.0.1:8123/
node scripts/build.mjs           # build into web/ only
```

### Testing

```bash
npm test
```

Tests use Node's built-in `node:test`. Two kinds of tests compare against CPython:

- [tests/oracle.test.js](tests/oracle.test.js) — compares the output and the exception type
- [tests/line-state.test.js](tests/line-state.test.js) — compares the sequence of variable states obtained with `sys.settrace`

Every `.py` file in [samples/](samples/) and [tests/cases/](tests/cases/) is automatically included in both.

### Deployment

A GitHub Actions workflow ([.github/workflows/deploy.yml](.github/workflows/deploy.yml)) fetches the working branches of the sibling repositories, runs the tests, builds, and publishes `web/` to GitHub Pages.

---

## Tech stack

| Item | Technology |
|------|----------|
| Parsing | [Lezer](https://lezer.codemirror.net/) (`@lezer/python`) + custom AST conversion, indentation checks, and syntax error explanations |
| Python evaluator | Custom (LEGB scoping, Python operators and value representation) |
| Execution recording and stepping | Shared core of [JSInterpreter](https://github.com/tntetsu/JSInterpreter) |
| Frontend | [JSVisualizer](https://github.com/tntetsu/JSVisualizer) (Vanilla JS + HTML + CSS, CodeMirror 6, SVG) |
| Build tool | esbuild |
| Testing | `node:test`, comparison tests against CPython |
| CI/CD | GitHub Actions → GitHub Pages |

---

## Documentation

The design documents are written in Japanese.

- [Development plan](docs/development-plan.md)
- Reports: [Phase 0](docs/phase0-report.md), [1](docs/phase1-report.md), [2](docs/phase2-report.md), [3](docs/phase3-report.md), [4](docs/phase4-report.md), [5](docs/phase5-report.md)
- Architecture Decision Records: [docs/adr/](docs/adr/)
- User manual: [English](manual/manual.en.html), [日本語](manual/manual.html)
- The interpreter on its own (library and CLI): [docs/library.en.md](docs/library.en.md) (in English)

---

## Related repositories

- [JSVisualizer](https://github.com/tntetsu/JSVisualizer) — the JavaScript version; see “Publication & Citation” in its README for the design and evaluation of the views
- [JSInterpreter](https://github.com/tntetsu/JSInterpreter) — the JavaScript interpreter and the shared execution-recording core

---

## License

[MIT](LICENSE)
