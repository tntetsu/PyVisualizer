/**
 * asyncio.js — async／await のイベントループと asyncio のモジュール（ADR-020）
 *
 * - 自前のイベントループ（決定 3）：待ち行列（call_soon）と、時刻の順のタイマー（call_later）。1 回り（runOnce）で、回りの初めに
 *   待ち行列にあった物だけを順に動かす（CPython の BaseEventLoop._run_once と同じ）。ホストの Promise・タイマーは使わない
 * - 仮の時計（決定 4）：本当には待たない。待ち行列が空なら、いちばん早いタイマーの時刻まで時計を進める（time.time() なども進む）
 * - タスク（決定 2）：コルーチンを包み、1 回ずつ進める（CPython の Task.__step・__wakeup と同じ順）。タスク 1 つを実行の流れ 1 本にする
 *   （評価器の addTaskFlow）。タスクの中で await したコルーチンは、同じ流れのスタックに積まれる
 * - 進めるものがないとき（決定 6）：待っているタスクがあるのに、待ち行列もタイマーも空なら、エラーで止める（CPython は終わらない）
 * - 捕まえなかったタスクの例外・await しなかったコルーチン（決定 5）：プログラムの終わりに、CPython の標準エラーと同じ文を説明付きで出す
 *
 * 評価器（interpreter.js）の部品は setAsyncHooks で受け取る（このファイルから interpreter.js を import しないため）。
 * 値（Task・Future・Queue など）は pyTypeName・pyRepr・pyGetAttr・pySnapshot を持ち、values.js・builtins.js がそれを使う
 */
import { noteHeapWrite } from 'js-interpreter/core';
import { PyError, PyCoroutine, PyIterator, repr, str, isNum, num, isInt, isBool, iterate } from './values.js';
import { getRuntimeLang } from './messages-en.js';
import {
  PyClass, EXCEPTIONS, MODULE_EXCEPTIONS, makeException, PyRaise, toPyException, invoke, exceptionText,
} from './objects.js';

/** @type {{ resume: Function, awaitValue: Function, pause: Function, makeNative: Function, addTaskFlow: Function }|null} */
let hooks = null;
export function setAsyncHooks(h) { hooks = h; }

const def = (name, fn) => { fn.pyName = name; return fn; };

// ── 例外 ──────────────────────────────────────────────────────────────────────

const mkExc = (name, base) => {
  const cls = new PyClass(name, [base], {}, { builtin: true });
  cls.moduleName = 'asyncio';
  MODULE_EXCEPTIONS[name] = cls;
  return cls;
};
export const CancelledError = mkExc('CancelledError', EXCEPTIONS.BaseException);
export const InvalidStateError = mkExc('InvalidStateError', EXCEPTIONS.Exception);
export const QueueEmpty = mkExc('QueueEmpty', EXCEPTIONS.Exception);
export const QueueFull = mkExc('QueueFull', EXCEPTIONS.Exception);

/** 例外のクラスの例外を作って投げられる形にする（評価器の raise と同じく、文は「型の名前: str(例外)」） */
function raiseOf(cls, args, loc) {
  const exc = makeException(cls, args);
  const t = exceptionText(exc, str, repr);
  return new PyRaise(exc, loc, (t ? [cls.name, t].join(': ') : cls.name) + (loc ? `（${loc.line}行目）` : ''));
}
/** 例外のインスタンスを投げ直せる形にする */
const reraise = (exc, loc) => {
  const t = exceptionText(exc, str, repr);
  return new PyRaise(exc, loc, (t ? [exc.cls.name, t].join(': ') : exc.cls.name) + (loc ? `（${loc.line}行目）` : ''));
};
const cancelledError = (msg, loc) => raiseOf(CancelledError, msg === null || msg === undefined ? [] : [msg], loc);
/** err（JS の例外）が CancelledError か */
const isCancelled = (err) => !!toPyException(err)?.cls.mro.includes(CancelledError);

/** Python の例外でない JS の例外（ステップ数の上限・評価器の誤り）か。タスクに閉じ込めず、そのまま外へ投げる */
const isFatal = (err) => !toPyException(err);

// ── イベントループ ───────────────────────────────────────────────────────────

class Loop {
  constructor(rt) {
    this.rt = rt;
    this.time = 0;          // 仮の時計（秒）
    this.ready = [];        // 待ち行列（{ fn, cancelled }）
    this.timers = [];       // 時刻の順のタイマー（{ when, seq, fn, cancelled }。同じ時刻なら作った順）
    this.seq = 0;
    this.stopping = false;
    this.tasks = [];
    this.current = null;    // いま進めているタスク
  }

  callSoon(fn) {
    const h = { fn, cancelled: false };
    this.ready.push(h);
    return h;
  }

  callLater(delay, fn) {
    const h = { when: this.time + Math.max(0, delay), seq: this.seq++, fn, cancelled: false };
    let i = this.timers.length;
    while (i > 0 && (this.timers[i - 1].when > h.when || (this.timers[i - 1].when === h.when && this.timers[i - 1].seq > h.seq))) i--;
    this.timers.splice(i, 0, h);
    return h;
  }

  /** 1 回り：待ち行列が空なら時計を次のタイマーまで進め、時刻の来たタイマーを待ち行列に移し、回りの初めにあった物を順に動かす */
  runOnce(loc) {
    this.timers = this.timers.filter(h => !h.cancelled);
    if (this.ready.length === 0 && !this.stopping) {
      if (this.timers.length === 0) {
        this.deadlocked = true;
        throw new PyError('RuntimeError', 'すべてのタスクが待ったままで、進められるものがありません（Python 本体では、プログラムが止まったまま終わりません）', loc);
      }
      const t = this.timers[0].when;
      if (t > this.time) this.advance(t - this.time);
    }
    while (this.timers.length && this.timers[0].when <= this.time) this.ready.push(this.timers.shift());
    const n = this.ready.length;
    for (let i = 0; i < n; i++) {
      const h = this.ready.shift();
      if (!h.cancelled) h.fn();
    }
  }

  /** 仮の時計を進める（time.time()・time.monotonic() なども同じだけ進む） */
  advance(dt) {
    this.time += dt;
    this.rt.clockOffset = (this.rt.clockOffset ?? 0) + dt;
  }

  /** fut が決まるまで回す（CPython の run_until_complete：決まったら、その回りを終えてから止める） */
  runUntilComplete(fut, loc) {
    fut.addDoneCallback(() => { this.stopping = true; });
    try {
      for (;;) {
        this.runOnce(loc);
        if (this.stopping) break;
      }
    } finally {
      this.stopping = false;
    }
  }
}

/** 動いているイベントループ（なければ RuntimeError） */
function runningLoop(rt, loc) {
  if (!rt.loop) throw new PyError('RuntimeError', 'イベントループが動いていません（asyncio.run() で動かしたコルーチンの中で使います）', loc);
  return rt.loop;
}

// ── Future・Task ─────────────────────────────────────────────────────────────

/**
 * 写しの値の共通の形（その時の状態の写し。メモリのビューなどが repr で見せる）。
 * __type__・text を列挙される欄に持つ：共通コアの写しの共有（SnapshotSharer）は、__type__ のない「クラスの物」を参照のまま残す値と見なし、
 * 前のイベントの写しに差し替える（状態が変わっても古い写しのままになる）。欄で比べさせるため
 */
class Snapshot {
  constructor(typeName, text, flowId = null) {
    this.__type__ = 'PySnapshot';
    this.pyTypeName = typeName;
    this.text = text;
    Object.defineProperty(this, 'flowId', { value: flowId, enumerable: false });
    Object.freeze(this);
  }
  pyRepr() { return this.text; }
  toString() { return this.text; }
}

export class PyFuture {
  constructor(loop) {
    Object.defineProperty(this, 'loop', { value: loop, enumerable: false });
    Object.defineProperty(this, 'callbacks', { value: [], enumerable: false, writable: true });
    this.state = 'pending';     // pending・finished・cancelled
    this.result = null;
    Object.defineProperty(this, 'err', { value: null, enumerable: false, writable: true });   // 投げ直す JS の例外
    this.exc = null;            // 例外のインスタンス
    this.cancelMsg = null;
    this.logTraceback = false;  // 例外を誰も取り出していない（プログラムの終わりに知らせる）
  }
  get pyTypeName() { return 'Future'; }
  done() { return this.state !== 'pending'; }
  cancelled() { return this.state === 'cancelled'; }

  addDoneCallback(fn) {
    if (this.done()) this.loop.callSoon(() => fn(this));
    else this.callbacks.push(fn);
  }
  scheduleCallbacks() {
    const cbs = this.callbacks;
    this.callbacks = [];
    for (const fn of cbs) this.loop.callSoon(() => fn(this));
  }
  setResult(v, loc) {
    if (this.done()) throw raiseOf(InvalidStateError, [`invalid state`], loc);
    this.state = 'finished';
    this.result = v;
    noteHeapWrite();
    this.scheduleCallbacks();
  }
  setException(err, loc) {
    if (this.done()) throw raiseOf(InvalidStateError, [`invalid state`], loc);
    this.state = 'finished';
    this.err = err;
    this.exc = toPyException(err);
    this.logTraceback = true;
    noteHeapWrite();
    this.scheduleCallbacks();
  }
  cancel(msg = null) {
    if (this.done()) return false;
    this.state = 'cancelled';
    this.cancelMsg = msg;
    noteHeapWrite();
    this.scheduleCallbacks();
    return true;
  }
  /** 結果（例外なら投げ直す。取り消されていれば CancelledError） */
  resultOrThrow(loc) {
    if (this.state === 'cancelled') throw cancelledError(this.cancelMsg, loc);
    if (this.state === 'pending') throw raiseOf(InvalidStateError, ['Result is not set.'], loc);
    this.logTraceback = false;
    if (this.err) throw this.err;
    return this.result;
  }
  exception(loc) {
    if (this.state === 'cancelled') throw cancelledError(this.cancelMsg, loc);
    if (this.state === 'pending') throw raiseOf(InvalidStateError, ['Exception is not set.'], loc);
    this.logTraceback = false;
    return this.exc;
  }

  /** 状態の書き方（repr の中身） */
  stateText(seen) {
    if (this.state === 'cancelled') return 'cancelled';
    if (this.state === 'pending') return 'pending';
    return this.exc ? `finished exception=${repr(this.exc, seen)}` : `finished result=${repr(this.result, seen)}`;
  }
  pyRepr(seen) { return `<${this.pyTypeName} ${this.stateText(seen)}>`; }
  toString() { return this.pyRepr(); }
  pySnapshot() { return new Snapshot(this.pyTypeName, this.pyRepr(), this.flowId ?? null); }

  pyGetAttr(name) {
    const self = this;
    switch (name) {
      case 'done': return def(`${this.pyTypeName}.done`, () => self.done());
      case 'cancelled': return def(`${this.pyTypeName}.cancelled`, () => self.cancelled());
      case 'result': return def(`${this.pyTypeName}.result`, (_a, _k, ctx) => self.resultOrThrow(ctx.loc));
      case 'exception': return def(`${this.pyTypeName}.exception`, (_a, _k, ctx) => self.exception(ctx.loc));
      case 'cancel': return def(`${this.pyTypeName}.cancel`, (args, kw) => self.cancel(kw.msg ?? args[0] ?? null));
      case 'set_result': return def(`${this.pyTypeName}.set_result`, (args, _k, ctx) => { self.setResult(args[0] ?? null, ctx.loc); return null; });
      case 'add_done_callback': return def(`${this.pyTypeName}.add_done_callback`, (args) => {
        const fn = args[0];
        self.addDoneCallback(() => invoke(fn, [self]));
        return null;
      });
    }
    return undefined;
  }
}

export class PyTask extends PyFuture {
  constructor(loop, coro, name) {
    super(loop);
    Object.defineProperty(this, 'coro', { value: coro, enumerable: false });
    this.name = name;
    Object.defineProperty(this, 'waiter', { value: null, enumerable: false, writable: true });
    this.mustCancel = false;
    this.cancelRequests = 0;
  }
  get pyTypeName() { return 'Task'; }
  /** 実行の流れの番号（メモリのビューが、タスクの値からタスクの流れへ矢印を引く） */
  get flowId() { return this.coro.impl.flow?.id ?? null; }

  cancel(msg = null) {
    if (this.done()) return false;
    this.cancelRequests++;
    if (this.waiter && this.waiter.cancel(msg)) return true;
    this.mustCancel = true;
    this.cancelMsg = msg;
    return true;
  }
  /** 取り消しの頼みを 1 つ取り下げる（残りの数を返す。wait_for・TaskGroup が使う） */
  uncancel() {
    if (this.cancelRequests > 0) this.cancelRequests--;
    if (this.cancelRequests === 0) this.mustCancel = false;
    return this.cancelRequests;
  }
  cancelSelf() { return PyFuture.prototype.cancel.call(this, this.cancelMsg); }

  pyRepr(seen) {
    const coro = `coro=<${this.coro.name}()>`;
    const st = this.stateText(seen);
    const [head, ...rest] = st.split(' ');
    return `<Task ${head} name=${repr(this.name)} ${coro}${rest.length ? ` ${rest.join(' ')}` : ''}>`;
  }

  pyGetAttr(name) {
    const self = this;
    switch (name) {
      case 'get_name': return def('Task.get_name', () => self.name);
      case 'set_name': return def('Task.set_name', (args) => { self.name = String(args[0]); noteHeapWrite(); return null; });
      case 'get_coro': return def('Task.get_coro', () => self.coro);
      case 'cancelling': return def('Task.cancelling', () => self.cancelRequests);
      case 'uncancel': return def('Task.uncancel', () => self.uncancel());
    }
    return super.pyGetAttr(name);
  }
}

export const isFuture = (v) => v instanceof PyFuture;

/** タスクを作って、待ち行列に最初の 1 歩を入れる（CPython の create_task） */
function createTask(rt, loop, coro, name, loc) {
  if (!(coro instanceof PyCoroutine)) {
    throw new PyError('TypeError', `タスクにできるのはコルーチンだけです（${repr(coro)} が渡されました）`, loc);
  }
  rt.taskCount = (rt.taskCount ?? 0) + 1;
  const task = new PyTask(loop, coro, name === null || name === undefined ? `Task-${rt.taskCount}` : String(name));
  coro.impl.awaited = true;
  coro.impl.waitWord = 'await';
  coro.impl.callerWait = 'asyncio.run';
  loop.tasks.push(task);
  (rt.allTasks ??= []).push(task);
  hooks.addTaskFlow(rt, coro, loc);
  loop.callSoon(() => taskStep(task, null));
  return task;
}

/** タスクを次の await まで進める（CPython の Task.__step） */
function taskStep(task, exc) {
  if (task.done()) return;
  const loop = task.loop;
  if (task.mustCancel) {
    if (!exc || !isCancelled(exc)) exc = cancelledError(task.cancelMsg, null);
    task.mustCancel = false;
  }
  task.waiter = null;
  loop.current = task;
  let r, err = null;
  try {
    r = exc ? hooks.resume(task.coro, 'throw', exc, null) : hooks.resume(task.coro, 'send', null, null);
  } catch (e) {
    err = e;
  } finally {
    loop.current = null;
  }
  if (err) {
    if (isFatal(err)) throw err;
    if (isCancelled(err)) task.cancelSelf();
    else task.setException(err);
    return;
  }
  if (r.done) {
    if (task.mustCancel) { task.mustCancel = false; task.cancelSelf(); } else task.setResult(r.value);
    return;
  }
  const fut = r.value;
  if (fut === null || fut === undefined) {   // asyncio.sleep(0)：1 回だけ待ち行列の後ろに回る
    loop.callSoon(() => taskStep(task, null));
    return;
  }
  if (fut === task) {
    loop.callSoon(() => taskStep(task, raiseOf(EXCEPTIONS.RuntimeError, [`Task cannot await on itself: ${task.pyRepr()}`], null)));
    return;
  }
  task.waiter = fut;
  fut.addDoneCallback(() => wakeup(task, fut));
  if (task.mustCancel && fut.cancel(task.cancelMsg)) task.mustCancel = false;
}

/** 待っていた Future が決まった：結果を取り出して（例外なら投げ入れて）続ける（CPython の Task.__wakeup） */
function wakeup(task, fut) {
  let e = null;
  try {
    fut.resultOrThrow(null);
  } catch (x) {
    e = x;
  }
  taskStep(task, e);
}

/** await できる物を Future にする（コルーチンはタスクに） */
function ensureFuture(rt, loop, v, loc) {
  if (v instanceof PyFuture) return v;
  if (v instanceof PyCoroutine) return createTask(rt, loop, v, null, loc);
  throw new PyError('TypeError', `await できる物（コルーチン・タスク・Future）が必要です（${repr(v)} が渡されました）`, loc);
}

// ── asyncio の関数 ───────────────────────────────────────────────────────────

const numArg = (v, fname, loc) => {
  if (!isNum(v)) throw new PyError('TypeError', `asyncio.${fname}() の時間には数を渡します（${repr(v)} が渡されました）`, loc);
  return isBool(v) ? Number(v) : num(v);
};

/** asyncio.run(coro)：イベントループを作り、coro をタスクにして終わるまで回す。残ったタスクは取り消す */
function run(args, kwargs, ctx) {
  const rt = ctx.rt, loc = ctx.loc;
  if (rt.loop) throw new PyError('RuntimeError', 'asyncio.run() は、動いているイベントループの中からは呼べません', loc);
  const coro = args[0];
  if (!(coro instanceof PyCoroutine)) throw new PyError('ValueError', `asyncio.run() にはコルーチンを渡します（${repr(coro)} が渡されました）`, loc);
  const loop = new Loop(rt);
  rt.loop = loop;
  let task;
  try {
    task = createTask(rt, loop, coro, null, loc);
    loop.runUntilComplete(task, loc);
    cancelAll(rt, loop, loc);
  } catch (e) {
    rt.loop = null;
    throw e;
  }
  rt.loop = null;
  return task.resultOrThrow(loc);
}

/** 終わっていないタスクを取り消し、取り消しが済むまで回す（CPython の asyncio.runners._cancel_all_tasks） */
function cancelAll(rt, loop, loc) {
  const rest = loop.tasks.filter(t => !t.done());
  if (rest.length === 0) return;
  for (const t of rest) t.cancel();
  loop.runUntilComplete(gather(rt, loop, rest, true, loc), loc);
}

/** gather(*aws)：全部が決まったら、渡した順の結果のリストで決まる Future（CPython の _GatheringFuture） */
class GatheringFuture extends PyFuture {
  constructor(loop, children) {
    super(loop);
    Object.defineProperty(this, 'children', { value: children, enumerable: false });
    Object.defineProperty(this, 'cancelRequested', { value: false, enumerable: false, writable: true });
  }
  get pyTypeName() { return '_GatheringFuture'; }
  cancel(msg = null) {
    if (this.done()) return false;
    let ret = false;
    for (const c of this.children) if (c.cancel(msg)) ret = true;
    if (ret) this.cancelRequested = true;
    return ret;
  }
}

function gather(rt, loop, aws, returnExceptions, loc) {
  const children = [], all = [];
  for (const a of aws) {
    const f = ensureFuture(rt, loop, a, loc);
    all.push(f);
    if (!children.includes(f)) children.push(f);
  }
  const outer = new GatheringFuture(loop, children);
  if (children.length === 0) {
    outer.setResult([]);
    return outer;
  }
  let finished = 0;
  const onDone = (fut) => {
    finished++;
    if (outer.done()) {
      if (!fut.cancelled()) fut.exception(null);   // 取り出したことにする
      return;
    }
    if (!returnExceptions) {
      if (fut.cancelled()) { outer.setException(cancelledError(fut.cancelMsg, null)); return; }
      const e = fut.exception(null);
      if (e) { outer.setException(fut.err); return; }
    }
    if (finished === children.length) {
      const results = all.map(f => {
        if (f.cancelled()) return makeException(CancelledError, f.cancelMsg === null ? [] : [f.cancelMsg]);
        return f.exception(null) ?? f.result;
      });
      if (outer.cancelRequested) outer.setException(cancelledError(null, null));
      else outer.setResult(results);
    }
  };
  for (const c of children) c.addDoneCallback(onDone);
  return outer;
}

/** asyncio.wait_for(aw, timeout)：CPython 3.12 と同じく、時間が来たら今のタスクを取り消し、CancelledError を TimeoutError にする */
function* waitForBody(rt, aw, timeout, loc) {
  const loop = runningLoop(rt, loc);
  if (timeout === null || timeout === undefined) return yield hooks.awaitValue(aw, loc);
  const t = numArg(timeout, 'wait_for', loc);
  if (t <= 0) {
    const fut = ensureFuture(rt, loop, aw, loc);
    if (fut.done()) return fut.resultOrThrow(loc);
    fut.cancel();
    try {
      yield hooks.awaitValue(fut, loc);
    } catch (e) {
      if (isCancelled(e)) throw raiseOf(EXCEPTIONS.TimeoutError, [], loc);
      throw e;
    }
    return fut.resultOrThrow(loc);
  }
  const task = loop.current;
  let expired = false;
  const h = loop.callLater(t, () => {
    if (!task.done()) { task.cancel(); expired = true; }
  });
  try {
    return yield hooks.awaitValue(aw, loc);
  } catch (e) {
    if (expired && isCancelled(e) && task.uncancel() <= 0) throw raiseOf(EXCEPTIONS.TimeoutError, [], loc);
    throw e;
  } finally {
    h.cancelled = true;
  }
}

/** asyncio.as_completed(aws)：決まった順に結果を返すコルーチンを 1 つずつ渡す取り出し役 */
function asCompleted(rt, aws, loc) {
  const loop = runningLoop(rt, loc);
  const futs = [];
  for (const a of aws) {
    const f = ensureFuture(rt, loop, a, loc);
    if (!futs.includes(f)) futs.push(f);
  }
  const done = [];        // 決まった Future（決まった順）
  const waiters = [];     // 次に決まるのを待っている Future
  for (const f of futs) {
    f.addDoneCallback(() => {
      done.push(f);
      const w = waiters.shift();
      if (w && !w.done()) w.setResult(null);
    });
  }
  let i = 0;
  const src = {
    next() {
      if (i >= futs.length) return { done: true, value: undefined };
      i++;
      return {
        done: false,
        value: hooks.makeNative(rt, 'as_completed.<locals>._wait_for_one', '_wait_for_one()', (function* () {
          if (done.length === 0) {
            const w = new PyFuture(loop);
            waiters.push(w);
            yield hooks.awaitValue(w, loc);
          }
          return done.shift().resultOrThrow(loc);
        })()),
      };
    },
  };
  return new PyIterator('generator', null, src);
}

/** asyncio.sleep(delay, result=None) */
function sleep(args, kwargs, ctx) {
  const rt = ctx.rt, loc = ctx.loc;
  const delay = numArg(args[0] ?? kwargs.delay ?? 0, 'sleep', loc);
  const result = args[1] ?? kwargs.result ?? null;
  return hooks.makeNative(rt, 'sleep', `sleep(${repr(args[0] ?? 0)})`, (function* () {
    if (delay <= 0) {
      yield hooks.pause(null);   // 1 回だけ待ち行列の後ろに回る
      return result;
    }
    const loop = runningLoop(rt, loc);
    const fut = new PyFuture(loop);
    const h = loop.callLater(delay, () => { if (!fut.done()) fut.setResult(result); });
    try {
      return yield hooks.awaitValue(fut, loc);
    } finally {
      h.cancelled = true;
    }
  })());
}

// ── Queue・Lock・Event（ADR-020 の範囲 B） ──────────────────────────────────────

/** 待っている Future の列から、まだ決まっていない最初の 1 つを起こす */
function wakeupNext(waiters) {
  while (waiters.length) {
    const w = waiters.shift();
    if (!w.done()) { w.setResult(null); break; }
  }
}

/** 決まっていない Future を作って待つ（取り消されたら列から外す） */
function* waitOn(rt, waiters, loc, onCancel) {
  const fut = new PyFuture(runningLoop(rt, loc));
  waiters.push(fut);
  try {
    yield hooks.awaitValue(fut, loc);
  } catch (e) {
    fut.cancel();
    const i = waiters.indexOf(fut);
    if (i >= 0) waiters.splice(i, 1);
    if (onCancel) onCancel(fut);
    throw e;
  }
}

class PyQueue {
  constructor(rt, maxsize) {
    Object.defineProperty(this, 'rt', { value: rt, enumerable: false });
    this.maxsize = maxsize;
    this.queue = [];
    Object.defineProperty(this, 'getters', { value: [], enumerable: false });
    Object.defineProperty(this, 'putters', { value: [], enumerable: false });
    this.unfinished = 0;
    Object.defineProperty(this, 'finished', { value: new PyEvent(rt), enumerable: false });
    this.finished.flag = true;
  }
  get pyTypeName() { return 'Queue'; }
  full() { return this.maxsize > 0 && this.queue.length >= this.maxsize; }
  putNowait(item, loc) {
    if (this.full()) throw raiseOf(QueueFull, [], loc);
    this.queue.push(item);
    this.unfinished++;
    this.finished.flag = false;
    noteHeapWrite();
    wakeupNext(this.getters);
    return null;
  }
  getNowait(loc) {
    if (this.queue.length === 0) throw raiseOf(QueueEmpty, [], loc);
    const item = this.queue.shift();
    noteHeapWrite();
    wakeupNext(this.putters);
    return item;
  }
  pyRepr(seen) {
    let s = `maxsize=${this.maxsize}`;
    if (this.queue.length) s += ` _queue=${repr(this.queue, seen)}`;
    if (this.getters.length) s += ` _getters[${this.getters.length}]`;
    if (this.putters.length) s += ` _putters[${this.putters.length}]`;
    if (this.unfinished) s += ` tasks=${this.unfinished}`;
    return `<Queue ${s}>`;
  }
  pySnapshot() { return new Snapshot('Queue', this.pyRepr()); }
  pyGetAttr(name) {
    const q = this, rt = this.rt;
    switch (name) {
      case 'maxsize': return q.maxsize;
      case 'qsize': return def('Queue.qsize', () => q.queue.length);
      case 'empty': return def('Queue.empty', () => q.queue.length === 0);
      case 'full': return def('Queue.full', () => q.full());
      case 'put_nowait': return def('Queue.put_nowait', (args, _k, ctx) => q.putNowait(args[0] ?? null, ctx.loc));
      case 'get_nowait': return def('Queue.get_nowait', (_a, _k, ctx) => q.getNowait(ctx.loc));
      case 'put': return def('Queue.put', (args, _k, ctx) => hooks.makeNative(rt, 'Queue.put', `put(${repr(args[0] ?? null)})`, (function* () {
        while (q.full()) {
          yield* waitOn(rt, q.putters, ctx.loc, (f) => { if (!q.full() && !f.cancelled()) wakeupNext(q.putters); });
        }
        return q.putNowait(args[0] ?? null, ctx.loc);
      })()));
      case 'get': return def('Queue.get', (_a, _k, ctx) => hooks.makeNative(rt, 'Queue.get', 'get()', (function* () {
        while (q.queue.length === 0) {
          yield* waitOn(rt, q.getters, ctx.loc, (f) => { if (q.queue.length && !f.cancelled()) wakeupNext(q.getters); });
        }
        return q.getNowait(ctx.loc);
      })()));
      case 'task_done': return def('Queue.task_done', (_a, _k, ctx) => {
        if (q.unfinished <= 0) throw new PyError('ValueError', 'task_done() を、取り出した数より多く呼びました（task_done() called too many times）', ctx.loc);
        q.unfinished--;
        noteHeapWrite();
        if (q.unfinished === 0) q.finished.set();
        return null;
      });
      case 'join': return def('Queue.join', (_a, _k, ctx) => hooks.makeNative(rt, 'Queue.join', 'join()', (function* () {
        if (q.unfinished > 0) yield hooks.awaitValue(q.finished.waitCoro(ctx.loc), ctx.loc);
        return null;
      })()));
    }
    return undefined;
  }
}

class PyEvent {
  constructor(rt) {
    Object.defineProperty(this, 'rt', { value: rt, enumerable: false });
    this.flag = false;
    Object.defineProperty(this, 'waiters', { value: [], enumerable: false });
  }
  get pyTypeName() { return 'Event'; }
  set() {
    if (this.flag) return null;
    this.flag = true;
    noteHeapWrite();
    for (const w of this.waiters) if (!w.done()) w.setResult(true);
    return null;
  }
  waitCoro(loc) {
    const ev = this, rt = this.rt;
    return hooks.makeNative(rt, 'Event.wait', 'wait()', (function* () {
      if (ev.flag) return true;
      const fut = new PyFuture(runningLoop(rt, loc));
      ev.waiters.push(fut);
      try {
        yield hooks.awaitValue(fut, loc);
        return true;
      } finally {
        ev.waiters.splice(ev.waiters.indexOf(fut), 1);
      }
    })());
  }
  pyRepr() { return `<asyncio.locks.Event object [${this.flag ? 'set' : 'unset'}${this.waiters.length ? `, waiters:${this.waiters.length}` : ''}]>`; }
  pySnapshot() { return new Snapshot('Event', this.pyRepr()); }
  pyGetAttr(name) {
    const ev = this;
    switch (name) {
      case 'set': return def('Event.set', () => ev.set());
      case 'clear': return def('Event.clear', () => { ev.flag = false; noteHeapWrite(); return null; });
      case 'is_set': return def('Event.is_set', () => ev.flag);
      case 'wait': return def('Event.wait', (_a, _k, ctx) => ev.waitCoro(ctx.loc));
    }
    return undefined;
  }
}

class PyLock {
  constructor(rt) {
    Object.defineProperty(this, 'rt', { value: rt, enumerable: false });
    this.locked = false;
    Object.defineProperty(this, 'waiters', { value: [], enumerable: false });
  }
  get pyTypeName() { return 'Lock'; }
  wakeUpFirst() {
    const w = this.waiters[0];
    if (w && !w.done()) w.setResult(true);
  }
  acquireCoro(loc) {
    const lk = this, rt = this.rt;
    return hooks.makeNative(rt, 'Lock.acquire', 'acquire()', (function* () {
      if (!lk.locked && lk.waiters.every(w => w.cancelled())) {
        lk.locked = true;
        noteHeapWrite();
        return true;
      }
      const fut = new PyFuture(runningLoop(rt, loc));
      lk.waiters.push(fut);
      try {
        try {
          yield hooks.awaitValue(fut, loc);
        } finally {
          lk.waiters.splice(lk.waiters.indexOf(fut), 1);
        }
      } catch (e) {
        if (isCancelled(e) && !lk.locked) lk.wakeUpFirst();
        throw e;
      }
      lk.locked = true;
      noteHeapWrite();
      return true;
    })());
  }
  release(loc) {
    if (!this.locked) throw new PyError('RuntimeError', 'ロックを取っていないのに release() を呼びました（Lock is not acquired.）', loc);
    this.locked = false;
    noteHeapWrite();
    this.wakeUpFirst();
    return null;
  }
  pyRepr() { return `<asyncio.locks.Lock object [${this.locked ? 'locked' : 'unlocked'}${this.waiters.length ? `, waiters:${this.waiters.length}` : ''}]>`; }
  pySnapshot() { return new Snapshot('Lock', this.pyRepr()); }
  pyGetAttr(name) {
    const lk = this, rt = this.rt;
    switch (name) {
      case 'locked': return def('Lock.locked', () => lk.locked);
      case 'acquire': return def('Lock.acquire', (_a, _k, ctx) => lk.acquireCoro(ctx.loc));
      case 'release': return def('Lock.release', (_a, _k, ctx) => lk.release(ctx.loc));
      case '__aenter__': return def('Lock.__aenter__', (_a, _k, ctx) => hooks.makeNative(rt, '_ContextManagerMixin.__aenter__', '__aenter__()', (function* () {
        yield hooks.awaitValue(lk.acquireCoro(ctx.loc), ctx.loc);
        return null;
      })()));
      case '__aexit__': return def('Lock.__aexit__', (_a, _k, ctx) => hooks.makeNative(rt, '_ContextManagerMixin.__aexit__', '__aexit__()', (function* () {
        lk.release(ctx.loc);
        return null;
      })()));
    }
    return undefined;
  }
}

// ── TaskGroup（CPython 3.12 の asyncio.taskgroups と同じ手順） ─────────────────

/** CPython 3.12 の taskgroups._is_base_error：SystemExit・KeyboardInterrupt だけは、ExceptionGroup にまとめずにそのまま投げ直す */
const isBaseError = (e) => e.cls.mro.includes(EXCEPTIONS.SystemExit) || e.cls.mro.includes(EXCEPTIONS.KeyboardInterrupt);

class PyTaskGroup {
  constructor(rt) {
    Object.defineProperty(this, 'rt', { value: rt, enumerable: false });
    Object.defineProperty(this, 's', {
      value: { entered: false, exiting: false, aborting: false, parent: null, parentCancelRequested: false, tasks: [], errors: [], baseError: null, onCompleted: null },
      enumerable: false,
    });
  }
  get pyTypeName() { return 'TaskGroup'; }
  pyRepr() {
    const s = this.s;
    const info = [];
    if (s.tasks.length) info.push(`tasks=${s.tasks.length}`);
    if (s.errors.length) info.push(`errors=${s.errors.length}`);
    if (s.aborting) info.push('cancelling');
    else if (s.entered) info.push('entered');
    return `<TaskGroup${info.length ? ` ${info.join(' ')}` : ''}>`;
  }
  pySnapshot() { return new Snapshot('TaskGroup', this.pyRepr()); }

  abort() {
    this.s.aborting = true;
    for (const t of this.s.tasks) if (!t.done()) t.cancel();
  }

  onTaskDone(task) {
    const s = this.s;
    s.tasks.splice(s.tasks.indexOf(task), 1);
    if (s.onCompleted && s.tasks.length === 0 && !s.onCompleted.done()) s.onCompleted.setResult(true);
    if (task.cancelled()) return;
    const exc = task.exception(null);
    if (!exc) return;
    s.errors.push(exc);
    if (isBaseError(exc) && !s.baseError) s.baseError = task.err;
    if (s.parent.done()) return;
    if (!s.aborting && !s.parentCancelRequested) {
      this.abort();
      s.parentCancelRequested = true;
      s.parent.cancel();
    }
  }

  pyGetAttr(name) {
    const tg = this, s = this.s, rt = this.rt;
    switch (name) {
      case 'create_task': return def('TaskGroup.create_task', (args, kwargs, ctx) => {
        if (!s.entered) throw new PyError('RuntimeError', 'TaskGroup に async with で入る前に create_task() を呼びました', ctx.loc);
        if (s.exiting && s.tasks.length === 0) throw new PyError('RuntimeError', 'TaskGroup はもう終わっています', ctx.loc);
        if (s.aborting) throw new PyError('RuntimeError', 'TaskGroup は取り消しの途中です', ctx.loc);
        const task = createTask(rt, runningLoop(rt, ctx.loc), args[0], kwargs.name ?? null, ctx.loc);
        s.tasks.push(task);
        noteHeapWrite();
        task.addDoneCallback(() => tg.onTaskDone(task));
        return task;
      });
      case '__aenter__': return def('TaskGroup.__aenter__', (_a, _k, ctx) => hooks.makeNative(rt, 'TaskGroup.__aenter__', '__aenter__()', (function* () {
        if (s.entered) throw new PyError('RuntimeError', 'この TaskGroup にはもう入っています', ctx.loc);
        const loop = runningLoop(rt, ctx.loc);
        s.parent = loop.current;
        if (!s.parent) throw new PyError('RuntimeError', 'TaskGroup はタスクの中で使います', ctx.loc);
        s.entered = true;
        noteHeapWrite();
        return tg;
      })()));
      case '__aexit__': return def('TaskGroup.__aexit__', (args, _k, ctx) => hooks.makeNative(rt, 'TaskGroup.__aexit__', '__aexit__()', (function* () {
        const [et, exc] = args;
        s.exiting = true;
        if (exc && isBaseError(exc) && !s.baseError) s.baseError = reraise(exc, ctx.loc);
        let propagate = et && et.mro?.includes(CancelledError) ? reraise(exc, ctx.loc) : null;
        if (s.parentCancelRequested && s.parent.uncancel() === 0) propagate = null;
        if (et && !s.aborting) tg.abort();
        while (s.tasks.length) {
          s.onCompleted = new PyFuture(runningLoop(rt, ctx.loc));
          try {
            yield hooks.awaitValue(s.onCompleted, ctx.loc);
          } catch (e) {
            if (!isCancelled(e)) throw e;
            if (!s.aborting) { propagate = e; tg.abort(); }
          }
          s.onCompleted = null;
        }
        noteHeapWrite();
        if (s.baseError) throw s.baseError;
        if (propagate && s.errors.length === 0) throw propagate;
        if (et && !et.mro?.includes(CancelledError)) s.errors.push(exc);
        if (s.errors.length) {
          const errs = s.errors;
          s.errors = [];
          const allExc = errs.every(e => e.cls.mro.includes(EXCEPTIONS.Exception));
          const cls = allExc ? EXCEPTIONS.ExceptionGroup : EXCEPTIONS.BaseExceptionGroup;
          throw raiseOf(cls, ['unhandled errors in a TaskGroup', errs], ctx.loc);
        }
        return null;
      })()));
    }
    return undefined;
  }
}

// ── モジュール ───────────────────────────────────────────────────────────────

/** 渡された時間（None か数）を確かめる */
const timeoutArg = (v, fname, loc) => (v === null || v === undefined ? null : (numArg(v, fname, loc), v));

/** asyncio のクラスとして見せる型（isinstance・表示のため。呼ぶと作る） */
const asyncType = (name, make) => {
  const f = def(name, make);
  f.isType = true;
  return f;
};

export const makeAsyncioModule = () => ({
  run: def('run', run),
  sleep: def('sleep', sleep),
  create_task: def('create_task', (args, kwargs, ctx) => createTask(ctx.rt, runningLoop(ctx.rt, ctx.loc), args[0], kwargs.name ?? null, ctx.loc)),
  ensure_future: def('ensure_future', (args, _k, ctx) => ensureFuture(ctx.rt, runningLoop(ctx.rt, ctx.loc), args[0], ctx.loc)),
  gather: def('gather', (args, kwargs, ctx) => gather(ctx.rt, runningLoop(ctx.rt, ctx.loc), args, !!kwargs.return_exceptions, ctx.loc)),
  wait_for: def('wait_for', (args, kwargs, ctx) => {
    const aw = args[0], timeout = timeoutArg(args.length > 1 ? args[1] : kwargs.timeout, 'wait_for', ctx.loc);
    return hooks.makeNative(ctx.rt, 'wait_for', 'wait_for()', waitForBody(ctx.rt, aw, timeout, ctx.loc));
  }),
  as_completed: def('as_completed', (args, kwargs, ctx) => {
    if (kwargs.timeout !== undefined && kwargs.timeout !== null) {
      throw new PyError('TypeError', 'asyncio.as_completed() の timeout は、まだ対応していません', ctx.loc);
    }
    return asCompleted(ctx.rt, [...iterate(args[0], ctx.loc)], ctx.loc);
  }),
  current_task: def('current_task', (_a, _k, ctx) => runningLoop(ctx.rt, ctx.loc).current),
  Queue: asyncType('Queue', (args, kwargs, ctx) => {
    const m = args[0] ?? kwargs.maxsize ?? 0;
    if (!isInt(m)) throw new PyError('TypeError', `Queue の maxsize には整数を渡します（${repr(m)} が渡されました）`, ctx.loc);
    return new PyQueue(ctx.rt, Number(m));
  }),
  Lock: asyncType('Lock', (_a, _k, ctx) => new PyLock(ctx.rt)),
  Event: asyncType('Event', (_a, _k, ctx) => new PyEvent(ctx.rt)),
  TaskGroup: asyncType('TaskGroup', (_a, _k, ctx) => new PyTaskGroup(ctx.rt)),
  CancelledError,
  InvalidStateError,
  QueueEmpty,
  QueueFull,
  TimeoutError: EXCEPTIONS.TimeoutError,
});

// ── プログラムの終わりの知らせ（決定 5） ─────────────────────────────────────

/**
 * 結果を取り出さなかったタスクの例外と、await しなかったコルーチンを、CPython の標準エラーと同じ文で出力に書く（level 'warn'）。
 * CPython はタスク・コルーチンが捨てられた時に書くが、ここではプログラムの終わりにまとめて書く
 */
export function emitAsyncWarnings(rt) {
  const rec = rt.recorder;
  if (!rec) return;
  const ja = getRuntimeLang() === 'ja';
  for (const t of rt.allTasks ?? []) {
    if (!t.logTraceback || !t.exc) continue;
    t.logTraceback = false;
    rec.write(`Task exception was never retrieved\nfuture: ${t.pyRepr()}\n`, 'warn');
    if (ja) rec.write(`（タスク ${t.name} の中で起きた例外 ${t.exc.cls.name} を、await も result() もしないまま、プログラムが終わりました）\n`, 'warn');
  }
  for (const c of rt.coroutines ?? []) {
    if (c.impl.state !== 'created' || c.impl.awaited) continue;
    c.impl.awaited = true;
    rec.write(`RuntimeWarning: coroutine '${c.name}' was never awaited\n`, 'warn');
    if (ja) rec.write(`（コルーチン ${c.name}() を作りましたが、await もタスクにもしなかったので、中身は動いていません）\n`, 'warn');
  }
}
