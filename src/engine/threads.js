/**
 * threads.js — スレッドのスケジューラー（ADR-048 の段階 1。JavaVisualizer の src/engine/threads.js を写して Python に合わせたもの）
 *
 * 評価器はジェネレーター（ADR-015）なので、スレッドごとに駆動役（共通コアの Trampoline）を持ち、止まる所で合図（BLOCK）を
 * yield して切り替える。切り替える順（★4 案 a。Go・Rust・Java・C++ と同じ）：
 * - 動いているスレッドは、止まる所（まだ終わっていない join・取れない Lock・time.sleep（0 も）・スレッドの終わり）まで動き続ける。
 *   start() では切り替えない
 * - 止まったら、動ける列（先入れ先出し）の先頭へ移る。列には、start() したスレッドと、待ちが解けたスレッドが、その順に並ぶ
 * - time.sleep は仮の時計（本当には待たない）。動けるスレッドがなくなったら、時計をいちばん早い目覚ましまで進める。
 *   time.sleep(0) は、動ける列の後ろに回る（CPython も GIL を手放して譲る）
 * - main が終わっても（捕まえない例外で終わっても）、daemon でないスレッドが終わるまで動かす（★5 案 a。本物と同じ）。
 *   そのとき残っている daemon のスレッドは打ち切る（hooks.daemonCut が注意を書く）
 * - 誰も動けず目覚ましもないのに、daemon でないスレッドが待っていればデッドロック（★6 案 a。本物は止まったまま返らない）
 *
 * 記録（FlowRecorder）には、最初に start() したときに流れを足し（addFlow）、切り替えるたびに switchFlow で知らせる。
 * スレッドを使わないプログラムは、流れを足さないので、トレースは今までと同じ。
 * 流れの番号はジェネレーター・asyncio のタスクと同じ数え方（rt.flowCount）で、main の流れは rt.mainFlow（hooks.ensureMainFlow）。
 *
 * 組み込みの関数が呼ぶ関数（map・sorted の key など）・ジェネレーター・コルーチンの中は、入れ子の駆動役で動くので、その中では
 * 止まれない（★8 案 a）。止まる必要が出たら、まだ対応していない形のエラーにする（相手がもう終わっている join・空いている Lock なら、
 * 止まらないので動く）。
 */
import { Trampoline, PAUSE, noteHeapWrite } from 'js-interpreter/core';
import { PyError } from './values.js';
import { RaceDetector } from './race.js';

/** 止まる合図（評価器が yield する。ジェネレーターでない物） */
export const BLOCK = Object.freeze({ threadBlock: true });
const onSignal = (v) => (v === BLOCK ? PAUSE : undefined);

/** 誰も動けない（デッドロック）。waiting は待っているスレッド */
export class DeadlockError extends Error {
  constructor(waiting) {
    super('deadlock');
    this.waiting = waiting;
  }
}

/** 入れ子の駆動役の中で止まろうとした（★8 案 a） */
export class NestedBlockError extends PyError {
  constructor(loc) {
    super('NotImplementedError', '組み込みの関数（map・sorted など）が呼ぶ関数や、ジェネレーター・コルーチンの中では、まだスレッドを止められません（for 文で書き直します）', loc);
  }
}

/** 秒の表示（0.1・2・0.05。浮動小数の誤差を丸める） */
const secText = (s) => String(Math.round(s * 1e6) / 1e6);

export class Threads {
  /**
   * @param {object} rt 実行時の状態（recorder・clockOffset・mainFlow を使う）
   * @param {{ catchable: (e: any) => boolean, uncaught: (th: object, e: any) => void, ensureMainFlow: () => object,
   *   daemonCut: (ths: object[]) => void }} hooks
   *   catchable：Python の例外か（そうでなければ、上限・評価器の誤りなので、そのまま投げる）。
   *   uncaught：スレッドの中の捕まえられなかった例外を出力に書く。ensureMainFlow：main の流れ（rt.mainFlow）を作って返す。
   *   daemonCut：打ち切った daemon のスレッドを知らせる
   */
  constructor(rt, hooks) {
    this.rt = rt;
    this.hooks = hooks;
    /** @type {object[]} 全部のスレッド（main を含む。start() した順） */
    this.list = [];
    this.queue = [];
    this.cur = null;
    this.main = null;
    /** 仮の時計（秒）。進めた分は rt.clockOffset にも足す（time.time() などが進む） */
    this.now = 0;
    this.timers = [];
    this.seq = 0;
    /** Thread-1・Thread-2…の次の番号（名前を渡さずに作ったスレッドが使う。CPython の threading._counter） */
    this.nextNum = 1;
    /** 最初のスレッドを start() したら true（記録に流れを足した） */
    this.flowsOn = false;
    /** データ競合の候補（★2 案 a。JavaVisualizer の race.js の写し） */
    this.race = new RaceDetector((r) => rt.recorder?.noteRace?.(r));
    /** main の捕まえられなかった例外（daemon でないスレッドが終わってから投げる） */
    this.mainError = null;
    /** main が終わったときに呼ぶ処理（ThreadPoolExecutor が登録する）と、呼んだか */
    this.exitHooks = [];
    this.exited = false;
    /** ThreadPoolExecutor-0・-1…の次の番号（CPython の ThreadPoolExecutor._counter） */
    this.nextPool = 0;
  }

  /** スレッドが 2 つ以上あるか（time.sleep が止まる所になるか） */
  get active() { return this.flowsOn; }

  /**
   * 新しいスレッドの情報（threading.Thread(…) で作る。まだ動かさない）。
   * 名前を渡さなければ、CPython と同じく Thread-番号、target の関数の名前があれば ` (名前)` を添える
   */
  create({ name = null, targetName = null, daemon = false, body, obj = null }) {
    const pyName = name ?? `Thread-${this.nextNum++}${targetName ? ` (${targetName})` : ''}`;
    return { id: 0, name: pyName, pyName, kind: 'thread', state: 'new', wait: null, createdAt: null,
      daemon, obj, body, t: null, joiners: [], cancel: null, started: false };
  }

  /** main のスレッド（gen）から動かす。daemon でないスレッドが全部終わったら戻る */
  run(gen) {
    const main = this.main = { id: 1, name: 'main', pyName: 'MainThread', kind: 'main', state: 'running', wait: null, createdAt: null,
      daemon: false, t: new Trampoline(gen), joiners: [], cancel: null, started: true };
    this.list.push(main);
    this.cur = main;
    for (;;) {
      const th = this.cur;
      let out;
      try {
        out = th.t.run(onSignal);
      } catch (e) {
        if (!this.hooks.catchable(e)) throw e;
        if (th === main) {
          // main の捕まえられなかった例外（exit() の SystemExit も）：本物と同じく、daemon でないスレッドが終わるまで動かしてから、
          // main の例外で終える（ほかに動くスレッドがなければ、すぐ投げる）
          if (!this.flowsOn) throw e;
          this.mainError = e;
        } else this.hooks.uncaught(th, e);
        out = { done: true };
      }
      if (out.done) this.#finish(th);
      // main が終わったら、一度だけ終わりの処理を呼ぶ（CPython の threading._register_atexit：ThreadPoolExecutor のスレッドに
      // 終わりの印を送る。ADR-048 の段階 2）
      if (main.state === 'done' && !this.exited) {
        this.exited = true;
        for (const f of this.exitHooks) f();
      }
      if (main.state === 'done' && this.list.every(x => x.daemon || x.state === 'done')) {
        this.#cutDaemons();
        if (this.mainError) throw this.mainError;
        return;
      }
      let next = this.queue.shift();
      while (!next && this.#advance()) next = this.queue.shift();
      if (!next) {
        // 本物は終わらない。main の例外の行は、本物と同じく標準エラーに書いておく
        if (this.mainError) { this.hooks.uncaught(main, this.mainError); this.mainError = null; }
        throw new DeadlockError(this.list.filter(x => x.state === 'waiting'));
      }
      this.#switchTo(next, th);
    }
  }

  /** 残っている daemon のスレッドを打ち切る（本物は、main とほかのスレッドが終わると、daemon のスレッドを途中で止める） */
  #cutDaemons() {
    const cut = this.list.filter(x => x.daemon && x.state !== 'done');
    if (!cut.length) return;
    for (const th of cut) {
      th.cancel?.();
      th.state = 'done';
      th.wait = null;
      th.cut = true;
    }
    if (this.flowsOn) this.rt.recorder.updateFlow();
    this.hooks.daemonCut(cut);
  }

  #switchTo(next, prev) {
    this.#setState(next, 'running', null);
    next.why = null;
    next.cancel = null;
    if (next === prev) {   // time.sleep(0) などで、止まったスレッドがすぐ動ける列の先頭に戻った
      if (this.flowsOn) this.rt.recorder.updateFlow();
      return;
    }
    this.cur = next;
    this.rt.curFlow = next.flow;
    if (this.flowsOn) this.rt.recorder.switchFlow(next.flow, prev.flow);
  }

  #finish(th) {
    noteHeapWrite();   // スレッドの repr（started → stopped）が変わる（ADR-016）
    th.state = 'done';
    th.wait = null;
    if (th.flow && th.flow !== th) { th.flow.state = 'done'; th.flow.wait = null; }
    this.race.release(th, th);   // join で受け取る時計
    for (const j of th.joiners) this.#wake(j);
    th.joiners = [];
    if (this.flowsOn) this.rt.recorder.updateFlow();
  }

  /** 待っているスレッドを、動ける列の後ろに入れる */
  #wake(th) {
    if (th.state !== 'waiting') return;
    th.cancel?.();
    th.cancel = null;
    this.#setState(th, 'runnable', null);
    th.why = null;
    this.queue.push(th);
    if (this.flowsOn) this.rt.recorder.updateFlow();
  }

  /** 状態と待ちの説明を、スレッドと流れ（main は rt.mainFlow）の両方に書く */
  #setState(th, state, wait) {
    th.state = state;
    th.wait = wait;
    if (th.flow && th.flow !== th) { th.flow.state = state; th.flow.wait = wait; }
  }

  /** 時計をいちばん早い目覚ましまで進めて、その時刻のスレッドを、眠った順に起こす。目覚ましがなければ false */
  #advance() {
    if (!this.timers.length) return false;
    this.timers.sort((a, b) => a.when - b.when || a.seq - b.seq);
    const when = this.timers[0].when;
    if (when > this.now) {
      this.rt.clockOffset = (this.rt.clockOffset ?? 0) + (when - this.now);
      this.now = when;
    }
    while (this.timers.length && this.timers[0].when <= this.now) {
      const tm = this.timers.shift();
      tm.fired = true;
      this.#wake(tm.th);
    }
    return true;
  }

  /** thread.start()：動ける列の後ろに入れる（切り替えない）。最初の start() で記録に流れを足す */
  start(th, loc) {
    if (th.started) throw new PyError('RuntimeError', 'スレッドは 1 回だけ start() できます', loc);
    th.started = true;
    const rec = this.rt.recorder;
    if (!this.flowsOn) {
      this.flowsOn = true;
      // main の流れ（ジェネレーター・タスクがもう作っていれば、それ）を main のスレッドの流れにする
      this.main.flow = rec ? this.hooks.ensureMainFlow() : null;
      if (this.main.flow) { this.main.flow.pyName = 'MainThread'; }
    }
    th.id = rec ? ++this.rt.flowCount : this.list.length + 1;
    th.flow = th;
    th.createdAt = loc;
    th.state = 'runnable';
    th.t = new Trampoline(th.body(th));
    this.list.push(th);
    this.race.fork(this.cur, th);
    if (rec) rec.addFlow(th);
    this.queue.push(th);
  }

  /** 今のスレッドを止める（wait は待ちの説明、cancel は待ちをやめるときの片付け）。入れ子の駆動役の中なら、まだ対応していない形のエラー */
  *#block(wait, why, loc, cancel) {
    const me = this.cur;
    this.#setState(me, 'waiting', wait);
    me.why = why;
    me.cancel = cancel;
    if (this.flowsOn) this.rt.recorder.updateFlow();
    try {
      yield BLOCK;
    } catch (e) {
      // 入れ子の駆動役（組み込みの関数が呼ぶ関数・ジェネレーター・コルーチン）は止まれない（★8 案 a）
      if (e instanceof Error && e.message.startsWith('評価器の誤り：ジェネレーターでない物を yield した')) {
        cancel?.();
        this.#setState(me, 'running', null);
        me.why = null;
        me.cancel = null;
        if (this.flowsOn) this.rt.recorder.updateFlow();
        throw new NestedBlockError(loc);
      }
      throw e;
    }
  }

  #addTimer(th, secs) {
    const timer = { when: this.now + secs, seq: this.seq++, th, fired: false };
    this.timers.push(timer);
    return timer;
  }

  #dropTimer(timer) {
    if (timer) this.timers = this.timers.filter(x => x !== timer);
  }

  /** thread.join()・join(timeout)：相手が終わるまで（timeout を渡したら、長くてもその秒数まで）待つ */
  *join(th, timeout, loc) {
    if (!th.started) throw new PyError('RuntimeError', 'start() する前のスレッドは join() できません', loc);
    if (th === this.cur) throw new PyError('RuntimeError', '自分自身のスレッドは join() できません（待ち続けて終わらなくなります）', loc);
    if (th.state !== 'done' && !(timeout !== null && timeout <= 0)) {
      const me = this.cur;
      th.joiners.push(me);
      const timer = timeout !== null ? this.#addTimer(me, timeout) : null;
      yield* this.#block(`join ${th.pyName}`, { ja: `${th.pyName} の終わり`, en: `the end of ${th.pyName}` }, loc, () => {
        th.joiners = th.joiners.filter(x => x !== me);
        this.#dropTimer(timer);
      });
    }
    if (th.state === 'done') this.race.acquire(this.cur, th);
  }

  /** time.sleep(秒)：仮の時計で眠る（ほかのスレッドが動ける）。0 なら動ける列の後ろに回る */
  *sleep(secs, loc) {
    const me = this.cur;
    if (secs <= 0) {
      this.queue.push(me);
      yield* this.#block(`sleep 0 s`, null, loc, () => { this.queue = this.queue.filter(x => x !== me); });
      return;
    }
    const timer = this.#addTimer(me, secs);
    yield* this.#block(`sleep ${secText(secs)} s`, null, loc, () => this.#dropTimer(timer));
  }

  /**
   * Lock・RLock の状態（threading.Lock()・RLock() が作る）。Lock は持ち主を持たない（ほかのスレッドが release() してよい）ので、
   * holder は待ちの説明とデッドロックの説明のためだけに覚える。RLock は持ち主と回数を持つ
   */
  newLock(reentrant, name) {
    return { reentrant, name, holder: null, count: 0, waiters: [], heldByDone: false };
  }

  /** acquire()・acquire(blocking, timeout)・with：取れたら true。blocking が偽か、timeout が過ぎたら false */
  *acquire(l, blocking, timeout, loc) {
    const me = this.cur;
    if (l.count === 0) {
      l.holder = me;
      l.count = 1;
    } else if (l.reentrant && l.holder === me) {
      l.count += 1;
    } else {
      if (!blocking || (timeout !== null && timeout <= 0)) return false;
      l.waiters.push(me);
      const timer = timeout !== null ? this.#addTimer(me, timeout) : null;
      // 手放したスレッドが、待っている列の先頭に渡す（release）ので、起きたときに持っていれば取れた。
      // blockedOn：デッドロックの説明（自分が持っている Lock・持ち主が終わった Lock）に使う
      me.blockedOn = l;
      yield* this.#block(`${l.name} held by ${l.holder.pyName}`, { ja: l.name, en: l.name }, loc, () => {
        l.waiters = l.waiters.filter(x => x !== me);
        this.#dropTimer(timer);
      });
      me.blockedOn = null;
      if (l.holder !== me) return false;
    }
    this.race.acquire(me, l);
    return true;
  }

  /** release()：Lock は誰でも手放せる。RLock は持ち主だけ。回数が 0 になったら、待っている列の先頭に渡す */
  release(l, loc) {
    const me = this.cur;
    if (l.reentrant) {
      if (l.count === 0 || l.holder !== me) throw new PyError('RuntimeError', '持っていない RLock は release() できません', loc);
    } else if (l.count === 0) {
      throw new PyError('RuntimeError', 'ロックされていない Lock は release() できません', loc);
    }
    l.count -= 1;
    if (l.count > 0) return;
    this.race.release(me, l);
    const next = l.waiters.shift();
    l.holder = next ?? null;
    if (next) {
      l.count = 1;
      this.#wake(next);
    }
  }

  // ── 段階 2：Event・Condition・Semaphore・queue（ADR-048 の段階 2） ─────────────────────────────

  /** 持ち主の確かめ（Condition の wait・notify）：RLock は今のスレッドが持っている、Lock はロックされている（CPython の _is_owned） */
  ownsLock(l) {
    return l.reentrant ? l.count > 0 && l.holder === this.cur : l.count > 0;
  }

  /**
   * 待ち合わせの列 list に入って、起こされるか timeout（秒。null は待ち続ける）が過ぎるまで止まる。
   * 起こされたら true、時間切れなら false。wait・why は待ちの説明
   */
  * waitOn(list, timeout, wait, why, loc) {
    const me = this.cur;
    const entry = { th: me, woken: false };
    list.push(entry);
    const timer = timeout !== null ? this.#addTimer(me, timeout) : null;
    yield* this.#block(wait, why, loc, () => {
      const i = list.indexOf(entry);
      if (i >= 0) list.splice(i, 1);
      this.#dropTimer(timer);
    });
    return entry.woken;
  }

  /** 待ち合わせの列の先頭から n 個（null はすべて）を起こす。起こした数を返す */
  wakeFrom(list, n = 1) {
    const out = n === null ? list.splice(0) : list.splice(0, n);
    for (const e of out) { e.woken = true; this.#wake(e.th); }
    return out.length;
  }

  /** Event：フラグと、待っているスレッドの列 */
  newEvent() { return { flag: false, waiters: [] }; }

  /** event.wait(timeout)：フラグが立つまで待つ。戻り値はフラグ（時間切れなら False） */
  * eventWait(ev, timeout, loc) {
    if (!ev.flag && !(timeout !== null && timeout <= 0)) {
      yield* this.waitOn(ev.waiters, timeout, 'Event.wait', { ja: 'Event の set()', en: 'Event.set()' }, loc);
    }
    if (ev.flag) this.race.acquire(this.cur, ev);
    return ev.flag;
  }

  /** event.set()：フラグを立て、待っているスレッドをすべて起こす */
  eventSet(ev) {
    ev.flag = true;
    this.race.release(this.cur, ev);
    this.wakeFrom(ev.waiters, null);
  }

  /** Condition：ロック（newLock の物）と、wait しているスレッドの列 */
  newCondition(lock) { return { lock, waiters: [] }; }

  /**
   * cond.wait(timeout)：ロックを手放して notify を待ち、ロックを取り直す（RLock は回数ごと戻す）。
   * notify されたら True、時間切れなら False（CPython と同じ）
   */
  * condWait(c, timeout, loc) {
    const l = c.lock;
    if (!this.ownsLock(l)) throw new PyError('RuntimeError', 'ロックを持っていない Condition は wait() できません（with cond: の中で呼びます）', loc);
    const saved = l.count;
    l.count = 1;
    this.release(l, loc);
    const notified = timeout !== null && timeout <= 0 ? false
      : yield* this.waitOn(c.waiters, timeout, 'Condition.wait', { ja: 'Condition の notify()', en: 'Condition.notify()' }, loc);
    yield* this.acquire(l, true, null, loc);
    l.count = saved;
    if (notified) this.race.acquire(this.cur, c);
    return notified;
  }

  /** cond.notify(n)・notify_all()（n は null）：wait している順に起こす（起きたスレッドは、ロックを取り直してから戻る） */
  condNotify(c, n, loc) {
    if (!this.ownsLock(c.lock)) throw new PyError('RuntimeError', 'ロックを持っていない Condition は notify() できません（with cond: の中で呼びます）', loc);
    this.race.release(this.cur, c);
    this.wakeFrom(c.waiters, n);
  }

  /** Semaphore・BoundedSemaphore：値と上限（BoundedSemaphore だけ）と、待っているスレッドの列 */
  newSemaphore(value, bounded) { return { value, bound: bounded ? value : null, waiters: [] }; }

  /** sem.acquire(blocking, timeout)：値が 0 なら、release() されるまで待つ。取れたら True */
  * semAcquire(s, blocking, timeout, loc) {
    if (s.value === 0) {
      if (!blocking || (timeout !== null && timeout <= 0)) return false;
      // release() が、待っている列の先頭に 1 つ渡す（値は増やさない）
      const handed = yield* this.waitOn(s.waiters, timeout, 'Semaphore.acquire', { ja: 'Semaphore の release()', en: 'Semaphore.release()' }, loc);
      if (!handed) return false;
    } else s.value -= 1;
    this.race.acquire(this.cur, s);
    return true;
  }

  /** sem.release(n)：待っているスレッドに順に渡し、残りは値を増やす。BoundedSemaphore は上限を超えたら ValueError */
  semRelease(s, n, loc) {
    if (s.bound !== null && s.value + n > s.bound) throw new PyError('ValueError', 'BoundedSemaphore を、acquire() した回数より多く release() しました', loc);
    this.race.release(this.cur, s);
    for (let i = 0; i < n; i++) {
      if (!this.wakeFrom(s.waiters, 1)) s.value += 1;
    }
  }

  /**
   * queue.Queue・LifoQueue・PriorityQueue：中身（items）は呼ぶ側（lib/queue.js）が入れ方・取り出し方を決める。
   * ここは待ち合わせだけ：入れるのを待つ列・取るのを待つ列・join() の列と、終わっていない仕事の数
   */
  newQueue(maxsize) { return { items: [], maxsize, getters: [], putters: [], joiners: [], unfinished: 0 }; }

  /**
   * 入れられるまで待つ（満杯なら）。block が偽、または timeout が過ぎたら false（呼ぶ側が queue.Full を投げる）。
   * 入れたら put(items) を呼び、取るのを待っているスレッドを 1 つ起こす
   */
  * queuePut(q, put, block, timeout, loc) {
    const full = () => q.maxsize > 0 && q.items.length >= q.maxsize;
    if (full()) {
      if (!block) return false;
      const end = timeout !== null ? this.now + timeout : null;
      while (full()) {
        const left = end !== null ? end - this.now : null;
        if (left !== null && left <= 0) return false;
        yield* this.waitOn(q.putters, left, 'Queue.put', { ja: 'Queue の空き', en: 'room in the Queue' }, loc);
      }
    }
    put(q.items);
    q.unfinished += 1;
    this.race.release(this.cur, q);
    this.wakeFrom(q.getters, 1);
    return true;
  }

  /** 取れるまで待つ（空なら）。取れなければ { ok: false }（呼ぶ側が queue.Empty を投げる）。取ったら、入れるのを待っているスレッドを 1 つ起こす */
  * queueGet(q, take, block, timeout, loc) {
    if (!q.items.length) {
      if (!block) return { ok: false };
      const end = timeout !== null ? this.now + timeout : null;
      while (!q.items.length) {
        const left = end !== null ? end - this.now : null;
        if (left !== null && left <= 0) return { ok: false };
        yield* this.waitOn(q.getters, left, 'Queue.get', { ja: 'Queue に入る物', en: 'an item in the Queue' }, loc);
      }
    }
    const value = take(q.items);
    this.race.acquire(this.cur, q);
    this.wakeFrom(q.putters, 1);
    return { ok: true, value };
  }

  /** q.task_done()：終わっていない仕事を 1 つ減らし、0 になったら join() しているスレッドをすべて起こす */
  queueTaskDone(q, loc) {
    if (q.unfinished <= 0) throw new PyError('ValueError', 'task_done() を、get() した回数より多く呼びました', loc);
    q.unfinished -= 1;
    this.race.release(this.cur, q);
    if (q.unfinished === 0) this.wakeFrom(q.joiners, null);
  }

  /** q.join()：入れた物がすべて task_done() されるまで待つ */
  * queueJoin(q, loc) {
    while (q.unfinished > 0) {
      yield* this.waitOn(q.joiners, null, 'Queue.join', { ja: 'Queue の task_done()', en: 'Queue.task_done()' }, loc);
    }
    this.race.acquire(this.cur, q);
  }

  /** 読み書き（データ競合の候補。★3 案 a：共有する変数・属性・添字） */
  access(holder, key, write, loc, name) {
    if (this.race.on) this.race.access(this.cur, holder, key, write, loc, name);
  }
}
