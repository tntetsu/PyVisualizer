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
  /**
   * 記録の深さのずらし（{ d, cd }。null ならずらさない）。ジェネレーター式・遅延の map などを、作った所と違う深さの呼び出しの中で
   * 進めるとき、評価器が渡す深さ（作った時のもの）を、進めている所に合わせる（ADR-018）
   */
  shift = null;

  enter(node, env, depth, callDepth) {
    if (this.shift) { depth += this.shift.d; callDepth += this.shift.cd; }
    return super.enter(node, env, depth, callDepth);
  }
}
