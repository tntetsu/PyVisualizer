/**
 * lib/heapq.js — heapq（優先度つきキュー。ADR-013 の追記）
 *
 * ヒープはふつうのリスト（ビューでは list のまま、要素の入れ替わりが見える）。押し込み・取り出しの手順は CPython の
 * heapq.py（_siftdown・_siftup）と同じにして、途中のリストの状態と、要素の比べ方（< だけを使う）を CPython とそろえる。
 * nlargest・nsmallest は CPython の約束（sorted(iterable, key=key, reverse=True)[:n] と同じ結果）どおりに並べ替えで作る。
 */
import { PyError, PyIterator, richCompare, iterate, typeName, num, isList, truthy } from '../values.js';

const def = (name, fn) => { fn.pyName = name; return fn; };
const lt = (a, b, loc) => richCompare(a, b, '<', loc);

/** 引数の数（CPython の _heapq の文面） */
function arity(name, args, n, loc) {
  if (args.length === n) return;
  if (n === 1) throw new PyError('TypeError', `_heapq.${name}() の引数は 1 つです（${args.length} 個渡されました）`, loc);
  throw new PyError('TypeError', `${name}() の引数は ${n} つです（${args.length} 個渡されました）`, loc);
}
function needList(name, heap, loc, one) {
  if (isList(heap)) return heap;
  throw new PyError('TypeError', `${name}() の${one ? '' : '最初の'}引数にはリストを渡します（${typeName(heap)} が渡されました）`, loc);
}
const emptyHeap = (loc) => new PyError('IndexError', '空のヒープから取り出そうとしました', loc);

/** 新しい要素を pos から根の方へ上げる（CPython の _siftdown） */
export function siftdown(heap, start, pos, loc) {
  const item = heap[pos];
  while (pos > start) {
    const parent = (pos - 1) >> 1;
    if (!lt(item, heap[parent], loc)) break;
    heap[pos] = heap[parent];
    pos = parent;
  }
  heap[pos] = item;
}

/** pos の要素を、小さい方の子を上げながら葉まで下ろし、最後に上げ直す（CPython の _siftup） */
export function siftup(heap, pos, loc) {
  const end = heap.length, start = pos, item = heap[pos];
  let child = 2 * pos + 1;
  while (child < end) {
    const right = child + 1;
    if (right < end && !lt(heap[child], heap[right], loc)) child = right;
    heap[pos] = heap[child];
    pos = child;
    child = 2 * pos + 1;
  }
  heap[pos] = item;
  siftdown(heap, start, pos, loc);
}

/** 並べ替えて n 個（同じ値は元の順。reverse は CPython の sorted と同じく、逆にして並べてまた逆にする） */
function topN(args, kwargs, ctx, reverse) {
  const n = num(args[0]);
  const keyFn = kwargs.key ?? null;
  const keyed = [...iterate(args[1], ctx.loc)].map(v => ({ v, k: keyFn === null ? v : ctx.call(keyFn, [v]) }));
  if (reverse) keyed.reverse();
  keyed.sort((a, b) => (lt(a.k, b.k, ctx.loc) ? -1 : lt(b.k, a.k, ctx.loc) ? 1 : 0));
  if (reverse) keyed.reverse();
  return keyed.slice(0, Math.max(0, n)).map(x => x.v);
}

/** merge：先頭の小さいもの（同じなら前の並び）から 1 つずつ出すジェネレーター（CPython と同じ順） */
function merge(args, kwargs, ctx) {
  const keyFn = kwargs.key ?? null;
  const reverse = truthy(kwargs.reverse ?? false);
  const key = (v) => (keyFn === null ? v : ctx.call(keyFn, [v]));
  const src = (function* () {
    const its = args.map(a => iterate(a, ctx.loc));
    const heads = [];
    its.forEach((it, i) => { const r = it.next(); if (!r.done) heads.push({ i, v: r.value, k: key(r.value) }); });
    while (heads.length) {
      let best = 0;
      for (let j = 1; j < heads.length; j++) {
        const [a, b] = reverse ? [heads[best].k, heads[j].k] : [heads[j].k, heads[best].k];
        if (lt(a, b, ctx.loc)) best = j;
      }
      const h = heads[best];
      yield h.v;
      const r = its[h.i].next();
      if (r.done) heads.splice(best, 1);
      else { h.v = r.value; h.k = key(r.value); }
    }
  })();
  const it = new PyIterator('generator', [], src);
  Object.defineProperty(it, 'toString', { value: () => '<generator object merge>', enumerable: false });
  return it;
}

export const makeHeapqModule = () => ({
  heappush: def('heappush', (args, _k, ctx) => {
    arity('heappush', args, 2, ctx.loc);
    const heap = needList('heappush', args[0], ctx.loc, false);
    heap.push(args[1]);
    siftdown(heap, 0, heap.length - 1, ctx.loc);
    return null;
  }),
  heappop: def('heappop', (args, _k, ctx) => {
    arity('heappop', args, 1, ctx.loc);
    const heap = needList('heappop', args[0], ctx.loc, true);
    if (!heap.length) throw emptyHeap(ctx.loc);
    const last = heap.pop();
    if (!heap.length) return last;
    const top = heap[0];
    heap[0] = last;
    siftup(heap, 0, ctx.loc);
    return top;
  }),
  heapify: def('heapify', (args, _k, ctx) => {
    arity('heapify', args, 1, ctx.loc);
    const heap = needList('heapify', args[0], ctx.loc, true);
    for (let i = (heap.length >> 1) - 1; i >= 0; i--) siftup(heap, i, ctx.loc);
    return null;
  }),
  heapreplace: def('heapreplace', (args, _k, ctx) => {
    arity('heapreplace', args, 2, ctx.loc);
    const heap = needList('heapreplace', args[0], ctx.loc, false);
    if (!heap.length) throw emptyHeap(ctx.loc);
    const top = heap[0];
    heap[0] = args[1];
    siftup(heap, 0, ctx.loc);
    return top;
  }),
  heappushpop: def('heappushpop', (args, _k, ctx) => {
    arity('heappushpop', args, 2, ctx.loc);
    const heap = needList('heappushpop', args[0], ctx.loc, false);
    let item = args[1];
    if (heap.length && lt(heap[0], item, ctx.loc)) {
      [item, heap[0]] = [heap[0], item];
      siftup(heap, 0, ctx.loc);
    }
    return item;
  }),
  nlargest: def('nlargest', (args, kwargs, ctx) => topN(args, kwargs, ctx, true)),
  nsmallest: def('nsmallest', (args, kwargs, ctx) => topN(args, kwargs, ctx, false)),
  merge: def('merge', merge),
});
