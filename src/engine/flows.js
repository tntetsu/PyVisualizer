/**
 * flows.js — Python の記録器：実行の流れ（ジェネレーター関数）を記録する（ADR-018。GoVisualizer の ADR-008 の 2）
 *
 * 流れの記録（流れごとのコールスタックの入れ替え・TraceEvent の flow・flows）は、共通コアの FlowRecorder（JSInterpreter の ADR-020、
 * 台帳 XR-026）に置いた。ジェネレーターは手渡し（next() で動き、yield で止まる）なので、評価器は switchFlow(next, prev, 'next'｜'yield')
 * で切り替える（動いている間は next() を呼んだ流れのスタックの上につなげる。本物のデバッガーと同じ見え方）。
 * ここには Python だけのもの（記録の深さのずらし）を残す。ジェネレーターを使わないプログラムのトレースは変わらない。
 */
import { FlowRecorder } from 'js-interpreter/core';

export class PyRecorder extends FlowRecorder {
  /** データ競合の候補（スレッドの race.js が知らせる。ADR-048）。次のイベントの races に入れる（JavaVisualizer と同じ） */
  #races = null;
  noteRace(r) { (this.#races ??= []).push(Object.freeze(r)); }
  eventExtras() {
    const extras = super.eventExtras();
    if (!extras.flows) return extras;
    const races = this.#races;
    this.#races = null;
    return races ? { ...extras, races } : extras;
  }

  /**
   * 記録の深さのずらし（{ d, cd }。null ならずらさない）。ジェネレーター式・遅延の map などを、作った所と違う深さの呼び出しの中で
   * 進めるとき、評価器が渡す深さ（作った時のもの）を、進めている所に合わせる（ADR-018）
   */
  shift = null;

  enter(node, env, depth, callDepth) {
    if (this.shift) { depth += this.shift.d; callDepth += this.shift.cd; }
    return super.enter(node, env, depth, callDepth);
  }

  /**
   * 共通コアは、止まった流れの行を最後のイベントの行から取る。yield from で内側に任せて止まった外側の流れは、最後のイベントが内側の
   * yield なので、評価器が書いた yield from の場所（流れの物の pausedAt）を、切り替える間だけ最後のイベントの行として読ませる
   * （台帳 XR-040。JSInterpreter の feature/js-lezer の ADR-106 の決定 11 と同じ。共通コアは変えない）
   */
  switchFlow(next, prev, how) {
    const last = this.trace[this.trace.length - 1];
    if (how !== 'yield' || !prev?.pausedAt || !last) return super.switchFlow(next, prev, how);
    const loc = last.loc;
    last.loc = prev.pausedAt;
    try {
      return super.switchFlow(next, prev, how);
    } finally {
      last.loc = loc;
    }
  }
}
