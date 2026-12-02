/**
 * trace-serialize.js — TraceEvent を、1 つのイベントの中の同一性の形まで含めて文字列にする（比べるテスト用。ADR-016）
 *
 * GoVisualizer の同じ名前のファイルをもとにした。同じ物が 2 度目に出たら「@番号」と書くので、「同じ list を指す 2 つの変数が、
 * 同じ写しを指す」ことまで比べられる。Python の値（インスタンス・小数・Map など）は中まで入って比べる（循環は @番号で止まる）。
 */
export function serializeEvent(ev) {
  const ids = new Map();
  const out = (v) => {
    if (v === undefined) return 'u';
    if (typeof v === 'bigint') return `${v}n`;
    if (typeof v === 'number') return Object.is(v, -0) ? '-0' : String(v);
    if (typeof v === 'function') return `F(${v.pyName ?? v.name})`;
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (ids.has(v)) return `@${ids.get(v)}`;
    ids.set(v, ids.size);
    const tag = Array.isArray(v) ? 'A' : (Object.getPrototypeOf(v)?.constructor?.name ?? 'O');
    if (v instanceof Map) return `${tag}#${ids.get(v)}{${[...v].map(([k, x]) => `${out(k)}=>${out(x)}`).join(',')}}`;
    if (v instanceof WeakMap || v instanceof Set) return `${tag}#${ids.get(v)}`;
    return `${tag}#${ids.get(v)}{${Object.keys(v).map(k => `${k}:${out(v[k])}`).join(',')}}`;
  };
  return out(ev);
}
