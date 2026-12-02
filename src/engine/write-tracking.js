/**
 * write-tracking.js — 書き込みを数えて、外側のフレームの写しを作らずに済ませる（記録の時間を再帰の深さの 2 乗にしない）
 *
 * GoVisualizer の同じ名前のファイルの写し（台帳 XR-019。田中さん「手順 A で進めて」：まずリポジトリの中に写し、共通コアへは後日まとめて移す。
 * 手順は GoVisualizer の docs/write-tracking-core-plan.md）。ADR-016。
 *
 * 共通コアの Recorder は、イベントごとに見えている全フレームの変数を写して、前のイベントと比べる（JSInterpreter の ADR-018）。
 * 写して比べる時間は深さに比例するので、深い再帰では全体が深さの 2 乗になる（total(998) で約 5 秒）。
 *
 * 外側のフレーム（一番内側でないフレーム）の変数の写しが変わるのは、次のときだけ：
 * - そのフレームのスコープの変数に書き込んだ（スコープの bindings への set・delete。TrackedMap が数える。nonlocal・global も）
 * - list・dict・set・インスタンスなどの中身を書き換えた（同じ物を外側のフレームからも見ている。評価器が noteHeapWrite() で知らせる）
 * - フレームを積んだ・降ろした（呼び出した地点の環境が変わる。pushFrame・popFrame が数える）
 * 前のイベントからこれがなければ、外側のフレームの写しとコールスタックは前のイベントのものをそのまま使い、
 * 一番内側のフレームと、今の環境（env）・グローバルのブロックだけを写す。
 *
 * **評価器の約束**：見えている物の中身を書き換えたら、必ず noteHeapWrite() を呼ぶ。Python では、組み込みの関数・メソッドを呼んだら
 * いつも呼ぶ（list.append・dict.setdefault・random.shuffle・next など。中身を書き換えないもの（print など）でも数えて控えめにする。
 * 遅くなるだけで誤りにはならない）。ほかに、評価器が自分で書き換える所（添字・スライスへの代入、del、list の +=、属性への代入、
 * defaultdict の読み出し、イテレーターを進める for）。外側のフレーム（Frame の物）は、一番内側でなくなった後は書き換えない。
 * 知らせ忘れると、外側のフレームが古い値のまま表示される。守れているかは、追跡あり・なしのトレースを全プログラムで比べるテストで
 * 確かめる（tests/write-tracking.test.js）。
 */
import { Recorder } from 'js-interpreter/core';

let heapWrites = 0;
/** 前のイベントから書き込んだスコープ（多すぎたら諦めて全部を写す） */
const dirty = new Set();
let dirtyOverflow = false;
const DIRTY_MAX = 64;

/** 配列・構造体・map などの中身を書き換えた（評価器が呼ぶ） */
export function noteHeapWrite() { heapWrites++; }

function markDirty(scope) {
  if (dirty.size < DIRTY_MAX) dirty.add(scope);
  else dirtyOverflow = true;
}

/** スコープの変数の表。書き込んだら、どのスコープかを覚える */
export class TrackedMap extends Map {
  constructor(owner) { super(); this.owner = owner; }
  set(k, v) { if (this.owner) markDirty(this.owner); return super.set(k, v); }
  delete(k) { markDirty(this.owner); return super.delete(k); }
  clear() { markDirty(this.owner); super.clear(); }
}

/**
 * 書き込みを数えて、外側のフレームの写しを前のイベントと共有する Recorder。
 * options.trackWrites === false なら、共通コアの Recorder と同じ（追跡なし。比べるテストに使う）
 */
export class TrackingRecorder extends Recorder {
  #track;
  /** 前のイベントの後に、積んだ・降ろしたフレームの一番下の位置（これより下のフレームは変わっていない） */
  #minTouched = Infinity;
  #heapAt = -1;
  /** 深さ（フレームの数）ごとに、最後に使ったフレームの写しの配列とコールスタックの配列（降ろした後に使い回す） */
  #byDepth = [];

  constructor(maxSteps = 0, options = {}) {
    super(maxSteps, options);
    this.#track = options.trackWrites !== false && this.sharer !== null;
  }

  pushFrame(frame, callEnv) {
    // 今の一番内側は、呼び出した地点の環境で写し直す
    this.#minTouched = Math.min(this.#minTouched, this.frameEnvStack.length - 1);
    super.pushFrame(frame, callEnv);
  }

  popFrame() {
    super.popFrame();
    this.#minTouched = Math.min(this.#minTouched, this.frameEnvStack.length - 1);
  }

  snapshotEvent(env, withValue, rawValue) {
    const prev = this.trace[this.trace.length - 1];
    const n = this.frameEnvStack.length;
    // 外側のフレームのうち、前のイベントのものをそのまま使えるもの（位置 0〜keep-1）
    let keep = 0;
    if (this.#track && prev && heapWrites === this.#heapAt && !dirtyOverflow && n > 1) {
      const inner = this.#innermostChain(env, n);
      if ([...dirty].every(s => inner.has(s) || !s.parent)) keep = Math.max(0, Math.min(this.#minTouched, n - 1, prev.frameEnvs.length - 1));
    }
    this.#heapAt = heapWrites;
    this.#minTouched = Infinity;
    dirty.clear();
    dirtyOverflow = false;
    if (keep === 0) return this.#reuseByDepth(super.snapshotEvent(env, withValue, rawValue), prev);

    // 一番内側（と、積んだ・降ろした所から上）だけを写す
    const seen = new Map();
    const fresh = {
      env: env.snapshot(seen, this.clone),
      frameEnvs: [],
      globalBlockVars: this.callSiteEnvs[0]?.snapshotBlocks(seen, this.clone) ?? {},
    };
    for (let i = keep; i < n; i++) fresh.frameEnvs.push(this.frameEnvStack[i].snapshotFrom(this.callSiteEnvs[i + 1] ?? env, seen, this.clone));
    const value = withValue ? this.clone(rawValue, seen) : undefined;
    const tailPrev = { env: prev.env, frameEnvs: prev.frameEnvs.slice(keep), globalBlockVars: prev.globalBlockVars };
    const shared = this.sharer.share(seen, fresh, tailPrev, value);
    const sameTail = shared.frameEnvs === tailPrev.frameEnvs && prev.frameEnvs.length === n;
    return this.#reuseByDepth({
      callStack: this.#callStack(prev.callStack, keep),
      env: shared.env,
      frameEnvs: sameTail ? prev.frameEnvs : prev.frameEnvs.slice(0, keep).concat(shared.frameEnvs),
      globalBlockVars: shared.globalBlockVars,
      value: shared.value,
    }, prev);
  }

  /**
   * フレームを降ろした後の配列は、積む前と同じ中身になることが多い。深さごとに最後に使った配列を覚えておき、
   * 要素がすべて同じ物なら使い回す（新しい配列を作ったときだけ比べる）
   */
  #reuseByDepth(r, prev) {
    if (!this.#track) return r;
    const n = r.frameEnvs.length;
    const c = this.#byDepth[n];
    const sameArr = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    if (c) {
      if (r.frameEnvs !== prev?.frameEnvs && r.frameEnvs !== c.frameEnvs && sameArr(r.frameEnvs, c.frameEnvs)) r.frameEnvs = c.frameEnvs;
      if (r.callStack !== prev?.callStack && r.callStack !== c.callStack && sameArr(r.callStack, c.callStack)) r.callStack = c.callStack;
    }
    this.#byDepth[n] = { frameEnvs: r.frameEnvs, callStack: r.callStack };
    return r;
  }

  /** 今の環境から、一番内側のフレームの呼び出しの環境までのスコープ */
  #innermostChain(env, n) {
    const top = this.frameEnvStack[n - 1];
    const set = new Set();
    for (let e = env; e; e = e.parent) { set.add(e); if (e === top) break; }
    return set;
  }

  /** コールスタックの写し：位置 keep より下は前のイベントのものを使う */
  #callStack(prev, keep) {
    const n = this.callStack.length;
    const same = (f, p) => {
      const ka = Object.keys(f), kb = Object.keys(p);
      return ka.length === kb.length && ka.every((k, j) => k === kb[j] && Object.is(f[k], p[k]));
    };
    const tail = [];
    let changed = prev.length !== n;
    for (let i = keep; i < n; i++) {
      const p = prev[i];
      if (p && same(this.callStack[i], p)) tail.push(p);
      else { tail.push({ ...this.callStack[i] }); changed = true; }
    }
    return changed ? prev.slice(0, keep).concat(tail) : prev;
  }
}
