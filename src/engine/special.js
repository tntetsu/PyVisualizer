/**
 * special.js — 自作のクラスの特殊メソッドのうち、値の変換・object の既定の動き・属性の取り出しに関わるもの（ADR-052）
 */
import { PyError, isInt, isBool, isFloat, typeName, str, repr, NOT_IMPLEMENTED } from './values.js';
import {
  isInstance, isClass, classLookup, callSpecial, makeInstance, makeException, isExceptionClass, isException, exceptionText, PyRaise, EXCEPTIONS,
} from './objects.js';

/** 特殊メソッド name を、自作のクラスのインスタンス v が持つか */
export const hasSpecial = (v, name) => isInstance(v) && classLookup(v.cls, name) !== undefined;

function returnedInt(v, name, loc) {
  const r = callSpecial(v, name);
  if (!(isInt(r) || isBool(r))) throw new PyError('TypeError', `${name} は整数を返さなければなりません（${typeName(r)} が返されました）`, loc);
  return isBool(r) ? (r ? 1 : 0) : r;
}

/** 添字・個数に使う値：__index__ があれば、その整数。なければ v のまま */
export const asIndex = (v, loc) => (hasSpecial(v, '__index__') ? returnedInt(v, '__index__', loc) : v);

/** int(v)：__int__・__index__・__trunc__ の順。どれもなければ undefined */
export function intFrom(v, loc) {
  const name = ['__int__', '__index__', '__trunc__'].find(n => hasSpecial(v, n));
  return name && returnedInt(v, name, loc);
}

/** float(v)・math の関数：__float__（小数を返す）・__index__ の順。どちらもなければ v のまま */
export function asFloat(v, loc) {
  if (!hasSpecial(v, '__float__')) return asIndex(v, loc);
  const r = callSpecial(v, '__float__');
  if (!isFloat(r)) throw new PyError('TypeError', `${typeName(v)}.__float__ は小数を返さなければなりません（${typeName(r)} が返されました）`, loc);
  return r;
}

/** AttributeError（派生クラス・raise で投げたものも）か */
export const isAttributeError = (e) => (e instanceof PyRaise ? e.exc.cls.mro.includes(EXCEPTIONS.AttributeError)
  : e instanceof PyError && e.pyType === 'AttributeError');

const objectMethod = (name, fn) => { fn.pyName = name; return fn; };

/**
 * object が持つ特殊メソッド（super().__init__()・super().__setattr__(…)・object.__new__(cls) など）。引数の最初は self（__new__・__init_subclass__ は cls）。
 * クラスの属性には入れない（特殊メソッドがあるかどうかで動きを変える所が、すべてのクラスで「ある」と見てしまうため）
 * @param {{setRaw: Function, delRaw: Function, getRaw: Function}} attr 特殊メソッドを通さない属性の読み書き（builtins.js）
 */
export const makeObjectMethods = ({ setRaw, delRaw, getRaw }) => ({
  __init__: objectMethod('object.__init__', ([, ...rest], kwargs, ctx) => {
    if (rest.length || Object.keys(kwargs).length) throw new PyError('TypeError', 'object.__init__() にはインスタンスのほかに引数を渡せません', ctx.loc);
    return null;
  }),
  __new__: objectMethod('object.__new__', ([cls, ...rest], kwargs, ctx) => {
    if (!isClass(cls)) throw new PyError('TypeError', `object.__new__() の最初の引数にはクラスを渡します（${typeName(cls)} が渡されました）`, ctx.loc);
    if (isExceptionClass(cls)) return makeException(cls, rest);
    if (rest.length || Object.keys(kwargs).length) throw new PyError('TypeError', 'object.__new__() にはクラスのほかに引数を渡せません', ctx.loc);
    return makeInstance(cls);
  }),
  __setattr__: objectMethod('object.__setattr__', ([self, name, value], _k, ctx) => { setRaw(self, name, value, ctx.loc); return null; }),
  __delattr__: objectMethod('object.__delattr__', ([self, name], _k, ctx) => { delRaw(self, name, ctx.loc); return null; }),
  __getattribute__: objectMethod('object.__getattribute__', ([self, name], _k, ctx) => getRaw(self, name, ctx.loc)),
  __init_subclass__: objectMethod('object.__init_subclass__', ([cls], kwargs, ctx) => {
    if (Object.keys(kwargs).length) throw new PyError('TypeError', `${cls.name}.__init_subclass__() はキーワード引数を受け取りません`, ctx.loc);
    return null;
  }),
  __eq__: objectMethod('object.__eq__', ([a, b]) => (a === b ? true : NOT_IMPLEMENTED)),
  __ne__: objectMethod('object.__ne__', ([a, b]) => { const r = callSpecial(a, '__eq__', [b]); return r === undefined ? (a === b ? false : NOT_IMPLEMENTED) : r === NOT_IMPLEMENTED ? r : !r; }),
  __str__: objectMethod('object.__str__', ([self]) => (isException(self) ? exceptionText(self, str, repr) : repr(self))),
});
