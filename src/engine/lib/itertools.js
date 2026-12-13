/**
 * lib/itertools.js — itertools（ADR-022）
 *
 * どれも、値を取り出すたびに 1 つ進めるイテレーター（PyIterator。組み込みの map・zip と同じ。ADR-018）。渡した関数（accumulate・
 * starmap・takewhile・groupby の key など）は、値を取り出す時に呼ぶ（CPython と同じ順）。repr は CPython と同じ
 * <itertools.chain object>（アドレスは書かない）。count・repeat は CPython と同じく count(3)・repeat('a', 3)。
 * product・permutations・combinations は、CPython と同じく作った時に入力を全部読み、辞書順（位置の順）に組を出す。
 */
import { PyError, PyIterator, iterate, makeTuple, truthy, pyEq, repr, num, isInt, isBool, isNum, typeName, snapshotOf } from '../values.js';

const def = (name, fn) => { fn.pyName = name; return fn; };
const iterOf = (kind, src) => new PyIterator(`itertools.${kind}`, [], src);
/**
 * repr が状態で変わるイテレーター（count・repeat）は、トレースにはその時の repr の写しを残す（イテレーターは参照のまま写るので、
 * 後で進んだ値が前の時点にも見えてしまう。asyncio の値の写しと同じ形。ADR-020）
 */
function withSnapshot(it, text) {
  Object.defineProperty(it, 'toString', { value: text, enumerable: false });
  Object.defineProperty(it, 'pySnapshot', {
    value: () => snapshotOf(it.kind, text()),
    enumerable: false,
  });
  return it;
}
/** 同じ物なら __eq__ を呼ばずに等しい（CPython の PyObject_RichCompareBool） */
const eqBool = (a, b) => a === b || pyEq(a, b);

/** 引数の数（CPython の文面に近い日本語。英語は messages-en.js） */
function count(name, args, min, max, loc) {
  if (args.length < min || args.length > max) {
    const want = min === max ? `${min} 個` : `${min}〜${max} 個`;
    throw new PyError('TypeError', `${name}() の引数は ${want}ですが、${args.length} 個渡されました`, loc);
  }
}

/** 0 以上の整数（None なら null）。islice の位置・個数 */
function index(v, what, loc) {
  if (v === null) return null;
  if (!(isInt(v) || isBool(v)) || num(v) < 0) {
    throw new PyError('ValueError', what === 'stop'
      ? 'islice() の stop には None か 0 以上の整数を書きます'
      : 'islice() の位置には None か 0 以上の整数を書きます', loc);
  }
  return num(v);
}

/** r（順列・組み合わせの長さ）：0 以上の整数 */
function rArg(v, loc) {
  if (!(isInt(v) || isBool(v))) throw new PyError('TypeError', `r には整数を書きます（${typeName(v)} が渡されました）`, loc);
  if (num(v) < 0) throw new PyError('ValueError', 'r には 0 以上の数を書きます', loc);
  return num(v);
}

/** 位置の組 idx（長さ r）を、辞書順の次へ進める（combinations）。終わりなら false */
function* combIndices(n, r, withReplacement) {
  if (!withReplacement && r > n) return;
  if (withReplacement && n === 0 && r > 0) return;
  const idx = withReplacement ? new Array(r).fill(0) : [...Array(r).keys()];
  yield idx;
  for (;;) {
    let i = r - 1;
    if (withReplacement) { while (i >= 0 && idx[i] === n - 1) i--; } else { while (i >= 0 && idx[i] === i + n - r) i--; }
    if (i < 0) return;
    idx[i]++;
    for (let j = i + 1; j < r; j++) idx[j] = withReplacement ? idx[i] : idx[j - 1] + 1;
    yield idx;
  }
}

/** 位置の順列（長さ r）を辞書順に（permutations） */
function* permIndices(n, r) {
  if (r > n) return;
  const used = new Array(n).fill(false), cur = [];
  function* rec() {
    if (cur.length === r) { yield cur; return; }
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      used[i] = true; cur.push(i);
      yield* rec();
      cur.pop(); used[i] = false;
    }
  }
  yield* rec();
}

/** groupby（CPython の itertools のドキュメントの同等のコードと同じ手順。外側を進めると、前のグループは空になる） */
function groupby(args, kwargs, ctx) {
  count('groupby', args, 1, 2, ctx.loc);
  const keyFn = kwargs.key ?? args[1] ?? null;
  const it = iterate(args[0], ctx.loc);
  const NONE = {};   // まだ値のない印（CPython の object()）
  const st = { tgt: NONE, curr: NONE, value: undefined, id: null };
  const keyOf = (v) => (keyFn === null ? v : ctx.call(keyFn, [v]));
  const same = () => st.curr !== NONE && st.tgt !== NONE && eqBool(st.tgt, st.curr);   // CPython の C の実装と同じ向き
  function* grouper(tgt, id) {
    while (st.id === id && st.curr !== NONE && eqBool(tgt, st.curr)) {
      yield st.value;
      const r = it.next();
      if (r.done) { st.curr = NONE; st.tgt = NONE; return; }
      st.value = r.value;
      st.curr = keyOf(r.value);
    }
  }
  return iterOf('groupby', (function* () {
    for (;;) {
      st.id = {};
      while (st.curr === NONE || same()) {
        const r = it.next();
        if (r.done) return;
        st.value = r.value;
        st.curr = keyOf(r.value);
      }
      st.tgt = st.curr;
      yield makeTuple([st.curr, new PyIterator('itertools._grouper', [], grouper(st.tgt, st.id))]);
    }
  })());
}

/**
 * tee(iterable, n=2)：元のイテレーターを 1 つにして、n 個のイテレーターに分ける（ADR-028）。元から取り出した値は、
 * 共有の控え（buffer）に入れ、それぞれのイテレーターは自分の位置から読む。いちばん遅いイテレーターが読んだ所より前は捨てる
 */
function tee(args, _k, ctx) {
  count('tee', args, 1, 2, ctx.loc);
  const n = args.length > 1 ? args[1] : 2;
  if (!(isInt(n) || isBool(n))) throw new PyError('TypeError', `tee() の n には整数が必要です（${typeName(n)} が渡されました）`, ctx.loc);
  if (num(n) < 0) throw new PyError('ValueError', 'tee() の n は 0 以上の整数です', ctx.loc);
  const src = iterate(args[0], ctx.loc);
  const shared = { buffer: [], start: 0, done: false };   // buffer[0] は、元から start 番目に取り出した値
  const pos = new Array(num(n)).fill(0);
  const child = (i) => new PyIterator('itertools._tee', [], (function* () {
    for (;;) {
      if (pos[i] - shared.start >= shared.buffer.length) {
        if (shared.done) return;
        const r = src.next();
        if (r.done) { shared.done = true; return; }
        shared.buffer.push(r.value);
      }
      const v = shared.buffer[pos[i] - shared.start];
      pos[i]++;
      const low = Math.min(...pos);
      if (low > shared.start) { shared.buffer.splice(0, low - shared.start); shared.start = low; }
      yield v;
    }
  })());
  return makeTuple(pos.map((_, i) => child(i)));
}

const chainOf = (sources, ctx) => iterOf('chain', (function* () { for (const s of sources) yield* iterate(s, ctx.loc); })());

const chain = def('chain', (args, _k, ctx) => chainOf(args, ctx));
chain.pyAttrs = {
  from_iterable: def('from_iterable', (args, _k, ctx) => {
    count('chain.from_iterable', args, 1, 1, ctx.loc);
    const outer = iterate(args[0], ctx.loc);
    return iterOf('chain', (function* () { for (const s of outer) yield* iterate(s, ctx.loc); })());
  }),
};

export const makeItertoolsModule = () => ({
  count: def('count', (args, kwargs, ctx) => {
    count('count', args, 0, 2, ctx.loc);
    const start = kwargs.start ?? args[0] ?? 0, step = kwargs.step ?? args[1] ?? 1;
    for (const v of [start, step]) if (!isNum(v)) throw new PyError('TypeError', `count() には数を渡します（${typeName(v)} が渡されました）`, ctx.loc);
    let cur = start;
    const it = iterOf('count', (function* () { for (;;) { const v = cur; cur = ctx.binop('+', cur, step); yield v; } })());
    const stepIsOne = isInt(step) && num(step) === 1;
    return withSnapshot(it, () => (stepIsOne ? `count(${repr(cur)})` : `count(${repr(cur)}, ${repr(step)})`));
  }),
  cycle: def('cycle', (args, _k, ctx) => {
    count('cycle', args, 1, 1, ctx.loc);
    const src = iterate(args[0], ctx.loc);
    return iterOf('cycle', (function* () {
      const saved = [];
      for (const v of src) { saved.push(v); yield v; }
      if (!saved.length) return;
      for (;;) yield* saved;
    })());
  }),
  repeat: def('repeat', (args, kwargs, ctx) => {
    count('repeat', args, 1, 2, ctx.loc);
    const obj = args[0];
    const times = kwargs.times ?? args[1] ?? null;
    let left = times === null ? null : Math.max(0, num(times));
    const it = iterOf('repeat', (function* () { while (left === null || left > 0) { if (left !== null) left--; yield obj; } })());
    return withSnapshot(it, () => (left === null ? `repeat(${repr(obj)})` : `repeat(${repr(obj)}, ${left})`));
  }),
  accumulate: def('accumulate', (args, kwargs, ctx) => {
    count('accumulate', args, 1, 2, ctx.loc);
    const fn = kwargs.func ?? args[1] ?? null;
    const hasInitial = Object.prototype.hasOwnProperty.call(kwargs, 'initial') && kwargs.initial !== null;
    const src = iterate(args[0], ctx.loc);
    return iterOf('accumulate', (function* () {
      let total, started = false;
      if (hasInitial) { total = kwargs.initial; started = true; yield total; }
      for (const v of src) {
        total = started ? (fn === null ? ctx.binop('+', total, v) : ctx.call(fn, [total, v])) : v;
        started = true;
        yield total;
      }
    })());
  }),
  batched: def('batched', (args, _k, ctx) => {
    count('batched', args, 2, 2, ctx.loc);
    const n = num(args[1]);
    if (n < 1) throw new PyError('ValueError', 'batched() の n には 1 以上の数を書きます', ctx.loc);
    const src = iterate(args[0], ctx.loc);
    return iterOf('batched', (function* () {
      for (;;) {
        const row = [];
        while (row.length < n) { const r = src.next(); if (r.done) break; row.push(r.value); }
        if (!row.length) return;
        yield makeTuple(row);
        if (row.length < n) return;
      }
    })());
  }),
  chain,
  compress: def('compress', (args, _k, ctx) => {
    count('compress', args, 2, 2, ctx.loc);
    const data = iterate(args[0], ctx.loc), sel = iterate(args[1], ctx.loc);
    return iterOf('compress', (function* () {
      for (;;) {
        const d = data.next(); if (d.done) return;
        const s = sel.next(); if (s.done) return;
        if (truthy(s.value)) yield d.value;
      }
    })());
  }),
  dropwhile: def('dropwhile', (args, _k, ctx) => {
    count('dropwhile', args, 2, 2, ctx.loc);
    const src = iterate(args[1], ctx.loc);
    return iterOf('dropwhile', (function* () {
      let dropping = true;
      for (const v of src) {
        if (dropping && truthy(ctx.call(args[0], [v]))) continue;
        dropping = false;
        yield v;
      }
    })());
  }),
  takewhile: def('takewhile', (args, _k, ctx) => {
    count('takewhile', args, 2, 2, ctx.loc);
    const src = iterate(args[1], ctx.loc);
    return iterOf('takewhile', (function* () { for (const v of src) { if (!truthy(ctx.call(args[0], [v]))) return; yield v; } })());
  }),
  filterfalse: def('filterfalse', (args, _k, ctx) => {
    count('filterfalse', args, 2, 2, ctx.loc);
    const src = iterate(args[1], ctx.loc);
    return iterOf('filterfalse', (function* () { for (const v of src) if (!truthy(args[0] === null ? v : ctx.call(args[0], [v]))) yield v; })());
  }),
  groupby: def('groupby', groupby),
  tee: def('tee', tee),
  islice: def('islice', (args, _k, ctx) => {
    count('islice', args, 2, 4, ctx.loc);
    let start = 0, stop, step = 1;
    if (args.length === 2) stop = index(args[1], 'stop', ctx.loc);
    else {
      start = index(args[1], 'start', ctx.loc) ?? 0;
      stop = index(args[2], 'stop', ctx.loc);
      if (args.length === 4 && args[3] !== null) {
        step = num(args[3]);
        if (!(isInt(args[3]) || isBool(args[3])) || step < 1) throw new PyError('ValueError', 'islice() の step には None か 1 以上の整数を書きます', ctx.loc);
      }
    }
    const src = iterate(args[0], ctx.loc);
    // CPython の islice_next と同じ数え方（次の位置まで読み飛ばし、stop の位置の要素は読まない）
    return iterOf('islice', (function* () {
      let cnt = 0, next = start;
      for (;;) {
        while (cnt < next) { if (src.next().done) return; cnt++; }
        if (stop !== null && cnt >= stop) return;
        const r = src.next();
        if (r.done) return;
        cnt++;
        next += step;
        if (stop !== null && next > stop) next = stop;
        yield r.value;
      }
    })());
  }),
  pairwise: def('pairwise', (args, _k, ctx) => {
    count('pairwise', args, 1, 1, ctx.loc);
    const src = iterate(args[0], ctx.loc);
    return iterOf('pairwise', (function* () {
      let r = src.next();
      if (r.done) return;
      let prev = r.value;
      for (r = src.next(); !r.done; r = src.next()) { yield makeTuple([prev, r.value]); prev = r.value; }
    })());
  }),
  starmap: def('starmap', (args, _k, ctx) => {
    count('starmap', args, 2, 2, ctx.loc);
    const src = iterate(args[1], ctx.loc);
    return iterOf('starmap', (function* () { for (const row of src) yield ctx.call(args[0], [...iterate(row, ctx.loc)]); })());
  }),
  zip_longest: def('zip_longest', (args, kwargs, ctx) => {
    const fill = kwargs.fillvalue ?? null;
    const its = args.map(a => iterate(a, ctx.loc));
    return iterOf('zip_longest', (function* () {
      if (!its.length) return;
      const done = its.map(() => false);
      let active = its.length;
      for (;;) {
        const row = its.map((it, i) => {
          if (done[i]) return fill;
          const r = it.next();
          if (r.done) { done[i] = true; active--; return fill; }
          return r.value;
        });
        if (active === 0) return;
        yield makeTuple(row);
      }
    })());
  }),
  product: def('product', (args, kwargs, ctx) => {
    const rep = kwargs.repeat === undefined ? 1 : num(kwargs.repeat);
    if (rep < 0) throw new PyError('ValueError', 'product() の repeat には 0 以上の数を書きます', ctx.loc);
    const base = args.map(a => [...iterate(a, ctx.loc)]);
    const pools = [];
    for (let i = 0; i < rep; i++) pools.push(...base);
    return iterOf('product', (function* () {
      if (pools.some(p => p.length === 0)) return;
      const idx = pools.map(() => 0);
      for (;;) {
        yield makeTuple(idx.map((j, i) => pools[i][j]));
        let i = pools.length - 1;
        while (i >= 0 && idx[i] === pools[i].length - 1) { idx[i] = 0; i--; }
        if (i < 0) return;
        idx[i]++;
      }
    })());
  }),
  permutations: def('permutations', (args, kwargs, ctx) => {
    count('permutations', args, 1, 2, ctx.loc);
    const pool = [...iterate(args[0], ctx.loc)];
    const rv = kwargs.r ?? args[1] ?? null;
    const r = rv === null ? pool.length : rArg(rv, ctx.loc);
    return iterOf('permutations', (function* () { for (const idx of permIndices(pool.length, r)) yield makeTuple(idx.map(i => pool[i])); })());
  }),
  combinations: def('combinations', (args, kwargs, ctx) => {
    const rv = kwargs.r ?? args[1];
    if (rv === undefined) throw new PyError('TypeError', 'combinations() には r（組の長さ）を渡します', ctx.loc);
    const pool = [...iterate(args[0], ctx.loc)];
    const r = rArg(rv, ctx.loc);
    return iterOf('combinations', (function* () { for (const idx of combIndices(pool.length, r, false)) yield makeTuple(idx.map(i => pool[i])); })());
  }),
  combinations_with_replacement: def('combinations_with_replacement', (args, kwargs, ctx) => {
    const rv = kwargs.r ?? args[1];
    if (rv === undefined) throw new PyError('TypeError', 'combinations_with_replacement() には r（組の長さ）を渡します', ctx.loc);
    const pool = [...iterate(args[0], ctx.loc)];
    const r = rArg(rv, ctx.loc);
    return iterOf('combinations_with_replacement', (function* () { for (const idx of combIndices(pool.length, r, true)) yield makeTuple(idx.map(i => pool[i])); })());
  }),
});
