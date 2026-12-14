/**
 * lib/queue.js — queue モジュール（ADR-048 の段階 2：Queue・LifoQueue・PriorityQueue と Empty・Full）
 *
 * - 待ち合わせ（満杯・空・join）はスケジューラー（src/engine/threads.js の queuePut・queueGet・queueTaskDone・queueJoin）が受け持つ。
 *   ここは入れ方と取り出し方だけを決める（FIFO・LIFO・ヒープ。PriorityQueue は CPython と同じく heapq の手順なので、
 *   同じ優先度の物の順も CPython と同じ）
 * - 待つ操作（put・get・join）は「呼べる物」（pyCallG）にし、評価器の駆動役の上で止まる
 * - 名前・repr・エラーの文面は CPython 3.12 と同じ（repr のアドレスは書かない）
 */
import { noteHeapWrite } from 'js-interpreter/core';
import { PyError, isNum, isBool, num, typeName, snapshotOf, truthy } from '../values.js';
import { PyClass, EXCEPTIONS, MODULE_EXCEPTIONS } from '../objects.js';
import { siftdown, siftup } from './heapq.js';

const def = (name, fn) => { fn.pyName = name; return fn; };

/** queue.Empty・queue.Full（CPython では Empty は _queue、Full は queue のクラス） */
export const QueueEmpty = new PyClass('Empty', [EXCEPTIONS.Exception], {}, { builtin: true });
QueueEmpty.moduleName = '_queue';
export const QueueFull = new PyClass('Full', [EXCEPTIONS.Exception], {}, { builtin: true });
QueueFull.moduleName = 'queue';
MODULE_EXCEPTIONS.Empty = QueueEmpty;
MODULE_EXCEPTIONS.Full = QueueFull;

/** 引数のない例外（CPython の raise Empty と同じく、str は空・repr は Empty()） */
const bare = (name, loc) => {
  const e = new PyError(name, '', loc);
  e.pyArgs = [];
  return e;
};

const genMethod = (name, g) => ({
  pyName: name,
  name,
  get pyBindable() { return true; },
  * pyCallG(args, kwargs, h) { return yield* g(args, kwargs, h); },
  pyRepr() { return `<built-in method ${name}>`; },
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

/** timeout（None は null）。負の数は ValueError（CPython の Queue.put・get と同じ） */
function timeoutArg(v, loc) {
  if (v === null || v === undefined) return null;
  if (!isNum(v) || isBool(v)) throw new PyError('TypeError', `timeout には数が必要です（${typeName(v)} が渡されました）`, loc);
  const t = num(v);
  if (t < 0) throw new PyError('ValueError', "'timeout' には 0 以上の数を渡します", loc);
  return t;
}

const KINDS = {
  Queue: { put: (items, x) => items.push(x), take: (items) => items.shift() },
  LifoQueue: { put: (items, x) => items.push(x), take: (items) => items.pop() },
  PriorityQueue: {
    put: (items, x, loc) => { items.push(x); siftdown(items, 0, items.length - 1, loc); },
    take: (items, loc) => {
      const last = items.pop();
      if (!items.length) return last;
      const top = items[0];
      items[0] = last;
      siftup(items, 0, loc);
      return top;
    },
  },
};

/** queue.Queue(maxsize=0)・LifoQueue・PriorityQueue */
export class PyQueue {
  constructor(rt, kind, maxsize) {
    Object.defineProperty(this, 'rt', { value: rt, enumerable: false });
    this.kind = kind;
    Object.defineProperty(this, 'st', { value: rt.threads.newQueue(maxsize), enumerable: false });
  }
  get T() { return this.rt.threads; }
  get pyTypeName() { return this.kind; }
  pyRepr() { return `<queue.${this.kind} object>`; }
  toString() { return this.pyRepr(); }
  pySnapshot() { return snapshotOf(this.kind, `${this.pyRepr()} [${this.st.items.length} 個]`); }

  * putG(item, block, timeout, loc) {
    const k = KINDS[this.kind];
    const ok = yield* this.T.queuePut(this.st, (items) => k.put(items, item, loc), block, timeout, loc);
    if (!ok) throw bare('Full', loc);
    noteHeapWrite();
    return null;
  }

  * getG(block, timeout, loc) {
    const k = KINDS[this.kind];
    const r = yield* this.T.queueGet(this.st, (items) => k.take(items, loc), block, timeout, loc);
    if (!r.ok) throw bare('Empty', loc);
    noteHeapWrite();
    return r.value;
  }

  pyGetAttr(name) {
    const q = this;
    const st = this.st;
    switch (name) {
      case 'put': return genMethod(`${this.kind}.put`, function* (args, kwargs, h) {
        const a = bindArgs(`${q.kind}.put`, ['item', 'block', 'timeout'], { block: true, timeout: null }, args, kwargs, h.loc);
        if (!('item' in a)) throw new PyError('TypeError', `${q.kind}.put() には item が必要です`, h.loc);
        const block = truthy(a.block);
        return yield* q.putG(a.item, block, block ? timeoutArg(a.timeout, h.loc) : null, h.loc);
      });
      case 'put_nowait': return genMethod(`${this.kind}.put_nowait`, function* (args, kwargs, h) {
        const a = bindArgs(`${q.kind}.put_nowait`, ['item'], {}, args, kwargs, h.loc);
        if (!('item' in a)) throw new PyError('TypeError', `${q.kind}.put_nowait() には item が必要です`, h.loc);
        return yield* q.putG(a.item, false, null, h.loc);
      });
      case 'get': return genMethod(`${this.kind}.get`, function* (args, kwargs, h) {
        const a = bindArgs(`${q.kind}.get`, ['block', 'timeout'], { block: true, timeout: null }, args, kwargs, h.loc);
        const block = truthy(a.block);
        return yield* q.getG(block, block ? timeoutArg(a.timeout, h.loc) : null, h.loc);
      });
      case 'get_nowait': return genMethod(`${this.kind}.get_nowait`, function* (_a, _k, h) { return yield* q.getG(false, null, h.loc); });
      case 'task_done': return def(`${this.kind}.task_done`, (_a, _k, ctx) => { q.T.queueTaskDone(st, ctx.loc); noteHeapWrite(); return null; });
      case 'join': return genMethod(`${this.kind}.join`, function* (_a, _k, h) { yield* q.T.queueJoin(st, h.loc); return null; });
      case 'qsize': return def(`${this.kind}.qsize`, () => st.items.length);
      case 'empty': return def(`${this.kind}.empty`, () => st.items.length === 0);
      case 'full': return def(`${this.kind}.full`, () => st.maxsize > 0 && st.items.length >= st.maxsize);
      case 'maxsize': return st.maxsize;
      default: return undefined;
    }
  }
}

function makeQueue(kind) {
  return def(kind, (args, kwargs, ctx) => {
    if (!ctx.rt?.threads) throw new PyError('RuntimeError', 'キューを使う準備ができていません（評価器の誤り）', ctx.loc);
    const a = bindArgs(`${kind}.__init__`, ['maxsize'], { maxsize: 0 }, args, kwargs, ctx.loc);
    if (!isNum(a.maxsize) || isBool(a.maxsize)) throw new PyError('TypeError', `${kind}() の maxsize には整数が必要です（${typeName(a.maxsize)} が渡されました）`, ctx.loc);
    return new PyQueue(ctx.rt, kind, Number(a.maxsize));
  });
}

export function makeQueueModule() {
  return {
    Queue: makeQueue('Queue'),
    LifoQueue: makeQueue('LifoQueue'),
    PriorityQueue: makeQueue('PriorityQueue'),
    Empty: QueueEmpty,
    Full: QueueFull,
  };
}
