/**
 * lib/threading.js — threading モジュール（ADR-048 の段階 1：Thread・Lock・RLock・current_thread・main_thread・
 * active_count・enumerate）
 *
 * - Thread は組み込みのクラス（PyClass）。利用者は継いで run を書ける（class Worker(threading.Thread)）。スレッドの状態は
 *   スケジューラー（src/engine/threads.js）の情報に持ち、インスタンスとは WeakMap で結ぶ（インスタンスの属性には、利用者が
 *   入れた物だけが見える）。画面の写しには、その時の repr を持たせる（pyCloneHook の threadSnapshotHook）
 * - 待つ操作（join・acquire・with）は「呼べる物」（pyCallG）にし、評価器の駆動役の上で止まる（BLOCK を yield する）
 * - 名前・repr・エラーの文面は CPython 3.12 と同じ（アドレス・ident の数は書かない）
 *
 * 評価器（interpreter.js）の部品は setThreadingHooks で受け取る（このファイルから interpreter.js を import しないため）。
 */
import { noteHeapWrite } from 'js-interpreter/core';
import { PyError, isNum, num, isBool, isStr, typeName, snapshotOf, truthy, iterate, isDict } from '../values.js';
import { PyClass, ObjectClass, makeInstance, makeProperty } from '../objects.js';

/** @type {{ callG: Function, getAttr: Function, isThrow: Function }|null} */
let hooks = null;
export function setThreadingHooks(h) { hooks = h; }

const def = (name, fn) => { fn.pyName = name; return fn; };

/** 評価器の駆動役の上で動く組み込みのメソッド（self を結べる「呼べる物」） */
const genMethod = (name, g) => ({
  pyName: name,
  name,
  get pyBindable() { return true; },
  * pyCallG(args, kwargs, h) { return yield* g(args, kwargs, h); },
  pyRepr() { return `<built-in method ${name}>`; },
  toString() { return this.pyRepr(); },
});

/** インスタンス → スケジューラーのスレッドの情報 */
const INFO = new WeakMap();
/** 実行（rt）ごとの main のスレッドのインスタンス */
const MAIN_OBJ = new WeakMap();

const threads = (rt, loc) => {
  if (!rt?.threads) throw new PyError('RuntimeError', 'スレッドを動かす準備ができていません（評価器の誤り）', loc);
  return rt.threads;
};

/** timeout の秒の引数（None は null）。数でなければ TypeError。負の数の扱いは呼ぶ側が決める。fname は join・acquire */
function seconds(v, fname, loc) {
  if (v === null || v === undefined) return null;
  if (!isNum(v) || isBool(v)) throw new PyError('TypeError', `${fname}() の timeout には数が必要です（${typeName(v)} が渡されました）`, loc);
  return num(v);
}

/** CPython の Thread.__repr__（アドレス・ident なし）：<Thread(Thread-1 (work), started daemon)> */
export function threadRepr(clsName, th) {
  const status = !th.started ? 'initial' : th.state === 'done' ? 'stopped' : 'started';
  return `<${clsName}(${th.pyName}, ${status}${th.daemon ? ' daemon' : ''})>`;
}

const infoOf = (self, loc) => {
  const th = INFO.get(self);
  if (!th) throw new PyError('RuntimeError', 'Thread.__init__() が呼ばれていません（Thread を継いだクラスの __init__ では super().__init__() を呼びます）', loc);
  return th;
};

/** 引数の並び（group, target, name, args, kwargs）とキーワードを合わせる */
function threadArgs(args, kwargs, loc) {
  const names = ['group', 'target', 'name', 'args', 'kwargs'];
  if (args.length > names.length) throw new PyError('TypeError', `Thread() の位置引数は ${names.length} 個までです（${args.length} 個渡されました）`, loc);
  const out = {};
  args.forEach((v, i) => { out[names[i]] = v; });
  for (const [k, v] of Object.entries(kwargs)) {
    if (![...names, 'daemon'].includes(k)) throw new PyError('TypeError', `Thread() に '${k}' というキーワード引数はありません`, loc);
    if (k in out) throw new PyError('TypeError', `Thread() の引数 '${k}' が 2 回渡されました`, loc);
    out[k] = v;
  }
  if (out.group !== undefined && out.group !== null) throw new PyError('AssertionError', 'group 引数はまだ使えないので None にします', loc);
  return out;
}

const fnName = (f) => (f?.__type__ === 'JSFunction' ? (f.isLambda ? '<lambda>' : f.wrappedName ?? f.name) : f?.pyName ?? f?.name ?? null);

function makeThreadClass() {
  const cls = new PyClass('Thread', [ObjectClass], {}, { builtin: true });
  cls.moduleName = 'threading';
  Object.assign(cls.attrs, {
    __init__: def('Thread.__init__', ([self, ...args], kwargs, ctx) => {
      const a = threadArgs(args, kwargs, ctx.loc);
      const T = threads(ctx.rt, ctx.loc);
      const target = a.target ?? null;
      const targs = a.args === undefined || a.args === null ? [] : [...iterate(a.args, ctx.loc)];
      let tkw = {};
      if (a.kwargs !== undefined && a.kwargs !== null) {
        if (!isDict(a.kwargs)) throw new PyError('TypeError', `kwargs には辞書を渡します（${typeName(a.kwargs)} が渡されました）`, ctx.loc);
        a.kwargs.keys.forEach((k, i) => { tkw[k] = a.kwargs.values[i]; });
      }
      const name = a.name === undefined || a.name === null ? null : isStr(a.name) ? a.name : String(a.name);
      // daemon を渡さなければ、作ったスレッドの daemon を受け継ぐ（CPython と同じ）
      const daemon = a.daemon === undefined || a.daemon === null ? !!T.cur?.daemon : truthy(a.daemon);
      const th = T.create({ name, targetName: target === null ? null : fnName(target), daemon, obj: self,
        body: (t) => runBody(self, t, ctx.rt) });
      th.target = target;
      th.targs = targs;
      th.tkw = tkw;
      th.clsName = self.cls.name;
      INFO.set(self, th);
      noteHeapWrite();
      return null;
    }),
    // 既定の run：target(*args, **kwargs) を呼ぶ（Thread を継いだクラスは上書きする）
    run: genMethod('run', function* ([self], _kw, h) {
      const th = infoOf(self, h.loc);
      if (th.target === null) return null;
      const r = yield h.call(th.target, th.targs, th.tkw);
      if (h.isThrow(r)) return r;
      return null;
    }),
    start: def('Thread.start', ([self], _kw, ctx) => {
      const th = infoOf(self, ctx.loc);
      threads(ctx.rt, ctx.loc).start(th, ctx.loc);
      noteHeapWrite();
      return null;
    }),
    join: genMethod('join', function* ([self, timeout = null], kwargs, h) {
      const th = infoOf(self, h.loc);
      const t = seconds(kwargs.timeout ?? timeout, 'join', h.loc);
      yield* threads(h.rt, h.loc).join(th, t, h.loc);
      return null;
    }),
    is_alive: def('Thread.is_alive', ([self], _kw, ctx) => {
      const th = infoOf(self, ctx.loc);
      return th.started && th.state !== 'done';
    }),
    name: makeProperty(
      def('name', ([self], _kw, ctx) => infoOf(self, ctx?.loc).pyName),
      def('name', ([self, v], _kw, ctx) => {
        const th = infoOf(self, ctx?.loc);
        th.pyName = isStr(v) ? v : String(v);
        if (th.kind !== 'main') th.name = th.pyName;
        ctx?.rt?.recorder?.updateFlow?.();
        noteHeapWrite();
        return null;
      }),
    ),
    daemon: makeProperty(
      def('daemon', ([self], _kw, ctx) => infoOf(self, ctx?.loc).daemon),
      def('daemon', ([self, v], _kw, ctx) => {
        const th = infoOf(self, ctx?.loc);
        if (th.started) throw new PyError('RuntimeError', '動き始めたスレッドの daemon は変えられません', ctx?.loc);
        th.daemon = truthy(v);
        noteHeapWrite();
        return null;
      }),
    ),
    __repr__: def('Thread.__repr__', ([self]) => {
      const th = INFO.get(self);
      if (th) return threadRepr(th.clsName ?? self.cls.name, th);
      return self.__pyrepr ?? `<${self.cls.name}(?, initial)>`;
    }),
  });
  return cls;
}

/** スレッドの本体：run() を呼ぶ（Thread を継いだクラスの run も）。捕まえなかった例外は、スケジューラーが受け取る */
function* runBody(self, th, rt) {
  const run = hooks.getAttr(self, 'run', th.createdAt);
  const r = yield hooks.callG(run, [], {}, rt, th.createdAt);
  if (hooks.isThrow(r)) throw r.value;
  return null;
}

/** Lock・RLock（threading.Lock()・RLock()）。状態はスケジューラーの newLock の物 */
export class PyThreadLock {
  constructor(rt, reentrant) {
    Object.defineProperty(this, 'rt', { value: rt, enumerable: false });
    this.reentrant = reentrant;
    Object.defineProperty(this, 'st', { value: threads(rt, null).newLock(reentrant, reentrant ? 'RLock' : 'Lock'), enumerable: false });
  }
  get pyTypeName() { return this.reentrant ? '_thread.RLock' : '_thread.lock'; }
  pyRepr() {
    const st = this.st;
    if (!this.reentrant) return `<${st.count ? 'locked' : 'unlocked'} _thread.lock object>`;
    return `<${st.count ? 'locked' : 'unlocked'} _thread.RLock object owner=${st.count ? st.holder.pyName : 'None'} count=${st.count}>`;
  }
  toString() { return this.pyRepr(); }
  pySnapshot() { return snapshotOf(this.pyTypeName, this.pyRepr()); }

  /** acquire(blocking=True, timeout=-1) */
  * acquireG(args, kwargs, loc) {
    const blocking = truthy(kwargs.blocking ?? args[0] ?? true);
    let timeout = seconds(kwargs.timeout ?? args[1] ?? -1, 'acquire', loc);
    if (timeout !== null && timeout < 0) {
      if (timeout !== -1) throw new PyError('ValueError', 'acquire() の timeout に使える負の数は -1（待ち続ける）だけです', loc);
      timeout = null;
    }
    if (!blocking && timeout !== null) throw new PyError('ValueError', 'blocking=False のときは timeout を指定できません', loc);
    const ok = yield* threads(this.rt, loc).acquire(this.st, blocking, timeout, loc);
    noteHeapWrite();
    return ok;
  }

  release(loc) {
    threads(this.rt, loc).release(this.st, loc);
    noteHeapWrite();
    return null;
  }

  /** with lock:（評価器の runWith が呼ぶ。取るまで止まる） */
  * pyEnterG(loc) { yield* this.acquireG([], {}, loc); return true; }
  pyExit(loc) { this.release(loc); }

  pyGetAttr(name) {
    const lk = this;
    switch (name) {
      case 'acquire': return genMethod(`${this.reentrant ? 'RLock' : 'lock'}.acquire`, function* (args, kwargs, h) { return yield* lk.acquireG(args, kwargs, h.loc); });
      case 'release': return def(`${this.reentrant ? 'RLock' : 'lock'}.release`, (_a, _k, ctx) => lk.release(ctx.loc));
      case 'locked': return def('lock.locked', () => lk.st.count > 0);
      case '__enter__': return genMethod('__enter__', function* (_a, _k, h) { yield* lk.acquireG([], {}, h.loc); return true; });
      case '__exit__': return def('__exit__', (_a, _k, ctx) => { lk.release(ctx.loc); return null; });
      default: return undefined;
    }
  }
}

/** main のスレッドのインスタンス（_MainThread。current_thread()・main_thread() が返す） */
function mainObject(rt, T, MainCls) {
  let obj = MAIN_OBJ.get(rt);
  if (!obj) {
    obj = makeInstance(MainCls);
    INFO.set(obj, T.main);
    T.main.clsName = '_MainThread';
    MAIN_OBJ.set(rt, obj);
  }
  return obj;
}

export function makeThreadingModule() {
  const Thread = makeThreadClass();
  const MainThread = new PyClass('_MainThread', [Thread], {}, { builtin: true });
  MainThread.moduleName = 'threading';
  const current = (ctx) => {
    const T = threads(ctx.rt, ctx.loc);
    const th = T.cur;
    return th === T.main ? mainObject(ctx.rt, T, MainThread) : th.obj;
  };
  return {
    Thread,
    Lock: def('Lock', (args, _kw, ctx) => {
      if (args.length) throw new PyError('TypeError', 'Lock() は引数を取りません', ctx.loc);
      return new PyThreadLock(ctx.rt, false);
    }),
    RLock: def('RLock', (args, _kw, ctx) => {
      if (args.length) throw new PyError('TypeError', 'RLock() は引数を取りません', ctx.loc);
      return new PyThreadLock(ctx.rt, true);
    }),
    current_thread: def('current_thread', (_a, _k, ctx) => current(ctx)),
    main_thread: def('main_thread', (_a, _k, ctx) => mainObject(ctx.rt, threads(ctx.rt, ctx.loc), MainThread)),
    active_count: def('active_count', (_a, _k, ctx) => threads(ctx.rt, ctx.loc).list.filter(t => t.state !== 'done').length),
    enumerate: def('enumerate', (_a, _k, ctx) => {
      const T = threads(ctx.rt, ctx.loc);
      return T.list.filter(t => t.state !== 'done').map(t => (t === T.main ? mainObject(ctx.rt, T, MainThread) : t.obj));
    }),
  };
}

/**
 * 写しの作り方（values.js の pyCloneHook から呼ぶ）：スレッドのインスタンスは、属性を写したうえで、その時の repr を
 * 列挙される欄 __pyrepr に持たせる（状態だけが変わったときに、前のイベントの写しを使い回さないように。ADR-020 の写しと同じ考え）
 */
export function threadSnapshotHook(v, clone, seen) {
  const th = INFO.get(v);
  if (!th) return undefined;
  const c = {};
  seen.set(v, c);
  for (const k of Object.keys(v)) c[k] = clone(v[k]);
  c.__pyrepr = threadRepr(th.clsName ?? v.cls.name, th);
  return c;
}

