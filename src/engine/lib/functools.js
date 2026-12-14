/**
 * lib/functools.js — functools（ADR-022）
 *
 * - reduce・cmp_to_key・total_ordering・wraps は、組み込みの関数として作る（渡した関数は利用者のコードとして呼び、トレースに残る）
 * - lru_cache・cache で包んだ関数と partial は「呼べる物」（pyCallG を持つ物）。評価器（callFunctionG）は、呼ばれたら pyCallG に
 *   呼び出しを任せる。中の関数は評価器の駆動役の上で呼ぶ（`yield h.call(…)`）ので、lru_cache で包んだ再帰も、ふつうの再帰と同じく
 *   CPython と同じ深さまで動く。キャッシュに当たった呼び出しは、中の関数を呼ばないので、トレースにもフレームが出ない（CPython と同じ）
 * - 値は pyTypeName・pyRepr・pyGetAttr・pySnapshot を持つ（asyncio の値と同じ形。ADR-020）。トレースには、その時の repr の写しを残す
 */
import {
  PyError, iterate, makeTuple, isTuple, makeDict, dictHas, dictGet, dictSet, dictDelete, truthy, pyEq, richCompare, repr, num, isInt, isBool,
  typeName, NOT_IMPLEMENTED, snapshotOf,
} from '../values.js';
import { PyClass, ObjectClass, makeInstance, classLookup, isClass, isInstance } from '../objects.js';
import { BUILTINS } from '../builtins.js';
import { resolveFirstAnnotation } from '../interpreter.js';

const def = (name, fn) => { fn.pyName = name; return fn; };


/** 関数の名前（__name__） */
const nameOf = (fn) => (fn?.__type__ === 'JSFunction' ? (fn.wrappedName ?? fn.name) : typeof fn === 'function' ? (fn.pyName ?? fn.name) : fn?.pyName ?? typeName(fn));

// ── lru_cache・cache ─────────────────────────────────────────────────────────

class CacheInfo {
  constructor(hits, misses, maxsize, currsize) { Object.assign(this, { hits, misses, maxsize, currsize }); Object.freeze(this); }
  get pyTypeName() { return 'CacheInfo'; }
  pyRepr() { return `CacheInfo(hits=${this.hits}, misses=${this.misses}, maxsize=${repr(this.maxsize)}, currsize=${this.currsize})`; }
  toString() { return this.pyRepr(); }
  pyGetAttr(name) { return ['hits', 'misses', 'maxsize', 'currsize'].includes(name) ? this[name] : undefined; }
  pySnapshot() { return snapshotOf('CacheInfo', this.pyRepr()); }
}

export class PyLruWrapper {
  /** maxsize：null なら上限なし（cache） */
  constructor(fn, maxsize) {
    this.fn = fn;
    this.maxsize = maxsize;
    this.cache = makeDict();
    this.hits = 0;
    this.misses = 0;
    this.pyName = nameOf(fn);
  }
  get pyTypeName() { return 'functools._lru_cache_wrapper'; }
  /** メソッドに付けたときは、インスタンスに結び付ける（CPython の __get__） */
  get pyBindable() { return true; }
  pyRepr() { return '<functools._lru_cache_wrapper object>'; }
  toString() { return this.pyRepr(); }
  pySnapshot() { return snapshotOf(this.pyTypeName, `<functools._lru_cache_wrapper object>`); }
  /** 呼び出し：キャッシュに当たれば中の関数を呼ばない。外れれば呼んで覚え、上限を超えたら最も古く使った物を捨てる */
  * pyCallG(args, kwargs, h) {
    const kw = Object.entries(kwargs);
    const key = makeTuple([makeTuple(args), makeTuple(kw.map(([k, v]) => makeTuple([k, v])))]);
    if (this.maxsize !== 0 && dictHas(this.cache, key, h.loc)) {
      this.hits++;
      const v = dictGet(this.cache, key, h.loc);
      if (this.maxsize !== null) { dictDelete(this.cache, key, h.loc); dictSet(this.cache, key, v, h.loc); }   // 最近使った物を後ろへ
      return v;
    }
    this.misses++;
    const r = yield h.call(this.fn, args, kwargs);
    if (h.isThrow(r)) return r;
    if (this.maxsize !== 0) {
      dictSet(this.cache, key, r, h.loc);
      if (this.maxsize !== null && this.cache.keys.length > this.maxsize) dictDelete(this.cache, this.cache.keys[0], h.loc);
    }
    return r;
  }
  pyGetAttr(name) {
    switch (name) {
      case 'cache_info': return def('cache_info', () => new CacheInfo(this.hits, this.misses, this.maxsize, this.cache.keys.length));
      case 'cache_clear': return def('cache_clear', () => { this.cache = makeDict(); this.hits = 0; this.misses = 0; return null; });
      case '__wrapped__': return this.fn;
      case '__name__': return this.pyName;
      default: return undefined;
    }
  }
}

/** lru_cache の maxsize（None・0 以上の整数。負は 0） */
function maxsizeArg(v, loc) {
  if (v === null) return null;
  if (!(isInt(v) || isBool(v))) throw new PyError('TypeError', 'lru_cache() の maxsize には整数か None を書きます', loc);
  return Math.max(0, num(v));
}

const isCallableValue = (v) => typeof v === 'function' || v?.__type__ === 'JSFunction' || isClass(v) || typeof v?.pyCallG === 'function';

// ── partial ──────────────────────────────────────────────────────────────────

export class PyPartial {
  constructor(fn, args, kwargs) { this.fn = fn; this.args = args; this.kwargs = kwargs; }
  get pyTypeName() { return 'functools.partial'; }
  pyRepr() {
    const parts = [repr(this.fn), ...this.args.map(a => repr(a)), ...Object.entries(this.kwargs).map(([k, v]) => `${k}=${repr(v)}`)];
    return `functools.partial(${parts.join(', ')})`;
  }
  toString() { return this.pyRepr(); }
  pySnapshot() { return snapshotOf(this.pyTypeName, this.pyRepr()); }
  * pyCallG(args, kwargs, h) { return yield h.call(this.fn, [...this.args, ...args], { ...this.kwargs, ...kwargs }); }
  pyGetAttr(name) {
    if (name === 'func') return this.fn;
    if (name === 'args') return makeTuple(this.args);
    if (name === 'keywords') return makeDict(Object.entries(this.kwargs));
    return undefined;
  }
}

// ── cached_property（ADR-026） ───────────────────────────────────────────────

/**
 * @cached_property を付けたメソッド。インスタンスから初めて引いたときにメソッドを呼び、結果をインスタンスの属性（同じ名前）に入れる。
 * 次からはインスタンスの属性が先に見つかるので、メソッドは呼ばれない（CPython と同じく、データでないデスクリプター）。
 * 引き方は builtins.js の getAttr が受け持つ
 */
export class PyCachedProperty {
  constructor(fn) { this.fn = fn; }
  get pyTypeName() { return 'functools.cached_property'; }
  pyRepr() { return '<functools.cached_property object>'; }
  toString() { return this.pyRepr(); }
  pySnapshot() { return snapshotOf(this.pyTypeName, this.pyRepr()); }
  pyGetAttr(name) {
    return name === 'func' ? this.fn : undefined;
  }
}
function argCountOne(name, args, loc) {
  if (args.length !== 1) throw new PyError('TypeError', `${name}() の引数は 1 個ですが、${args.length} 個渡されました`, loc);
}
export const isCachedProperty = (v) => v instanceof PyCachedProperty;

// ── singledispatch（ADR-030） ────────────────────────────────────────────────

/** 組み込みの型（int・str などの型の関数）の、登録の鍵。type(None) のように呼ぶたびに作る型もあるので、名前で数える */
const builtinKey = (name) => `builtin:${name}`;
/** 組み込みの型の継承（bool は int の派生）。ほかは object だけ */
const BUILTIN_BASES = { bool: ['int'] };

/** 型（クラス・組み込みの型）の、探す順の鍵の並び（最後は object） */
function keysOfType(t) {
  if (isClass(t)) {
    const out = [];
    for (const c of t.mro) {
      out.push(c);
      if (c.enumMixinBase) out.push(builtinKey(c.enumMixinBase));   // IntEnum のメンバーは int としても探す（CPython の MRO と同じく Enum より前）
    }
    return out;
  }
  const name = t.pyName ?? t.name;
  return [builtinKey(name), ...(BUILTIN_BASES[name] ?? []).map(builtinKey), ObjectClass];
}
/** 値の型の、探す順の鍵の並び */
function keysOfValue(v) {
  if (isInstance(v)) return keysOfType(v.cls);
  if (isTuple(v) && v.pyCls) return [...v.pyCls.mro.filter(c => c !== ObjectClass), builtinKey('tuple'), ObjectClass];   // 名前付きタプル（ADR-023）
  const name = typeName(v);
  return [builtinKey(name), ...(BUILTIN_BASES[name] ?? []).map(builtinKey), ObjectClass];
}
const isTypeValue = (t) => isClass(t) || (typeof t === 'function' && t.isType);
const keyOf = (t) => (isClass(t) ? t : builtinKey(t.pyName ?? t.name));

/**
 * @singledispatch を付けた関数。最初の引数の型で、register した関数から呼ぶ物を選ぶ（型の MRO の順に探し、なければ元の関数）。
 * 呼ばれた関数は利用者の関数として呼ぶ（トレースにフレームを作る）。評価器からは「呼べる物」（pyCallG）として呼ばれる
 */
export class PySingleDispatch {
  constructor(fn) {
    this.fn = fn;
    this.pyName = nameOf(fn);
    this.impls = new Map([[ObjectClass, fn]]);   // 鍵 → 関数
    this.types = new Map([[ObjectClass, ObjectClass]]);   // 鍵 → register に渡した型（registry の表示用）
  }
  /** register の型注釈を見る引数の位置（singledispatchmethod は self の次。ADR-033） */
  get argIndex() { return 0; }
  get pyTypeName() { return 'function'; }
  get pyBindable() { return true; }
  pyRepr() { return `<function ${this.pyName}>`; }
  toString() { return this.pyRepr(); }
  pySnapshot() { return snapshotOf('function', this.pyRepr()); }
  find(keys) { for (const k of keys) if (this.impls.has(k)) return this.impls.get(k); return this.fn; }
  * pyCallG(args, kwargs, h) {
    if (!args.length) throw new PyError('TypeError', `${this.pyName} は位置引数が 1 個以上要ります`, h.loc);
    return yield h.call(this.find(keysOfValue(args[0])), args, kwargs);
  }
  add(t, fn) { this.impls.set(keyOf(t), fn); this.types.set(keyOf(t), t); return fn; }
  register(args, ctx) {
    const [t, fn] = args;
    if (args.length === 2) {
      if (!isTypeValue(t)) throw new PyError('TypeError', `register() の最初の引数 ${repr(t)} は型ではありません`, ctx.loc);
      return this.add(t, fn);
    }
    if (isTypeValue(t)) return def('register', ([f]) => this.add(t, f));   // @show.register(int)
    // @show.register：最初の引数の型注釈から型を決める
    const ann = resolveFirstAnnotation(t, ctx.loc, this.argIndex);
    if (ann === undefined) throw new PyError('TypeError', `register() の最初の引数 ${repr(t)} は型ではありません（型注釈もありません）`, ctx.loc);
    if (!isTypeValue(ann)) throw new PyError('TypeError', `register() に渡した関数の引数 ${t.paramSpec[this.argIndex].name} の型注釈 ${repr(ann)} は型ではありません`, ctx.loc);
    return this.add(ann, t);
  }
  pyGetAttr(name) {
    switch (name) {
      case 'register': return def('register', (args, _k, ctx) => {
        if (args.length < 1 || args.length > 2) throw new PyError('TypeError', `register() の引数は 1〜2 個ですが、${args.length} 個渡されました`, ctx.loc);
        return this.register(args, ctx);
      });
      case 'dispatch': return def('dispatch', ([t], _k, ctx) => {
        if (!isTypeValue(t)) throw new PyError('TypeError', `dispatch() の引数 ${repr(t)} は型ではありません`, ctx.loc);
        return this.find(keysOfType(t));
      });
      case 'registry': return makeDict([...this.types].map(([k, t]) => [t, this.impls.get(k)]));
      case '__wrapped__': return this.fn;
      case '__name__': return this.pyName;
      default: return undefined;
    }
  }
}

// ── singledispatchmethod（ADR-033） ──────────────────────────────────────────

/**
 * @singledispatchmethod を付けたメソッド。クラスの属性としては singledispatchmethod の値で、インスタンスから引くと、
 * self の次の引数の型で関数を選ぶ関数（PyDispatchingMethod）になる（CPython 3.12 と同じく、bound method ではなく関数。register も持つ）。
 * 登録は元の singledispatch と同じ表に入れるので、派生クラスの本体で @Base.method.register と書くと、基底のクラスにも効く（CPython と同じ）
 */
export class PySingleDispatchMethod extends PySingleDispatch {
  get argIndex() { return 1; }
  get pyTypeName() { return 'functools.singledispatchmethod'; }
  get pyBindable() { return false; }
  pyRepr() { return '<functools.singledispatchmethod object>'; }
  pySnapshot() { return snapshotOf(this.pyTypeName, this.pyRepr()); }
  * pyCallG(_args, _kwargs, h) { throw new PyError('TypeError', 'singledispatchmethod は関数ではないので呼び出せません', h.loc); }
  /** インスタンス inst（クラスから引いたときは null）から引いたときの値 */
  bindTo(inst) { return new PyDispatchingMethod(this, inst); }
}

/** singledispatchmethod をインスタンス（かクラス）から引いた値。呼ぶと、self の次の引数（クラスから引いたときは最初の引数）の型で選ぶ */
class PyDispatchingMethod {
  constructor(sdm, inst) { this.sdm = sdm; this.inst = inst; }
  get pyTypeName() { return 'function'; }
  pyRepr() { return `<function ${this.sdm.pyName}>`; }
  toString() { return this.pyRepr(); }
  pySnapshot() { return snapshotOf('function', this.pyRepr()); }
  * pyCallG(args, kwargs, h) {
    // CPython は args[0] を引いて IndexError（tuple index out of range）になる
    if (!args.length) throw new PyError('IndexError', `${this.sdm.pyName} は型で選ぶための引数が 1 個以上要ります（引数がありません）`, h.loc);
    const impl = this.sdm.find(keysOfValue(args[0]));
    return yield h.call(impl, this.inst === null ? args : [this.inst, ...args], kwargs);
  }
  pyGetAttr(name) {
    if (name === 'register' || name === '__name__' || name === '__wrapped__') return this.sdm.pyGetAttr(name);
    return undefined;
  }
}
export const isSingleDispatchMethod = (v) => v instanceof PySingleDispatchMethod;

// ── total_ordering（CPython の functools.py と同じ組み立て） ────────────────────

const NOT = (v) => !truthy(v);
/** 足すメソッド：[名前, 元のメソッドの結果 r と self・other から作る値]。Python の and・or と同じく、値をそのまま返す */
const CONVERT = {
  __lt__: [['__gt__', (r, ne) => (NOT(r) ? ne() : false)], ['__le__', (r, _ne, eq) => (truthy(r) ? r : eq())], ['__ge__', (r) => NOT(r)]],
  __le__: [['__ge__', (r, _ne, eq) => (NOT(r) ? true : eq())], ['__lt__', (r, ne) => (truthy(r) ? ne() : r)], ['__gt__', (r) => NOT(r)]],
  __gt__: [['__lt__', (r, ne) => (NOT(r) ? ne() : false)], ['__ge__', (r, _ne, eq) => (truthy(r) ? r : eq())], ['__le__', (r) => NOT(r)]],
  __ge__: [['__le__', (r, _ne, eq) => (NOT(r) ? true : eq())], ['__gt__', (r, ne) => (truthy(r) ? ne() : r)], ['__lt__', (r) => NOT(r)]],
};

function totalOrdering(args, _k, ctx) {
  const cls = args[0];
  if (!isClass(cls)) throw new PyError('TypeError', 'total_ordering はクラスに付けます', ctx.loc);
  const roots = Object.keys(CONVERT).filter(op => classLookup(cls, op) !== undefined);
  if (!roots.length) throw new PyError('ValueError', 'total_ordering のクラスには < > <= >= のどれかを書きます', ctx.loc);
  const root = roots.sort().at(-1);   // CPython の max(roots)：__lt__ ＞ __le__ ＞ __gt__ ＞ __ge__
  for (const [opname, make] of CONVERT[root]) {
    if (roots.includes(opname)) continue;
    cls.attrs[opname] = def(opname, ([self, other], _kw, c) => {
      const r = c.call(classLookup(isInstance(self) ? self.cls : cls, root), [self, other]);
      if (r === NOT_IMPLEMENTED) return r;
      return make(r, () => !pyEq(self, other), () => pyEq(self, other));
    });
  }
  return cls;
}

// ── cmp_to_key ───────────────────────────────────────────────────────────────

function cmpToKey(args, _k, ctx) {
  const cmp = args[0];
  const K = new PyClass('KeyWrapper', [ObjectClass], {}, { builtin: true });
  K.moduleName = 'functools';
  const ops = { __lt__: '<', __gt__: '>', __le__: '<=', __ge__: '>=' };
  for (const [name, op] of Object.entries(ops)) {
    K.attrs[name] = def(name, ([a, b], _kw, c) => richCompare(c.call(cmp, [a.attrs.obj, b.attrs.obj]), 0, op, c.loc));
  }
  K.attrs.__eq__ = def('__eq__', ([a, b], _kw, c) => pyEq(c.call(cmp, [a.attrs.obj, b.attrs.obj]), 0));
  return def('functools.KeyWrapper', ([obj]) => { const inst = makeInstance(K); inst.attrs.obj = obj; return inst; });
}

export const makeFunctoolsModule = () => ({
  reduce: def('reduce', (args, _k, ctx) => {
    if (args.length < 2 || args.length > 3) throw new PyError('TypeError', `reduce() の引数は 2〜3 個ですが、${args.length} 個渡されました`, ctx.loc);
    const it = iterate(args[1], ctx.loc);
    let acc;
    if (args.length === 3) acc = args[2];
    else {
      const r = it.next();
      if (r.done) throw new PyError('TypeError', 'reduce() に空のものを渡すときは、初めの値（3 つ目の引数）が要ります', ctx.loc);
      acc = r.value;
    }
    for (const v of it) acc = ctx.call(args[0], [acc, v]);
    return acc;
  }),
  // partialmethod は今は扱わない（2026-12-14、田中さん。ImportError より分かりやすくする。ADR-044）
  partialmethod: def('partialmethod', (_a, _k, ctx) => { throw new PyError('NotImplemented', 'functools.partialmethod はまだ対応していません', ctx.loc); }),
  partial: def('partial', (args, kwargs, ctx) => {
    if (!args.length || !isCallableValue(args[0])) throw new PyError('TypeError', 'partial() の最初の引数には関数を渡します', ctx.loc);
    return new PyPartial(args[0], args.slice(1), { ...kwargs });
  }),
  // @lru_cache・@lru_cache()・@lru_cache(maxsize=…)
  lru_cache: def('lru_cache', (args, kwargs, ctx) => {
    if (args.length === 1 && isCallableValue(args[0]) && !Object.keys(kwargs).length) return new PyLruWrapper(args[0], 128);
    const maxsize = maxsizeArg(kwargs.maxsize !== undefined ? kwargs.maxsize : args.length ? args[0] : 128, ctx.loc);
    return def('decorating_function', ([fn]) => new PyLruWrapper(fn, maxsize));
  }),
  cache: def('cache', ([fn]) => new PyLruWrapper(fn, null)),
  wraps: def('wraps', ([wrapped]) => def('update_wrapper', ([wrapper]) => {
    if (wrapper?.__type__ === 'JSFunction') {
      wrapper.wrappedName = nameOf(wrapped);   // __name__・repr は包んだ関数の名前（トレースのフレームの名前は、中の関数の名前のまま。CPython と同じ）
      wrapper.wrapped = wrapped;
    }
    return wrapper;
  })),
  cached_property: def('cached_property', (args, _k, ctx) => {
    argCountOne('cached_property', args, ctx.loc);   // 呼べるかは、引いたときに確かめる（CPython と同じ）
    return new PyCachedProperty(args[0]);
  }),
  singledispatch: def('singledispatch', (args, _k, ctx) => {
    argCountOne('singledispatch', args, ctx.loc);
    return new PySingleDispatch(args[0]);
  }),
  singledispatchmethod: def('singledispatchmethod', (args, _k, ctx) => {
    argCountOne('singledispatchmethod', args, ctx.loc);
    if (args[0]?.__type__ === 'PyClassMethod' || args[0]?.__type__ === 'PyStaticMethod') {
      throw new PyError('NotImplemented', 'singledispatchmethod を classmethod・staticmethod に重ねる形はまだ対応していません', ctx.loc);
    }
    return new PySingleDispatchMethod(args[0]);
  }),
  total_ordering: def('total_ordering', totalOrdering),
  cmp_to_key: def('cmp_to_key', cmpToKey),
});
