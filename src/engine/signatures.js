/**
 * signatures.js — 組み込みの関数・メソッドの引数の決まり（CPython 3.12 と同じ。ADR-049。台帳 XR-068）
 *
 * 組み込みの関数は JS の関数 (args, kwargs, ctx) なので、書いた人が見ていない引数は黙って捨てられる（'a-b-c'.split('-', 1) の 1 が
 * 捨てられて、エラーなしで違う答えになっていた）。そこで、引数の決まりをここに表で持ち、評価器が組み込みの関数を呼ぶ 1 か所
 * （callFunctionG）で照らし合わせる。
 *
 * - 決まりに合わない引数（多い・足りない・知らない名前）は、CPython と同じ文面の TypeError
 * - 本物にはあるが、このエンジンがまだ使わない引数（! を付けたもの）は「まだ対応していません」。None・False（既定と同じ意味）は通す
 * - 名前で渡した引数は、位置の引数に直してから関数に渡す（関数の側は args だけを見ればよい）。* の後ろの引数だけは kwargs に残る
 *
 * 決まりの書き方（「名前:」を前に付けると、文面に使う名前を変える）：
 * | 形 | CPython の作り | 文面 |
 * |---|---|---|
 * | `0`                 | METH_NOARGS          | list.copy() takes no arguments (1 given) |
 * | `1`                 | METH_O               | list.append() takes exactly one argument (0 given) |
 * | `P 1 3 [* key=]`    | 位置だけ             | index expected at least 1 argument, got 0 |
 * | `T 1 3`             | PyArg_ParseTuple     | find() takes at least 1 argument (0 given) |
 * | `K a b= * c=`       | Argument Clinic      | split() takes at most 2 arguments (3 given) |
 * | `F a b= * c=`       | Python で書いた関数   | mean() missing 1 required positional argument: 'data' |
 * | `M a b= * c=`       | Python で書いたメソッド（self も数える） | Counter.copy() takes 1 positional argument but 2 were given |
 * 引数：`a` は必須、`a=` は省ける、`/` より前は位置だけ、`*` より後ろは名前だけ、`*a` は残り全部、`**k` は残りの名前付き全部。
 */
import { PyError } from './values.js';

const rows = (keys, spec) => Object.fromEntries(keys.split(' ').map(k => [k, spec]));

const FIND = 'T 1 3';
const DICT = {
  ...rows('keys values items copy clear popitem', '0'), fromkeys: 'P 1 2', get: 'P 1 2', pop: 'P 1 2', setdefault: 'P 1 2',
};
const SET_NEW = { copy: '0', ...rows('union intersection difference', 'P 0 -'), ...rows('symmetric_difference issubset issuperset isdisjoint', '1') };
const COMPLEX_LIKE = { conjugate: '0', as_integer_ratio: '0', is_integer: '0' };

/** 持ち主（builtins・型・モジュール）→ 名前 → 決まり */
export const SIGNATURES = {
  builtins: {
    print: 'K *args * sep= end= file= flush=',
    ...rows('len abs repr chr ord any all hex bin oct callable id hash', '1'),
    range: 'P 1 3', min: 'P 1 - * key= default=', max: 'P 1 - * key= default=',
    sum: 'K iterable / start=', sorted: 'P 1 1 * key= reverse=', reversed: 'P 1 1', enumerate: 'K iterable start=', zip: 'K *args * strict=',
    str: 'K object= !encoding= !errors=', bool: 'P 0 1', int: 'K x= / base=', float: 'P 0 1', list: 'P 0 1', tuple: 'P 0 1', set: 'P 0 1', frozenset: 'P 0 1',
    round: 'K number ndigits=', isinstance: 'P 2 2', issubclass: 'P 2 2', hasattr: 'P 2 2', getattr: 'P 2 3', setattr: 'P 3 3', delattr: 'P 2 2',
    filter: 'P 2 2', iter: 'P 1 2', next: 'P 1 2', divmod: 'P 2 2', pow: 'K base exp mod=', format: 'P 1 2',
    staticmethod: 'P 1 1', classmethod: 'P 1 1', property: 'K fget= fset= !fdel= doc=', locals: '0', globals: '0', vars: 'P 0 1', dir: 'P 0 1',
    exit: 'Quitter.__call__:M code=', quit: 'Quitter.__call__:M code=',
    slice: 'P 1 3', super: 'P 0 2', input: 'P 0 1',
  },
  object: { __setattr__: 'P 3 3', __delattr__: 'P 2 2', __getattribute__: 'P 2 2', __eq__: 'P 2 2', __ne__: 'P 2 2', __str__: 'P 1 1' },
  list: {
    ...rows('append extend remove count', '1'), ...rows('reverse copy clear', '0'), insert: 'P 2 2', pop: 'P 0 1', index: 'P 1 3', sort: 'K * key= reverse=',
  },
  tuple: { index: 'P 1 3', count: '1' },
  str: {
    ...rows('upper lower isdigit isalpha title capitalize swapcase isalnum isspace isupper islower isdecimal isnumeric casefold istitle isascii isidentifier isprintable', '0'),
    ...rows('translate format_map', '1'), maketrans: 'P 1 3', expandtabs: 'K tabsize=',
    ...rows('join zfill partition rpartition removeprefix removesuffix', '1'),
    ...rows('strip lstrip rstrip', 'P 0 1'), split: 'K sep= maxsplit=', rsplit: 'K sep= maxsplit=', splitlines: 'K keepends=', replace: 'P 2 3',
    ...rows('find rfind index rindex count startswith endswith', FIND), ...rows('center ljust rjust', 'P 1 2'),
  },
  dict: DICT,
  Counter: {
    ...Object.fromEntries(Object.entries(DICT).map(([k, v]) => [k, `dict.${k}:${v}`])), copy: 'Counter.copy:M', most_common: 'Counter.most_common:M n=', elements: 'Counter.elements:M', total: 'Counter.total:M',
    update: 'Counter.update:M iterable= / **kwds', subtract: 'Counter.subtract:M iterable= / **kwds',
  },
  set: {
    ...SET_NEW, ...rows('add remove discard symmetric_difference_update', '1'), ...rows('pop clear', '0'),
    ...rows('update intersection_update difference_update', 'P 0 -'),
  },
  frozenset: SET_NEW,
  deque: {
    ...rows('append appendleft extend extendleft remove count', '1'), ...rows('pop popleft reverse copy clear', '0'),
    insert: 'T 2 2', index: FIND, rotate: 'deque.rotate:P 0 1',
  },
  generator: { send: '1', close: '0' },
  coroutine: { close: '0' },
  slice: { indices: '1' },
  int: { ...COMPLEX_LIKE, bit_length: '0', bit_count: '0' },
  float: COMPLEX_LIKE,
  math: {
    ...rows('sqrt exp log2 log10 sin cos tan asin acos atan fabs degrees radians floor ceil trunc isqrt factorial isfinite isinf isnan fsum sinh tanh asinh acosh atanh log1p expm1 modf', '1'),
    ...rows('fmod copysign dist', 'P 2 2'), lcm: 'P 0 -', prod: 'K iterable / * start=',
    log: 'P 1 2', pow: 'P 2 2', atan2: 'P 2 2', comb: 'P 2 2', perm: 'P 1 2', hypot: 'P 0 -', gcd: 'P 0 -', isclose: 'K a b * rel_tol= abs_tol=',
  },
  random: {
    seed: 'Random.seed:M a= !version=', random: 'Random.random:0', uniform: 'Random.uniform:M a b', getrandbits: 'Random.getrandbits:1',
    randrange: 'Random.randrange:M start stop= step=', randint: 'Random.randint:M a b', choice: 'Random.choice:M seq', shuffle: 'Random.shuffle:M x',
    sample: 'Random.sample:M population k * !counts=', choices: 'Random.choices:M population weights= * cum_weights= k=',
  },
  time: { ...rows('time time_ns perf_counter monotonic process_time', '0'), sleep: '1', strftime: 'T 1 2 !2', ctime: 'T 0 1 !1' },
  collections: { Counter: 'Counter.__init__:M iterable= / **kwds', defaultdict: 'P 0 2 **', deque: 'K iterable= maxlen=' },
  copy: { copy: 'F x', deepcopy: 'F x memo= !_nil=' },
  statistics: {
    ...rows('mean median median_low median_high mode multimode', 'F data'), fmean: 'F data !weights=',
    ...rows('pvariance pstdev', 'F data !mu='), ...rows('variance stdev', 'F data !xbar='),
  },
  string: { capwords: 'F s sep=' },
  sys: { exit: 'P 0 1', getrecursionlimit: '0', setrecursionlimit: '1' },
  dataclasses: {
    fields: 'F class_or_instance', asdict: 'F obj * !dict_factory=', astuple: 'F obj * !tuple_factory=', is_dataclass: 'F obj', replace: 'F obj / **changes',
  },
  heapq: {
    ...rows('heappush heapreplace heappushpop', 'P 2 2'), ...rows('heappop heapify', '1'), ...rows('nlargest nsmallest', 'F n iterable key='),
    merge: 'F *iterables * key= reverse=',
  },
  itertools: {
    count: 'K start= step=', ...rows('cycle pairwise', 'P 1 1'), repeat: 'K object times=', accumulate: 'K iterable func= * initial=', batched: 'K iterable n',
    chain: 'P 0 -', compress: 'K data selectors', ...rows('dropwhile takewhile filterfalse starmap', 'P 2 2'), groupby: 'K iterable key=', tee: 'P 1 2', islice: 'P 2 4',
    zip_longest: 'K *args * fillvalue=', product: 'K *args * repeat=', permutations: 'K iterable r=', ...rows('combinations combinations_with_replacement', 'K iterable r'),
  },
  'itertools.chain': { from_iterable: 'chain.from_iterable:1' },
  functools: {
    reduce: 'P 2 3', lru_cache: 'F maxsize= !typed=', cache: 'F user_function /', wraps: 'F wrapped !assigned= !updated=',
    ...rows('singledispatch', 'F func'), ...rows('cached_property', 'cached_property.__init__:M func'), singledispatchmethod: 'singledispatchmethod.__init__:M func',
    total_ordering: 'F cls', cmp_to_key: 'K mycmp',
  },
  re: { purge: 'F' },
  bisect: {
    ...rows('bisect bisect_right', 'bisect_right:K a x lo= hi= * key='), bisect_left: 'K a x lo= hi= * key=',
    ...rows('insort insort_right', 'insort_right:K a x lo= hi= * key='), insort_left: 'K a x lo= hi= * key=',
  },
  operator: {
    ...rows('itemgetter attrgetter', 'P 1 -'),
    ...rows('add sub mul truediv floordiv mod pow and_ or_ xor lshift rshift concat eq ne lt le gt ge is_ is_not contains getitem countOf indexOf', 'P 2 2'),
    ...rows('neg pos invert inv not_ truth abs index', '1'),
  },
  asyncio: {
    run: 'F main * !debug= !loop_factory=', sleep: 'F delay result=', create_task: 'F coro * name= !context=', ensure_future: 'F coro_or_future * !loop=',
    gather: 'F *coros * return_exceptions=', wait_for: 'F fut timeout', as_completed: 'F fs * timeout=', current_task: 'K !loop=',
    Queue: 'Queue.__init__:M maxsize=', Lock: 'Lock.__init__:M', Event: 'Event.__init__:M', TaskGroup: 'TaskGroup.__init__:M',
  },
  threading: { Lock: '_thread.allocate_lock:0', Event: 'Event.__init__:M', ...rows('current_thread main_thread active_count enumerate', 'F') },
  typing: { cast: 'F typ val', overload: 'F func', final: 'F f', runtime_checkable: 'F cls', no_type_check: 'F arg' },
  enum: { auto: 'auto.__init__:M !value=', unique: 'F enumeration' },
  abc: { abstractmethod: 'F funcobj' },
  // ── クラスのメソッド（self を除いた引数） ──
  Thread: { start: 'Thread.start:M', is_alive: 'Thread.is_alive:M', run: 'Thread.run:M', join: 'Thread.join:M timeout=' },
  namedtuple: { _asdict: 'M', _replace: 'M **kwds', _make: 'M iterable' },
  date: {
    ...rows('isoformat weekday isoweekday toordinal today', '0'), __init__: 'date:K year month day', strftime: 'K format', replace: 'K year= month= day=',
    fromordinal: 'T 1 1', fromisoformat: '1',
  },
  datetime: {
    __init__: 'datetime:K year month day hour= minute= second= microsecond= !tzinfo= * !fold=', isoformat: 'K sep= timespec=', ...rows('date time timestamp', '0'),
    replace: 'K year= month= day= hour= minute= second= microsecond= !tzinfo= * !fold=', now: 'K !tz=', strptime: 'T 2 2', combine: 'K date time !tzinfo=',
  },
  time_: {
    __init__: 'time:K hour= minute= second= microsecond= !tzinfo= * !fold=', isoformat: 'K timespec=', strftime: 'K format',
    replace: 'K hour= minute= second= microsecond= !tzinfo= * !fold=',
  },
  timedelta: { __init__: 'timedelta:K days= seconds= microseconds= milliseconds= minutes= hours= weeks=', total_seconds: '0' },
  TextIOWrapper: { write: '1', writelines: '_IOBase.writelines:1', ...rows('flush isatty', '0'), readline: 'P 0 1', read: 'P 0 1', readlines: '_IOBase.readlines:P 0 1 !1' },
  // 属性を取り出すたびに作る関数（Event・Queue・Future など。関数の名前で引く）
  methods: {
    ...rows('Event.set Event.clear Event.is_set Event.wait Queue.qsize Queue.empty Queue.full Queue.get Queue.get_nowait Queue.join Queue.task_done Condition.notify_all', 'M'),
    ...rows('LifoQueue.qsize LifoQueue.empty LifoQueue.full LifoQueue.task_done PriorityQueue.qsize PriorityQueue.empty PriorityQueue.full PriorityQueue.task_done', 'M'),
    ...rows('Lock.locked Lock.acquire Lock.release Future.done Future.running Future.cancelled Future.result Future.exception', 'M'),
    'Queue.put': 'M item', 'Queue.put_nowait': 'M item', 'lock.locked': '0', 'Future.cancel': 'M', 'Future.set_result': 'M result',
    'Future.add_done_callback': 'M fn', 'TaskGroup.create_task': 'M coro * name= !context=',
    ...rows('Task.done Task.cancelled Task.result Task.exception Task.get_name Task.get_coro Task.cancelling Task.uncancel', '0'),
    'Task.cancel': 'K msg=', 'Task.set_name': '1', 'Task.add_done_callback': 'K fn * !context=',
    ...rows('lock.release RLock.release', '0'),
    cache_info: '_lru_cache_wrapper.cache_info:0', cache_clear: '_lru_cache_wrapper.cache_clear:0',
  },
  /** 同じく、待つことのあるメソッド（pyCallG を持つ物）のうち、自分では引数を確かめないもの */
  waiting: {
    ...rows('Queue.get_nowait Queue.join LifoQueue.get_nowait LifoQueue.join PriorityQueue.get_nowait PriorityQueue.join', 'M'),
    'Future.add_done_callback': 'M fn',
    ...rows('lock.acquire RLock.acquire', 'K blocking= timeout='),
  },
  Match: { group: 'P 0 -', ...rows('start end span', 'P 0 1'), expand: 'K template' },
};

/** CPython の文面で、モジュールの名前が違うもの */
const OWNER_NAMES = { heapq: '_heapq', operator: '_operator' };
/** キーワード引数を受け取らないときの文面に、モジュールの名前が付かないもの（型として作られている関数） */
const TYPE_LIKE = new Set(['cycle', 'pairwise', 'chain', 'dropwhile', 'takewhile', 'filterfalse', 'starmap', 'islice', 'itemgetter', 'attrgetter', 'reduce', 'strftime', 'ctime', 'fromordinal', 'strptime']);

const cache = new Map();

/** 決まりの文字列を読む */
function compile(owner, name, spec) {
  const key = `${owner}.${name}`;
  if (cache.has(key)) return cache.get(key);
  const m = spec.match(/^(?:([\w.]+):)?(\S)(?: (.*))?$/);
  const plain = ['builtins', 'methods', 'waiting'].includes(owner) || (TYPE_LIKE.has(name) && !['str', 'list'].includes(owner));
  const sig = {
    style: m[2], short: m[1] ?? name, full: m[1] ?? (plain ? name : `${OWNER_NAMES[owner] ?? owner}.${name}`),
    params: [], rest: false, kwrest: false, min: 0, max: Infinity,
  };
  const words = (m[3] ?? '').split(' ').filter(Boolean);
  if (sig.style === 'P' || sig.style === 'T') {
    sig.min = Number(words.shift());
    const max = words.shift();
    sig.max = max === '-' ? Infinity : Number(max);
  }
  let kind = 'pos';
  for (const w of words) {
    if (w === '*') kind = 'kwonly';
    else if (w === '/') for (const p of sig.params) p.kind = 'posonly';
    else if (w.startsWith('**')) sig.kwrest = true;
    else if (w.startsWith('*')) sig.rest = true;
    else if (/^!\d$/.test(w)) sig.notYetFrom = Number(w[1]);   // その番目の引数はまだ使わない
    else {
      const [, no, n, opt] = w.match(/^(!?)(\w+)(=?)$/);
      sig.params.push({ name: n, kind, required: !opt, notYet: !!no });
    }
  }
  cache.set(key, sig);
  return sig;
}

/** 関数に引数の決まりを付ける。self：最初の引数が self（か cls）で、数えない */
export function sign(fn, owner, name, self = false) {
  const spec = SIGNATURES[owner]?.[name];
  if (spec !== undefined) {
    fn.pySig = compile(owner, name, spec);
    if (self) fn.pySigSelf = true;
  }
  return fn;
}

/** 名前 → 関数の表に、まとめて決まりを付ける（モジュールの属性・クラスのメソッド）。classmethod は中の関数に付ける */
export function signAll(attrs, owner, self = false) {
  for (const [name, v] of Object.entries(attrs)) {
    const fn = v?.__type__ === 'PyClassMethod' ? v.fn : v;
    if (fn !== null && (typeof fn === 'function' || typeof fn?.pyCallG === 'function') && !fn.pySig) sign(fn, owner, name, self);
  }
  return attrs;
}

const err = (text, loc) => new PyError('TypeError', text, loc);

/** 位置だけの関数（0・1・P・T）の引数の数を確かめる */
function checkPositional(sig, n, loc) {
  if (n >= sig.min && n <= sig.max) return;
  const fixed = sig.min === sig.max;
  if (sig.style === 'P') {
    if (fixed) throw err(`${sig.short} の引数は ${sig.min} 個です（${n} 個渡されました）`, loc);
    throw err(n < sig.min ? `${sig.short} の引数は ${sig.min} 個以上です（${n} 個渡されました）` : `${sig.short} の引数は ${sig.max} 個までです（${n} 個渡されました）`, loc);
  }
  if (fixed) throw err(`${sig.short}() の引数はちょうど ${sig.min} 個です（${n} 個渡されました）`, loc);
  throw err(n < sig.min ? `${sig.short}() の引数は ${sig.min} 個以上です（${n} 個渡されました）` : `${sig.short}() の引数は ${sig.max} 個までです（${n} 個渡されました）`, loc);
}

/** C で書かれた、名前付き引数のある関数（K）の引数の数を確かめる（CPython の vgetargskeywords と同じ順） */
function checkClinic(sig, args, names, loc) {
  const pos = sig.params.filter(p => p.kind !== 'kwonly');
  const given = args.length + names.length;
  if (!sig.rest) {
    if (given > sig.params.length) throw err(`${sig.short}() の引数は ${sig.params.length} 個までです（${given} 個渡されました）`, loc);
    if (args.length > pos.length) {
      throw err(pos.length ? `${sig.short}() の位置引数は ${pos.length} 個までです（${args.length} 個渡されました）` : `${sig.short}() は位置引数を受け取りません`, loc);
    }
  }
  const minPosOnly = pos.filter(p => p.kind === 'posonly' && p.required).length;
  if (args.length < minPosOnly) throw err(`${sig.short}() の位置引数は ${minPosOnly} 個以上です（${args.length} 個渡されました）`, loc);
  pos.forEach((p, i) => {
    if (i < args.length && p.kind === 'pos' && names.includes(p.name)) throw err(`${sig.short}() の引数 '${p.name}' が、位置（${i + 1} 番目）と名前の両方で渡されています`, loc);
    if (p.required && i >= args.length && !names.includes(p.name)) throw err(`${sig.short}() に引数 '${p.name}'（${i + 1} 番目）がありません`, loc);
  });
}

/** Python で書かれた関数（F・M）の引数の数を確かめる（評価器の bindArgs と同じ文面） */
function checkPython(sig, args, names, loc) {
  const pos = sig.params.filter(p => p.kind !== 'kwonly');
  const self = sig.style === 'M' ? 1 : 0;
  pos.forEach((p, i) => { if (i < args.length && p.kind === 'pos' && names.includes(p.name)) throw err(`${sig.short}() の引数 ${p.name} が 2 回指定されています`, loc); });
  if (args.length > pos.length && !sig.rest) {
    const min = pos.filter(p => p.required).length;
    throw err(min < pos.length ? `${sig.short}() の位置引数は ${min + self}〜${pos.length + self} 個ですが、${args.length + self} 個渡されました`
      : `${sig.short}() の位置引数は ${pos.length + self} 個までですが、${args.length + self} 個渡されました`, loc);
  }
  const missing = pos.filter((p, i) => p.required && i >= args.length && !names.includes(p.name)).map(p => `'${p.name}'`);
  if (missing.length === 1) throw err(`${sig.short}() の引数 ${missing[0]} が渡されていません`, loc);
  if (missing.length) throw err(`${sig.short}() の引数 ${missing.join('・')} の ${missing.length} 個が渡されていません`, loc);
}

/**
 * 引数を決まりに照らし合わせ、[args, kwargs] を返す（名前で渡した引数は位置に直す。渡されなかった所は undefined）。
 * @throws {PyError} 決まりに合わない（TypeError）・まだ対応していない引数（NotImplemented）
 */
export function applySignature(fn, args0, kwargs, loc) {
  const sig = fn.pySig;
  const head = fn.pySigSelf ? args0.slice(0, 1) : [];
  const args = fn.pySigSelf ? args0.slice(1) : args0;
  const names = Object.keys(kwargs);
  const notYet = (what) => new PyError('NotImplemented', `${sig.short}() の引数 ${what} はまだ対応していません`, loc);

  if ('01PT'.includes(sig.style)) {
    if (names.length && !sig.params.length && !sig.kwrest) throw err(`${sig.full}() はキーワード引数を受け取りません`, loc);
    if (sig.style === '0') { if (args.length) throw err(`${sig.full}() は引数を受け取りません（${args.length} 個渡されました）`, loc); }
    else if (sig.style === '1') { if (args.length !== 1) throw err(`${sig.full}() の引数は 1 個です（${args.length} 個渡されました）`, loc); }
    else checkPositional(sig, args.length, loc);
    if (sig.notYetFrom && args.length >= sig.notYetFrom && args[sig.notYetFrom - 1] !== null) throw notYet(`${sig.notYetFrom} 番目`);
  } else if (sig.style === 'K') checkClinic(sig, args, names, loc);

  const unknown = sig.kwrest ? undefined : names.find(k => !sig.params.some(p => p.name === k && p.kind !== 'posonly'));
  if (unknown !== undefined) {
    if ('FM'.includes(sig.style)) throw err(`${sig.short}() に ${unknown} という名前の引数はありません`, loc);
    // sorted() は、中で list.sort() に渡している（CPython の文面も sort()）
    throw err(`${sig.short === 'sorted' ? 'sort' : sig.short}() に '${unknown}' という名前付きの引数は使えません`, loc);
  }
  if ('FM'.includes(sig.style)) checkPython(sig, args, names, loc);
  if (!sig.params.length) return [args0, kwargs];

  const out = [...args], rest = {};
  const pos = sig.params.filter(p => p.kind !== 'kwonly');
  for (const k of names) {
    const i = pos.findIndex(p => p.name === k && p.kind === 'pos');
    if (i >= 0) out[i] = kwargs[k]; else rest[k] = kwargs[k];
  }
  for (const p of sig.params) {
    if (!p.notYet) continue;
    const v = p.kind === 'kwonly' ? rest[p.name] : out[pos.indexOf(p)];
    if (v !== undefined && v !== null && v !== false) throw notYet(p.name);
  }
  for (let i = 0; i < out.length; i++) if (!(i in out)) out[i] = undefined;   // 穴を undefined にそろえる（分割代入の既定値が効くように）
  return [[...head, ...out], rest];
}
