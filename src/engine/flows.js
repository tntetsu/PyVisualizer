/**
 * flows.js — Python の記録器：実行の流れ（ジェネレーター関数）を記録する（ADR-018。GoVisualizer の ADR-008 の 2）
 *
 * GoVisualizer の src/engine/flows.js（GoRecorder）の流れの部分の写し（ゴルーチン・チャネル・データ競合の所は除いた）。
 * 流れの欄（flow・flows）は、共通コアへ移すまで各言語に置く（台帳 XR-026）。
 *
 * 流れごとに、コールスタック・フレームの環境・呼び出した地点の環境・今の環境の組を持ち、切り替えるときに入れ替える。
 * ジェネレーターは手渡し（next() で動き、yield で止まる）なので、動いている間は next() を呼んだ流れのスタックの上につなげる
 * （本物のデバッガーと同じ見え方）。流れが 2 つ以上になってから（最初のジェネレーターを作ってから）、各イベントに flow・flows を足す。
 * ジェネレーターを使わないプログラムのトレースは変わらない。
 */
import { TrackingRecorder } from 'js-interpreter/core';

export class PyRecorder extends TrackingRecorder {
  /**
   * 記録の深さのずらし（{ d, cd }。null ならずらさない）。ジェネレーター式・遅延の map などを、作った所と違う深さの呼び出しの中で
   * 進めるとき、評価器が渡す深さ（作った時のもの）を、進めている所に合わせる（ADR-018）
   */
  shift = null;

  enter(node, env, depth, callDepth) {
    if (this.shift) { depth += this.shift.d; callDepth += this.shift.cd; }
    return super.enter(node, env, depth, callDepth);
  }

  /** @type {Map<number, { g: object, saved: object|null, frozen: object[]|null, loc: object|null }>|null} */
  #flows = null;
  #curFlow = null;
  #flowList = null;

  /** 流れを足す（最初の 1 つは main） */
  addFlow(g) {
    if (!this.#flows) this.#flows = new Map();
    const first = this.#flows.size === 0;
    this.#flows.set(g.id, { g, saved: first ? null : { callStack: [], frameEnvStack: [], callSiteEnvs: [], curEnv: null }, frozen: first ? null : [], loc: g.createdAt ?? null });
    this.#flowList = null;
  }

  /** 流れの状態が変わった */
  updateFlow() { this.#flowList = null; }

  /**
   * 動く流れを next に切り替える（prev は今まで動いていた流れ）。how：
   * - 'next'：next はジェネレーター。そのフレームを、prev（next() を呼んだ流れ）のスタックの上につなげる。
   *   ジェネレーターの一番下のフレームの「呼び出した地点」は、毎回 next() を呼んだ地点（prev の今の環境）にする
   * - 'yield'：prev はつながっていたジェネレーター。つなげた所（base）から上を、ジェネレーター自身のスタックとして切り離す
   */
  switchFlow(next, prev, how) {
    if (prev) {
      const e = this.#flows.get(prev.id);
      const base = how === 'yield' ? (e.base ?? 0) : 0;
      e.saved = base
        ? { callStack: this.callStack.slice(base), frameEnvStack: this.frameEnvStack.slice(base), callSiteEnvs: this.callSiteEnvs.slice(base), curEnv: this.curEnv }
        : { callStack: this.callStack, frameEnvStack: this.frameEnvStack, callSiteEnvs: this.callSiteEnvs, curEnv: this.curEnv };
      e.frozen = e.saved.callStack.map(f => ({ ...f }));
      e.loc = this.trace[this.trace.length - 1]?.loc ?? e.loc;
      if (how === 'yield') {
        e.base = null; e.joinedTo = null;
        // yield で止まったジェネレーターの変数の写し（フレームごと）。メモリのビューが箱に描く。
        // 止まっている間、自分の変数は変わらないので、止まった時に 1 回だけ写す（写しの対応表は別）
        const sv = e.saved, seen = new Map();
        e.vars = Object.freeze(sv.frameEnvStack.map((fe, i) => Object.freeze(fe.snapshotFrom(sv.callSiteEnvs[i + 1] ?? sv.curEnv, seen, this.clone))));
      }
    }
    const n = this.#flows.get(next.id);
    n.vars = null;
    if (how === 'next') {
      const own = n.saved ?? { callStack: [], frameEnvStack: [], callSiteEnvs: [], curEnv: null };
      const site = this.curEnv;
      n.base = this.callStack.length;
      n.joinedTo = prev.id;
      this.callStack = this.callStack.concat(own.callStack);
      this.frameEnvStack = this.frameEnvStack.concat(own.frameEnvStack);
      this.callSiteEnvs = this.callSiteEnvs.concat(own.callSiteEnvs.length ? [site, ...own.callSiteEnvs.slice(1)] : []);
      this.curEnv = own.curEnv ?? site;
      n.saved = null;
    } else if (n.saved) {
      ({ callStack: this.callStack, frameEnvStack: this.frameEnvStack, callSiteEnvs: this.callSiteEnvs, curEnv: this.curEnv } = n.saved);
      n.saved = null;
    }
    this.#curFlow = next;
    this.#flowList = null;
    // 前のイベントはほかの流れのものなので、外側のフレームの写しを使い回さない
    this.invalidate();
  }

  eventExtras() {
    if (!this.#flows || this.#flows.size < 2) return {};
    if (!this.#flowList) {
      this.#flowList = Object.freeze([...this.#flows.values()].map(({ g, frozen, loc, base, joinedTo, vars }) => Object.freeze({
        id: g.id, name: g.name, kind: g.kind, state: g.state, wait: g.wait ?? null, createdAt: g.createdAt ?? null,
        // 動いている流れのコールスタックは、イベントの callStack
        loc: g === this.#curFlow ? null : loc, callStack: g === this.#curFlow ? null : frozen,
        // next() でつながっているジェネレーター：イベントの callStack の base から上が自分のフレーム、下は joinedTo の流れ
        ...(joinedTo ? { joinedTo, base } : {}),
        // yield で止まっているジェネレーターの変数（フレームごと。終わったら持たない）
        ...(vars && g !== this.#curFlow && g.state !== 'done' ? { vars } : {}),
      })));
    }
    return { flow: this.#curFlow.id, flows: this.#flowList };
  }
}
