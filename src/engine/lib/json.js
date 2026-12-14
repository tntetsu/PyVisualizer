/**
 * lib/json.js — json（dumps・loads と JSONDecodeError。ADR-040）
 *
 * - loads は CPython の _json.c（C の scanner）と同じ手順で読む。読めないときの JSONDecodeError の文面と位置
 *   （"Expecting value: line 1 column 1 (char 0)" など）と、属性 msg・doc・pos・lineno・colno を CPython とそろえる
 * - dumps は CPython の json/encoder.py（_make_iterencode）と同じ手順で書く。indent・separators・sort_keys・
 *   ensure_ascii・skipkeys・allow_nan・check_circular・default を扱う
 * - JSON の値は Python の値そのもの（オブジェクトは dict、配列は list）。ビューでもふつうの dict・list として見える
 * - ファイルを使う dump・load と、cls= は NotImplemented（ファイルの読み書きは、ほかの言語と一緒に検討する）
 */
import {
  PyError, makeFloat, makeDict, makeTuple, dictSet, dictEntries, isInt, isBool, isFloat, isStr, isList, isTuple, isDict,
  normInt, typeName, floatRepr, pyCmp, mixinValue, truthy,
} from '../values.js';
import { PyClass, EXCEPTIONS, MODULE_EXCEPTIONS } from '../objects.js';

const def = (name, fn) => { fn.pyName = name; return fn; };

// ── 例外 ──────────────────────────────────────────────────────────────────────

export const JSONDecodeError = new PyClass('JSONDecodeError', [EXCEPTIONS.ValueError], {}, { builtin: true });
JSONDecodeError.moduleName = 'json.decoder';
MODULE_EXCEPTIONS.JSONDecodeError = JSONDecodeError;

/** CPython の msg ごとの日本語の説明 */
const DECODE_JA = {
  'Expecting value': '値がありません',
  "Expecting ',' delimiter": '「,」がありません',
  "Expecting ':' delimiter": '「:」がありません',
  'Expecting property name enclosed in double quotes': 'キー（" で囲んだ文字列）がありません',
  'Extra data': '値の後に余計な文字があります',
  'Unterminated string starting at': '文字列が閉じていません',
  'Invalid control character at': '文字列の中に制御文字があります',
  'Invalid \\escape': '使えない \\ のエスケープです',
  'Invalid \\uXXXX escape': '\\uXXXX のエスケープが正しくありません',
  'Unexpected UTF-8 BOM (decode using utf-8-sig)': '先頭に BOM があります',
};

/** JSONDecodeError（str(e) は「msg: line L column C (char P)」。属性は CPython と同じ） */
function decodeError(msg, doc, pos, loc) {
  const before = doc.slice(0, pos);
  const lineno = (before.match(/\n/g) ?? []).length + 1;
  const colno = pos - before.lastIndexOf('\n');
  const en = `${msg}: line ${lineno} column ${colno} (char ${pos})`;
  const err = new PyError('JSONDecodeError', `JSON として読めません：${DECODE_JA[msg]}（${en}）`, loc);
  err.pyAttrs = { msg, doc, pos, lineno, colno };
  return err;
}

// ── loads（CPython の _json.c の scanner と同じ手順） ─────────────────────────

const WS = ' \t\n\r';
const isWs = (c) => c !== undefined && WS.includes(c);
const isDigit = (c) => c !== undefined && c >= '0' && c <= '9';
const ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
/** 読み終わりの印（CPython の StopIteration(idx)：その位置に値がない） */
class NoValue { constructor(idx) { this.idx = idx; } }

function makeScanner(s, opts, ctx) {
  const loc = ctx.loc;
  const len = s.length;
  const skipWs = (i) => { while (isWs(s[i])) i++; return i; };
  const hex4 = (i) => (/^[0-9a-fA-F]{4}$/.test(s.slice(i, i + 4)) ? parseInt(s.slice(i, i + 4), 16) : -1);

  function scanString(end) {
    const begin = end - 1;
    let out = '';
    for (;;) {
      let next = end, c;
      for (; next < len; next++) {
        c = s[next];
        if (c === '"' || c === '\\') break;
        if (opts.strict && c <= '\x1f') throw decodeError('Invalid control character at', s, next, loc);
      }
      if (next >= len) throw decodeError('Unterminated string starting at', s, begin, loc);
      out += s.slice(end, next);
      next++;
      if (c === '"') return [out, next];
      if (next === len) throw decodeError('Unterminated string starting at', s, begin, loc);
      c = s[next];
      if (c !== 'u') {
        end = next + 1;
        if (!Object.prototype.hasOwnProperty.call(ESCAPES, c)) throw decodeError('Invalid \\escape', s, end - 2, loc);
        out += ESCAPES[c];
        continue;
      }
      next++;
      end = next + 4;
      if (end >= len) throw decodeError('Invalid \\uXXXX escape', s, next - 1, loc);
      let u = hex4(next);
      if (u < 0) throw decodeError('Invalid \\uXXXX escape', s, end - 5, loc);
      next = end;
      // 上位のサロゲートの後に \uXXXX が続けば、組にする（下位のサロゲートでなければ、そのまま残す）
      if (u >= 0xd800 && u <= 0xdbff && end + 6 < len && s[next] === '\\' && s[next + 1] === 'u') {
        end += 6;
        const u2 = hex4(next + 2);
        if (u2 < 0) throw decodeError('Invalid \\uXXXX escape', s, end - 5, loc);
        if (u2 >= 0xdc00 && u2 <= 0xdfff) out += String.fromCharCode(u, u2), u = -1;
        else end -= 6;
      }
      if (u >= 0) out += String.fromCharCode(u);
    }
  }

  function scanObject(idx) {
    const pairs = [];
    idx = skipWs(idx);
    if (s[idx] !== '}') {
      for (;;) {
        if (s[idx] !== '"') throw decodeError('Expecting property name enclosed in double quotes', s, idx, loc);
        let key;
        [key, idx] = scanString(idx + 1);
        idx = skipWs(idx);
        if (s[idx] !== ':') throw decodeError("Expecting ':' delimiter", s, idx, loc);
        idx = skipWs(idx + 1);
        let val;
        [val, idx] = scanOnceOrError(idx);
        pairs.push([key, val]);
        idx = skipWs(idx);
        if (s[idx] === '}') break;
        if (s[idx] !== ',') throw decodeError("Expecting ',' delimiter", s, idx, loc);
        idx = skipWs(idx + 1);
      }
    }
    idx++;
    if (opts.objectPairsHook !== null) return [ctx.call(opts.objectPairsHook, [pairs.map(p => makeTuple(p))]), idx];
    const d = makeDict();
    for (const [k, v] of pairs) dictSet(d, k, v, loc);   // 同じキーは後の値が残る
    return [opts.objectHook !== null ? ctx.call(opts.objectHook, [d]) : d, idx];
  }

  function scanArray(idx) {
    const items = [];
    idx = skipWs(idx);
    if (s[idx] !== ']') {
      for (;;) {
        let val;
        [val, idx] = scanOnceOrError(idx);
        items.push(val);
        idx = skipWs(idx);
        if (s[idx] === ']') break;
        if (s[idx] !== ',') throw decodeError("Expecting ',' delimiter", s, idx, loc);
        idx = skipWs(idx + 1);
      }
    }
    return [items, idx + 1];
  }

  function scanNumber(start) {
    let idx = start;
    if (s[idx] === '-') { idx++; if (idx >= len) throw new NoValue(start); }
    if (s[idx] >= '1' && s[idx] <= '9') { idx++; while (isDigit(s[idx])) idx++; }
    else if (s[idx] === '0') idx++;
    else throw new NoValue(start);
    let isFloatNum = false;
    if (s[idx] === '.' && isDigit(s[idx + 1])) { isFloatNum = true; idx += 2; while (isDigit(s[idx])) idx++; }
    if (s[idx] === 'e' || s[idx] === 'E') {
      const eStart = idx;
      idx++;
      if (s[idx] === '-' || s[idx] === '+') idx++;
      while (isDigit(s[idx])) idx++;
      if (isDigit(s[idx - 1])) isFloatNum = true; else idx = eStart;
    }
    const text = s.slice(start, idx);
    if (isFloatNum) return [opts.parseFloat !== null ? ctx.call(opts.parseFloat, [text]) : makeFloat(Number(text)), idx];
    return [opts.parseInt !== null ? ctx.call(opts.parseInt, [text]) : normInt(BigInt(text)), idx];
  }

  const constant = (name, v) => (opts.parseConstant !== null ? ctx.call(opts.parseConstant, [name]) : makeFloat(v));

  function scanOnce(idx) {
    if (idx >= len) throw new NoValue(idx);
    const c = s[idx];
    if (c === '"') return scanString(idx + 1);
    if (c === '{') return scanObject(idx + 1);
    if (c === '[') return scanArray(idx + 1);
    if (s.startsWith('null', idx)) return [null, idx + 4];
    if (s.startsWith('true', idx)) return [true, idx + 4];
    if (s.startsWith('false', idx)) return [false, idx + 5];
    if (s.startsWith('NaN', idx)) return [constant('NaN', NaN), idx + 3];
    if (s.startsWith('Infinity', idx)) return [constant('Infinity', Infinity), idx + 8];
    if (s.startsWith('-Infinity', idx)) return [constant('-Infinity', -Infinity), idx + 9];
    return scanNumber(idx);
  }

  function scanOnceOrError(idx) {
    try {
      return scanOnce(idx);
    } catch (e) {
      if (e instanceof NoValue) throw decodeError('Expecting value', s, e.idx, loc);
      throw e;
    }
  }

  return { scanOnceOrError, skipWs };
}

function hookOpt(kwargs, name) {
  const v = kwargs[name];
  return v === undefined || v === null ? null : v;
}

const LOADS_KW = ['cls', 'object_hook', 'parse_float', 'parse_int', 'parse_constant', 'object_pairs_hook', 'strict'];

function loads(args, kwargs, ctx) {
  const loc = ctx.loc;
  if (args.length === 0 && kwargs.s === undefined) throw new PyError('TypeError', "loads() に必要な位置引数 's' がありません", loc);
  if (args.length > 1) throw new PyError('TypeError', `loads() の位置引数は 1 個です（${args.length} 個渡されました）`, loc);
  for (const k of Object.keys(kwargs)) {
    if (k !== 's' && !LOADS_KW.includes(k)) throw new PyError('TypeError', `JSONDecoder.__init__() に ${k} という名前の引数はありません`, loc);
  }
  if (kwargs.cls !== undefined && kwargs.cls !== null) throw new PyError('NotImplemented', 'json.loads() の cls= の指定はまだ対応していません', loc);
  const s = mixinValue(args.length ? args[0] : kwargs.s);
  if (!isStr(s)) throw new PyError('TypeError', `json.loads() には文字列を渡します（${typeName(s)} が渡されました）`, loc);
  if (s.startsWith('﻿')) throw decodeError('Unexpected UTF-8 BOM (decode using utf-8-sig)', s, 0, loc);
  const opts = {
    objectHook: hookOpt(kwargs, 'object_hook'),
    objectPairsHook: hookOpt(kwargs, 'object_pairs_hook'),
    parseFloat: hookOpt(kwargs, 'parse_float'),
    parseInt: hookOpt(kwargs, 'parse_int'),
    parseConstant: hookOpt(kwargs, 'parse_constant'),
    strict: kwargs.strict === undefined ? true : truthy(kwargs.strict),
  };
  const { scanOnceOrError, skipWs } = makeScanner(s, opts, ctx);
  const [value, end0] = scanOnceOrError(skipWs(0));
  const end = skipWs(end0);
  if (end !== s.length) throw decodeError('Extra data', s, end, loc);
  return value;
}

// ── dumps（CPython の json/encoder.py の _make_iterencode と同じ手順） ─────────

const ESCAPE_DCT = { '\\': '\\\\', '"': '\\"', '\b': '\\b', '\f': '\\f', '\n': '\\n', '\r': '\\r', '\t': '\\t' };
const hex4 = (n) => `\\u${n.toString(16).padStart(4, '0')}`;

/** 文字列を JSON の文字列にする（ensure_ascii なら、空白〜~ の外を \uXXXX に。JS の文字列はサロゲートの組のまま） */
function encodeString(s, ensureAscii) {
  let out = '"';
  for (const ch of s.split('')) {
    const n = ch.charCodeAt(0);
    if (ESCAPE_DCT[ch] !== undefined) out += ESCAPE_DCT[ch];
    else if (n < 0x20 || (ensureAscii && n > 0x7e)) out += hex4(n);
    else out += ch;
  }
  return out + '"';
}

const DUMPS_KW = ['skipkeys', 'ensure_ascii', 'check_circular', 'allow_nan', 'cls', 'indent', 'separators', 'default', 'sort_keys'];

function dumps(args, kwargs, ctx) {
  const loc = ctx.loc;
  if (args.length === 0 && kwargs.obj === undefined) throw new PyError('TypeError', "dumps() に必要な位置引数 'obj' がありません", loc);
  if (args.length > 1) throw new PyError('TypeError', `dumps() の位置引数は 1 個です（${args.length} 個渡されました）`, loc);
  for (const k of Object.keys(kwargs)) {
    if (k !== 'obj' && !DUMPS_KW.includes(k)) throw new PyError('TypeError', `JSONEncoder.__init__() に ${k} という名前の引数はありません`, loc);
  }
  if (kwargs.cls !== undefined && kwargs.cls !== null) throw new PyError('NotImplemented', 'json.dumps() の cls= の指定はまだ対応していません', loc);
  const flag = (name, dflt) => (kwargs[name] === undefined ? dflt : truthy(kwargs[name]));
  const skipkeys = flag('skipkeys', false), ensureAscii = flag('ensure_ascii', true);
  const checkCircular = flag('check_circular', true), allowNan = flag('allow_nan', true), sortKeys = flag('sort_keys', false);
  const dflt = hookOpt(kwargs, 'default');

  let indent = kwargs.indent ?? null;
  if (indent !== null && !isStr(indent)) {
    if (!(isInt(indent) || isBool(indent))) throw new PyError('TypeError', `json.dumps() の indent には整数か文字列を渡します（${typeName(indent)} が渡されました）`, loc);
    indent = ' '.repeat(Math.max(0, Number(isBool(indent) ? +indent : indent)));
  }
  let itemSep = ', ', keySep = ': ';
  if (indent !== null) itemSep = ',';
  const seps = kwargs.separators ?? null;
  if (seps !== null) {
    if (!(isTuple(seps) || isList(seps)) || seps.length !== 2 || !isStr(seps[0]) || !isStr(seps[1])) {
      throw new PyError('TypeError', 'json.dumps() の separators には (項目の区切り, キーの区切り) の 2 つの文字列を渡します', loc);
    }
    [itemSep, keySep] = seps;
  }

  const markers = new Set();
  const floatStr = (v) => {
    const x = v.v;
    if (Number.isFinite(x)) return floatRepr(x);
    const text = Number.isNaN(x) ? 'NaN' : x > 0 ? 'Infinity' : '-Infinity';
    if (!allowNan) throw new PyError('ValueError', `allow_nan=False のときは ${floatRepr(x)} を JSON にできません`, loc);
    return text;
  };
  const enter = (o) => {
    if (!checkCircular) return;
    if (markers.has(o)) throw new PyError('ValueError', 'JSON にする値が自分自身を含んでいます', loc);
    markers.add(o);
  };
  const leave = (o) => { if (checkCircular) markers.delete(o); };

  function encode(o0, level) {
    const o = mixinValue(o0);   // IntEnum・StrEnum のメンバーは値（CPython でも int・str として書く）
    if (isStr(o)) return encodeString(o, ensureAscii);
    if (o === null) return 'null';
    if (o === true) return 'true';
    if (o === false) return 'false';
    if (isInt(o)) return String(o);
    if (isFloat(o)) return floatStr(o);
    if (isList(o) || isTuple(o)) return encodeList(o, level);
    if (isDict(o)) return encodeDict(o, level);
    if (dflt === null) throw new PyError('TypeError', `${typeName(o)} の値は JSON にできません`, loc);
    enter(o0);
    const r = encode(ctx.call(dflt, [o0]), level);
    leave(o0);
    return r;
  }

  function encodeList(lst, level) {
    if (lst.length === 0) return '[]';
    enter(lst);
    let buf = '[', sep = itemSep, close = ']';
    if (indent !== null) {
      const nl = '\n' + indent.repeat(level + 1);
      buf += nl; sep = itemSep + nl; close = '\n' + indent.repeat(level) + ']';
    }
    buf += [...lst].map(v => encode(v, level + 1)).join(sep);
    leave(lst);
    return buf + close;
  }

  function encodeDict(d, level) {
    let items = dictEntries(d);
    if (items.length === 0) return '{}';
    enter(d);
    if (sortKeys) items = [...items].sort((a, b) => pyCmp(a[0], b[0], '<', loc));
    let buf = '{', sep = itemSep, close = '}';
    if (indent !== null) {
      const nl = '\n' + indent.repeat(level + 1);
      buf += nl; sep = itemSep + nl; close = '\n' + indent.repeat(level) + '}';
    }
    const parts = [];
    for (const [k0, v] of items) {
      const k = mixinValue(k0);
      let key;
      if (isStr(k)) key = k;
      else if (isFloat(k)) key = floatStr(k);
      else if (k === true) key = 'true';
      else if (k === false) key = 'false';
      else if (k === null) key = 'null';
      else if (isInt(k)) key = String(k);
      else if (skipkeys) continue;
      else throw new PyError('TypeError', `JSON のキーにできるのは str・int・float・bool・None です（${typeName(k)} が渡されました）`, loc);
      parts.push(encodeString(key, ensureAscii) + keySep + encode(v, level + 1));
    }
    buf += parts.join(sep);
    leave(d);
    return buf + close;
  }

  return encode(args.length ? args[0] : kwargs.obj, 0);
}

export function makeJsonModule() {
  return {
    dumps: def('dumps', dumps),
    loads: def('loads', loads),
    JSONDecodeError,
    dump: def('dump', (_a, _k, ctx) => { throw new PyError('NotImplemented', 'json.dump() はファイルを使うので、まだ対応していません（json.dumps() で文字列にできます）', ctx.loc); }),
    load: def('load', (_a, _k, ctx) => { throw new PyError('NotImplemented', 'json.load() はファイルを使うので、まだ対応していません（json.loads() で文字列から読めます）', ctx.loc); }),
  };
}
