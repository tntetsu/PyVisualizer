/**
 * lib/futures.js — concurrent.futures モジュール（ADR-048 の段階 2：ThreadPoolExecutor・Future・as_completed・wait）
 *
 * - ThreadPoolExecutor は CPython 3.12 の concurrent/futures/thread.py と同じ手順で動かす：submit ごとに、空いているスレッドが
 *   なければ（idle の数が 0）上限までスレッドを足す。スレッドの名前は ThreadPoolExecutor-番号_番号（thread_name_prefix を
 *   渡せばそれ）。スレッドは仕事の列から 1 つずつ取って動かし、終わりの印（None）を受けたら、ほかのスレッドのために印を戻して終わる
 * - main が終わったら、shutdown していない Executor のスレッドにも終わりの印を送る（CPython の threading._register_atexit）
 * - 待つ操作（result・exception・shutdown(wait=True)・with の終わり・map・wait）は「呼べる物」（pyCallG）にし、駆動役の上で止まる。
 *   as_completed は for 文の各回で待つ（for 文が pyNextG を使う）
 * - 名前・repr・エラーの文面は CPython 3.12 と同じ（repr のアドレスは書かない）
 */
import { noteHeapWrite } from 'js-interpreter/core';
import { PyError, PyIterator, isNum, isBool, num, typeName, snapshotOf, truthy, iterate, repr, str, makeSet, makeTuple } from '../values.js';
import { PyClass, EXCEPTIONS, MODULE_EXCEPTIONS, PyRaise, toPyException } from '../objects.js';
import { makeNamedTupleClass, buildNamedTuple } from './namedtuple.js';
import { threadingHooks } from './threading.js';
import { NestedBlockError } from '../threads.js';

const def = (name, fn) => { fn.pyName = name; return fn; };

/** 既定の max_workers（CPython は min(32, CPU の数 + 4) で、機械で変わる。CPU 4 つの機械と同じ 8 にする。ADR-048 の段階 2） */
export const DEFAULT_MAX_WORKERS = 8;

const FuturesError = new PyClass('Error', [EXCEPTIONS.Exception], {}, { builtin: true });
FuturesError.moduleName = 'concurrent.futures._base';
export const CancelledError = new PyClass('CancelledError', [FuturesError], {}, { builtin: true });
CancelledError.moduleName = 'concurrent.futures._base';
MODULE_EXCEPTIONS.CancelledError = CancelledError;

const DoneAndNotDone = makeNamedTupleClass('DoneAndNotDoneFutures', ['done', 'not_done']);

const genMethod = (name, g) => ({
  pyName: name,
  name,
  get pyBindable() { return true; },
  * pyCallG(args, kwargs, h) { return yield* g(args, kwargs, h); },
  pyRepr() { return `<built-in method ${name}>`; },
  toString() { return this.pyRepr(); },
});

const genFunction = (name, g) => ({
  pyName: name,
  name,
  * pyCallG(args, kwargs, h) { return yield* g(args, kwargs, h); },
  pyRepr() { return `<function ${name}>`; },
  toString() { return this.pyRepr(); },
});

function bindArgs(fname, names, defaults, args, kwargs, loc) {
  if (args.length > names.length) throw new PyError('TypeError', `${fname}() の位置引数は ${names.length} 個までです（${args.length} 個渡されました）`, loc);
  const out = { ...defaults };
  args.forEach((v, i) => { out[names[i]] = v; });
  for (const [k, v] of Object.entries(kwargs)) {
    if (!names.includes(k)) throw new PyError('TypeError', `${fname}() に '${k}' というキーワード引数はありません`, loc);
    if (names.indexOf(k) < args.length) throw new PyError('TypeError', `${fname}() の引数 '${k}' が 2 回渡されました`, loc);
    out[k] = v;
  }
  return out;
}

function seconds(v, fname, loc) {
  if (v === null || v === undefined) return null;
  if (!isNum(v) || isBool(v)) throw new PyError('TypeError', `${fname}() の timeout には数が必要です（${typeName(v)} が渡されました）`, loc);
  return Math.max(num(v), 0);
}

const threads = (rt, loc) => {
  if (!rt?.threads) throw new PyError('RuntimeError', 'スレッドを動かす準備ができていません（評価器の誤り）', loc);
  return rt.threads;
};

/** 関数を、今のスレッドの駆動役の上で呼ぶ */
function* call(fn, args, kwargs, rt, loc) {
  const h = threadingHooks();
  const r = yield h.callG(fn, args, kwargs, rt, loc);
  if (h.isThrow(r)) throw r.value;
  return r;
}

const timeoutError = (loc, text) => new PyError('TimeoutError', text, loc);

/** 仕事の例外を、結果を取り出した所で投げ直す（評価器の raise と同じく、文は「型の名前: str(例外)」） */
const reraise = (exc, loc) => {
  const t = str(exc);
  return new PyRaise(exc, loc, `${exc.cls.name}${t ? `: ${t}` : ''}${loc ? `（${loc.line}行目）` : ''}`);
};

/** Future（submit が作る。Future() で作ることもできる） */
export class PyFuture {
  constructor(rt) {
    Object.defineProperty(this, 'rt', { value: rt, enumerable: false });
    /** pending・running・cancelled・finished */
    this.state = 'pending';
    Object.defineProperty(this, 'st', { value: { result: null, exc: null, waiters: [], listeners: [], callbacks: [] }, enumerable: false });
  }
  get T() { return threads(this.rt, null); }
  get pyTypeName() { return 'Future'; }
  /** 集合・辞書のキーにできる（同じ物かで比べる。CPython の object.__hash__） */
  get pyIdentityHash() { return true; }
  get done() { return this.state === 'cancelled' || this.state === 'finished'; }
  pyRepr() {
    if (this.state !== 'finished') return `<Future state=${this.state}>`;
    return this.st.exc ? `<Future state=finished raised ${this.st.exc.cls.name}>` : `<Future state=finished returned ${typeName(this.st.result)}>`;
  }
  toString() { return this.pyRepr(); }
  pySnapshot() { return snapshotOf('Future', this.pyRepr()); }

  /** 結果か例外を決めて、待っているスレッドを起こし、as_completed・wait に知らせ、add_done_callback の関数を呼ぶ */
  * settleG(result, exc, loc) {
    this.state = exc === 'cancelled' ? 'cancelled' : 'finished';
    if (exc !== 'cancelled') { this.st.result = result; this.st.exc = exc; }
    noteHeapWrite();
    this.T.race.release(this.T.cur, this);
    this.T.wakeFrom(this.st.waiters, null);
    for (const f of this.st.listeners.splice(0)) f(this);
    for (const cb of this.st.callbacks.splice(0)) yield* this.runCallbackG(cb, loc);
  }

  /** add_done_callback の関数を呼ぶ。例外は CPython と同じく知らせるだけ（呼んだ側には伝えない） */
  * runCallbackG(cb, loc, h = null) {
    try {
      // 呼んだ所（add_done_callback）で呼ぶときは、その深さで（h.call）。仕事を終えたスレッドの中では、スレッドの一番上で
      if (h) {
        const r = yield h.call(cb, [this], {});
        if (threadingHooks().isThrow(r)) throw r.value;
      } else yield* call(cb, [this], {}, this.rt, loc);
    } catch (e) {
      const exc = toPyException(e);
      if (!exc) throw e;
      this.rt.threads.hooks.callbackError?.(this, exc);
    }
  }

  /** 終わるまで（timeout 秒まで）待つ。終わったら true */
  * waitDoneG(timeout, loc) {
    if (!this.done && !(timeout !== null && timeout <= 0)) {
      yield* this.T.waitOn(this.st.waiters, timeout, 'Future.result', { ja: 'Future の結果', en: 'the result of a Future' }, loc);
    }
    if (this.done) this.T.race.acquire(this.T.cur, this);
    return this.done;
  }

  * resultG(timeout, loc) {
    if (!(yield* this.waitDoneG(timeout, loc))) throw timeoutError(loc, '');
    if (this.state === 'cancelled') throw cancelled(loc);
    if (this.st.exc) throw reraise(this.st.exc, loc);
    return this.st.result;
  }

  * exceptionG(timeout, loc) {
    if (!(yield* this.waitDoneG(timeout, loc))) throw timeoutError(loc, '');
    if (this.state === 'cancelled') throw cancelled(loc);
    return this.st.exc;
  }

  cancel() {
    if (this.state === 'running' || this.state === 'finished') return false;
    if (this.state === 'pending') {
      this.state = 'cancelled';
      noteHeapWrite();
      this.T.wakeFrom(this.st.waiters, null);
      for (const f of this.st.listeners.splice(0)) f(this);
    }
    return true;
  }

  pyGetAttr(name) {
    const f = this;
    switch (name) {
      case 'result': return genMethod('Future.result', function* (args, kwargs, h) {
        return yield* f.resultG(seconds(bindArgs('Future.result', ['timeout'], { timeout: null }, args, kwargs, h.loc).timeout, 'result', h.loc), h.loc);
      });
      case 'exception': return genMethod('Future.exception', function* (args, kwargs, h) {
        return yield* f.exceptionG(seconds(bindArgs('Future.exception', ['timeout'], { timeout: null }, args, kwargs, h.loc).timeout, 'exception', h.loc), h.loc);
      });
      case 'done': return def('Future.done', () => f.done);
      case 'running': return def('Future.running', () => f.state === 'running');
      case 'cancelled': return def('Future.cancelled', () => f.state === 'cancelled');
      case 'cancel': return def('Future.cancel', () => f.cancel());
      case 'add_done_callback': return genMethod('Future.add_done_callback', function* (args, kwargs, h) {
        const a = bindArgs('Future.add_done_callback', ['fn'], {}, args, kwargs, h.loc);
        if (f.done) yield* f.runCallbackG(a.fn, h.loc, h);
        else f.st.callbacks.push(a.fn);
        return null;
      });
      default: return undefined;
    }
  }
}

const cancelled = (loc) => {
  const e = new PyError('CancelledError', '', loc);
  e.pyArgs = [];
  return e;
};

/** ThreadPoolExecutor(max_workers=None, thread_name_prefix='') */
export class PyThreadPoolExecutor {
  constructor(rt, maxWorkers, prefix) {
    Object.defineProperty(this, 'rt', { value: rt, enumerable: false });
    const T = threads(rt, null);
    this.max = maxWorkers;
    this.prefix = prefix || `ThreadPoolExecutor-${T.nextPool++}`;
    this.shutdown = false;
    Object.defineProperty(this, 'st', {
      value: { queue: T.newQueue(0), idle: T.newSemaphore(0, false), threads: [] },
      enumerable: false,
    });
    // main が終わったら、スレッドに終わりの印を送る（CPython の _python_exit）
    T.exitHooks.push(() => this.#signalExit());
  }
  get T() { return threads(this.rt, null); }
  get pyTypeName() { return 'ThreadPoolExecutor'; }
  pyRepr() { return '<concurrent.futures.thread.ThreadPoolExecutor object>'; }
  toString() { return this.pyRepr(); }
  pySnapshot() { return snapshotOf('ThreadPoolExecutor', `${this.pyRepr()}（スレッド ${this.st.threads.length} 個${this.shutdown ? '・shutdown 済み' : ''}）`); }

  /** 仕事の列に入れる（列は大きさの上限がないので待たない） */
  #put(item) {
    const T = this.T;
    const q = this.st.queue;
    q.items.push(item);
    q.unfinished += 1;
    T.race.release(T.cur, q);
    T.wakeFrom(q.getters, 1);
  }

  #signalExit() {
    if (this.st.threads.length) this.#put(null);
  }

  * submitG(fn, args, kwargs, loc) {
    if (this.shutdown) throw new PyError('RuntimeError', 'shutdown() した Executor には、新しい仕事を submit() できません', loc);
    if (this.T.exited) throw new PyError('RuntimeError', 'プログラムの終わりの後には、新しい仕事を submit() できません', loc);
    const f = new PyFuture(this.rt);
    this.#put({ f, fn, args, kwargs, loc });
    this.#adjust(loc);
    noteHeapWrite();
    return f;
  }

  /** CPython の _adjust_thread_count：空いているスレッドがあれば（idle を 1 つ取れれば）足さない。なければ上限まで足す */
  #adjust(loc) {
    const T = this.T;
    const idle = this.st.idle;
    if (idle.value > 0) { idle.value -= 1; return; }
    const n = this.st.threads.length;
    if (n >= this.max) return;
    const th = T.create({ name: `${this.prefix}_${n}`, body: (t) => this.#worker(t) });
    this.st.threads.push(th);
    T.start(th, loc);
  }

  /** スレッドの本体（CPython の _worker） */
  * #worker(th) {
    const T = this.T;
    for (;;) {
      const r = yield* T.queueGet(this.st.queue, (items) => items.shift(), true, null, th.createdAt);
      const item = r.value;
      if (item === null) {
        // 終わりの印：ほかのスレッドのために戻して終わる
        if (T.exited) this.shutdown = true;
        this.#put(null);
        return null;
      }
      const f = item.f;
      if (f.state === 'cancelled') { T.semRelease(this.st.idle, 1, item.loc); continue; }
      f.state = 'running';
      noteHeapWrite();
      let result = null;
      let exc = null;
      try {
        result = yield* call(item.fn, item.args, item.kwargs, this.rt, item.loc);
      } catch (e) {
        exc = toPyException(e);
        if (!exc) throw e;
      }
      yield* f.settleG(result, exc, item.loc);
      T.semRelease(this.st.idle, 1, item.loc);
    }
  }

  /** shutdown(wait=True, cancel_futures=False) */
  * shutdownG(wait, cancelFutures, loc) {
    this.shutdown = true;
    if (cancelFutures) {
      const q = this.st.queue;
      for (const item of q.items.splice(0)) if (item) item.f.cancel();
    }
    this.#put(null);
    noteHeapWrite();
    if (wait) for (const th of this.st.threads) yield* this.T.join(th, null, loc);
    return null;
  }

  /** map(fn, *iterables, timeout=None)：すべてを submit し、すべてが終わるまで待ってから、結果を順に返すイテレーターを返す（ADR-048 の段階 2） */
  * mapG(args, kwargs, loc) {
    const a = bindArgs('Executor.map', ['timeout', 'chunksize'], { timeout: null, chunksize: 1 }, [], kwargs, loc);
    if (!args.length) throw new PyError('TypeError', 'Executor.map() には fn が必要です', loc);
    const [fn, ...iterables] = args;
    const its = iterables.map(x => iterate(x, loc));
    const fs = [];
    for (;;) {
      const row = [];
      for (const it of its) {
        const r = it.next();
        if (r.done) { row.length = 0; break; }
        row.push(r.value);
      }
      if (!its.length || row.length !== its.length) break;
      fs.push(yield* this.submitG(fn, row, {}, loc));
    }
    const timeout = seconds(a.timeout, 'map', loc);
    const end = timeout !== null ? this.T.now + timeout : null;
    for (const f of fs) {
      const left = end !== null ? end - this.T.now : null;
      if (!(yield* f.waitDoneG(left, loc))) throw timeoutError(loc, '');
    }
    // 結果を順に返す。例外で終わった仕事に来たら、その例外を投げる（CPython と同じ所で）
    let i = 0;
    const src = {
      next() {
        if (i >= fs.length) return { done: true, value: undefined };
        const f = fs[i++];
        if (f.state === 'cancelled') throw cancelled(loc);
        if (f.st.exc) throw reraise(f.st.exc, loc);
        return { done: false, value: f.st.result };
      },
    };
    return new PyIterator('generator', null, src);
  }

  * pyEnterG() { return this; }
  * pyExitG(loc) { yield* this.shutdownG(true, false, loc); }

  pyGetAttr(name) {
    const ex = this;
    switch (name) {
      case 'submit': return genMethod('ThreadPoolExecutor.submit', function* (args, kwargs, h) {
        if (!args.length) throw new PyError('TypeError', 'ThreadPoolExecutor.submit() には fn が必要です', h.loc);
        return yield* ex.submitG(args[0], args.slice(1), kwargs, h.loc);
      });
      case 'map': return genMethod('ThreadPoolExecutor.map', function* (args, kwargs, h) { return yield* ex.mapG(args, kwargs, h.loc); });
      case 'shutdown': return genMethod('ThreadPoolExecutor.shutdown', function* (args, kwargs, h) {
        const a = bindArgs('Executor.shutdown', ['wait', 'cancel_futures'], { wait: true, cancel_futures: false }, args, kwargs, h.loc);
        return yield* ex.shutdownG(truthy(a.wait), truthy(a.cancel_futures), h.loc);
      });
      case '__enter__': return def('__enter__', () => ex);
      case '__exit__': return genMethod('__exit__', function* (_a, _k, h) { yield* ex.shutdownG(true, false, h.loc); return false; });
      default: return undefined;
    }
  }
}

/** fs（Future の並び）を JS の配列にする */
function futuresOf(fs, fname, loc) {
  const out = [];
  for (const f of iterate(fs, loc)) {
    if (!(f instanceof PyFuture)) throw new PyError('AttributeError', `${fname}() には Future の並びを渡します（${typeName(f)} が入っていました）`, loc);
    if (!out.includes(f)) out.push(f);
  }
  return out;
}

/**
 * as_completed(fs, timeout=None)：終わった順に Future を返すイテレーター。for 文は各回で待つ（pyNextG）。
 * 組み込みの関数（list() など）で回して、まだ終わっていない物があれば、★8 と同じエラー
 */
function asCompleted(rt, fs, timeout, loc) {
  const T = threads(rt, loc);
  const ready = fs.filter(f => f.done);
  let pending = fs.length - ready.length;
  const wakeList = [];
  for (const f of fs) {
    if (!f.done) f.st.listeners.push((g) => { ready.push(g); pending -= 1; T.wakeFrom(wakeList, null); });
  }
  const end = timeout !== null ? T.now + timeout : null;
  const take = () => {
    const f = ready.shift();
    T.race.acquire(T.cur, f);
    return { done: false, value: f };
  };
  const src = {
    next() {
      if (ready.length) return take();
      if (pending === 0) return { done: true, value: undefined };
      throw new NestedBlockError(loc);
    },
  };
  const it = new PyIterator('generator', null, src);
  Object.defineProperty(it, 'pyNextG', {
    enumerable: false,
    value: function* (at) {
      while (!ready.length && pending > 0) {
        const left = end !== null ? end - T.now : null;
        if (left !== null && left <= 0) throw timeoutError(at, `${pending} (of ${fs.length}) futures unfinished`);
        yield* T.waitOn(wakeList, left, 'as_completed', { ja: 'Future のどれかの終わり', en: 'any Future to finish' }, at);
      }
      return src.next();
    },
  });
  return it;
}

/** wait(fs, timeout=None, return_when=ALL_COMPLETED) */
function* waitFutures(rt, fs, timeout, when, loc) {
  const T = threads(rt, loc);
  const enough = () => {
    const done = fs.filter(f => f.done);
    if (when === 'FIRST_COMPLETED') return done.length > 0;
    if (when === 'FIRST_EXCEPTION') return done.some(f => f.state === 'finished' && f.st.exc) || done.length === fs.length;
    return done.length === fs.length;
  };
  const wakeList = [];
  const end = timeout !== null ? T.now + timeout : null;
  while (!enough()) {
    const left = end !== null ? end - T.now : null;
    if (left !== null && left <= 0) break;
    for (const f of fs) if (!f.done) f.st.listeners.push(() => T.wakeFrom(wakeList, null));
    yield* T.waitOn(wakeList, left, 'wait', { ja: 'Future の終わり', en: 'Futures to finish' }, loc);
  }
  const done = fs.filter(f => f.done);
  for (const f of done) T.race.acquire(T.cur, f);
  return buildNamedTuple(DoneAndNotDone, [makeSet(done, loc), makeSet(fs.filter(f => !f.done), loc)], {}, loc);
}

export function makeFuturesModule() {
  return {
    ThreadPoolExecutor: def('ThreadPoolExecutor', (args, kwargs, ctx) => {
      const a = bindArgs('ThreadPoolExecutor.__init__', ['max_workers', 'thread_name_prefix', 'initializer', 'initargs'],
        { max_workers: null, thread_name_prefix: '', initializer: null, initargs: makeTuple([]) }, args, kwargs, ctx.loc);
      if (a.initializer !== null) throw new PyError('NotImplemented', 'ThreadPoolExecutor の initializer はまだ対応していません', ctx.loc);
      let max = DEFAULT_MAX_WORKERS;
      if (a.max_workers !== null) {
        if (!isNum(a.max_workers) || isBool(a.max_workers)) throw new PyError('TypeError', `max_workers には整数が必要です（${typeName(a.max_workers)} が渡されました）`, ctx.loc);
        max = Number(a.max_workers);
        if (max <= 0) throw new PyError('ValueError', 'max_workers は 1 以上にします', ctx.loc);
      }
      // CPython と同じく、偽の値なら既定の名前、そうでなければ str() にする
      return new PyThreadPoolExecutor(ctx.rt, max, truthy(a.thread_name_prefix) ? str(a.thread_name_prefix) : '');
    }),
    Future: def('Future', (args, _k, ctx) => {
      if (args.length) throw new PyError('TypeError', 'Future.__init__() は引数を取りません', ctx.loc);
      threads(ctx.rt, ctx.loc);
      return new PyFuture(ctx.rt);
    }),
    as_completed: def('as_completed', (args, kwargs, ctx) => {
      const a = bindArgs('as_completed', ['fs', 'timeout'], { timeout: null }, args, kwargs, ctx.loc);
      return asCompleted(ctx.rt, futuresOf(a.fs, 'as_completed', ctx.loc), seconds(a.timeout, 'as_completed', ctx.loc), ctx.loc);
    }),
    wait: genFunction('wait', function* (args, kwargs, h) {
      const a = bindArgs('wait', ['fs', 'timeout', 'return_when'], { timeout: null, return_when: 'ALL_COMPLETED' }, args, kwargs, h.loc);
      if (!['ALL_COMPLETED', 'FIRST_COMPLETED', 'FIRST_EXCEPTION'].includes(a.return_when)) {
        throw new PyError('ValueError', `return_when には ALL_COMPLETED・FIRST_COMPLETED・FIRST_EXCEPTION のどれかを渡します（${repr(a.return_when)} が渡されました）`, h.loc);
      }
      return yield* waitFutures(h.rt, futuresOf(a.fs, 'wait', h.loc), seconds(a.timeout, 'wait', h.loc), a.return_when, h.loc);
    }),
    ALL_COMPLETED: 'ALL_COMPLETED',
    FIRST_COMPLETED: 'FIRST_COMPLETED',
    FIRST_EXCEPTION: 'FIRST_EXCEPTION',
    CancelledError,
    TimeoutError: EXCEPTIONS.TimeoutError,
  };
}

export const makeConcurrentModule = () => ({});
