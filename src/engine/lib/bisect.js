/**
 * lib/bisect.js — bisect（二分探索。ADR-045）
 *
 * CPython の bisect.py と同じ手順（< だけで比べる。key は列の要素に当て、探す値には当てない。insort は key(x) で探して x を入れる）。
 * 比べる順・回数も CPython と同じなので、自作の __lt__ の呼ばれ方もそろう。
 */
import { PyError, richCompare, isInt, isBool, typeName, num, isList } from '../values.js';
import { getItem } from '../interpreter.js';
import { BUILTINS, getAttr } from '../builtins.js';

const def = (name, fn) => { fn.pyName = name; return fn; };
const lt = (a, b, loc) => richCompare(a, b, '<', loc);

function intArg(v, loc) {
  if (!(isInt(v) || isBool(v))) throw new PyError('TypeError', `lo には整数を渡します（${typeName(v)} が渡されました）`, loc);
  return num(v);
}

/** 引数（a, x, lo=0, hi=len(a), *, key=None）を読む */
function readArgs(name, args, kwargs, ctx) {
  const [a, x] = args;
  if (args.length < 2) throw new PyError('TypeError', `${name}() に引数 '${args.length ? 'x' : 'a'}'（${args.length + 1} 番目）がありません`, ctx.loc);
  const lo = intArg(args[2] ?? kwargs.lo ?? 0, ctx.loc);
  if (lo < 0) throw new PyError('ValueError', 'bisect の lo は 0 以上にします', ctx.loc);
  const hiArg = args[3] ?? kwargs.hi ?? null;
  const hi = hiArg === null ? num(BUILTINS.len([a], {}, ctx)) : intArg(hiArg, ctx.loc);
  const key = kwargs.key ?? null;
  return { a, x, lo, hi, key };
}

function search(right, { a, x, lo, hi, key }, ctx) {
  const at = (i) => { const v = getItem(a, i, ctx.loc); return key === null ? v : ctx.call(key, [v]); };
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (right ? lt(x, at(mid), ctx.loc) : !lt(at(mid), x, ctx.loc)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

function insort(right, name, args, kwargs, ctx) {
  const p = readArgs(name, args, kwargs, ctx);
  const x = p.x;
  if (p.key !== null) p.x = ctx.call(p.key, [x]);
  const i = search(right, p, ctx);
  if (isList(p.a)) p.a.splice(i, 0, x);
  else ctx.call(getAttr(p.a, 'insert', ctx.loc), [i, x]);   // CPython と同じく a.insert(i, x)（tuple なら AttributeError）
  return null;
}

export function makeBisectModule() {
  const bisectRight = def('bisect_right', (args, kwargs, ctx) => search(true, readArgs('bisect_right', args, kwargs, ctx), ctx));
  const insortRight = def('insort_right', (args, kwargs, ctx) => insort(true, 'insort_right', args, kwargs, ctx));
  return {
    bisect_left: def('bisect_left', (args, kwargs, ctx) => search(false, readArgs('bisect_left', args, kwargs, ctx), ctx)),
    bisect_right: bisectRight,
    bisect: bisectRight,
    insort_left: def('insort_left', (args, kwargs, ctx) => insort(false, 'insort_left', args, kwargs, ctx)),
    insort_right: insortRight,
    insort: insortRight,
  };
}
