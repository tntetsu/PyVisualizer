/**
 * text.js — 文字列の切り分け・検索（str.split・rsplit・splitlines・replace・find など）の計算の部分（ADR-049）
 *
 * 引数の検査（型・空の区切り）は builtins.js が済ませ、ここは JS の文字列と数だけを扱う。
 * 結果は CPython と同じ（tests/cases/semantics_split_maxsplit.py・semantics_builtin_arguments.py）。
 */

/** Python の空白（str.isspace）。JS の \s とは少し違う（\x1c〜\x1f・\x85 を含み、\ufeff を含まない） */
const isSpace = (ch) => /[\t-\r\x1c-\x20\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/.test(ch);

/** s.split(sep, max)。sep が null なら空白のまとまりで分ける。max は分ける回数の上限（Infinity なら制限なし） */
export function splitText(s, sep, max) {
  const out = [];
  let i = 0;
  if (sep !== null) {
    for (let j; out.length < max && (j = s.indexOf(sep, i)) >= 0; i = j + sep.length) out.push(s.slice(i, j));
    return [...out, s.slice(i)];
  }
  for (;;) {
    while (i < s.length && isSpace(s[i])) i++;
    if (i === s.length) return out;
    if (out.length >= max) return [...out, s.slice(i)];   // 残りは後ろの空白も付いたまま
    const from = i;
    while (i < s.length && !isSpace(s[i])) i++;
    out.push(s.slice(from, i));
  }
}

/** s.rsplit(sep, max)：右から分ける（回数の制限がなければ、区切りの重なりがない限り split と同じ） */
export function rsplitText(s, sep, max) {
  const out = [];   // 右から順に入れ、最後に逆にする
  let end = s.length;
  if (sep !== null) {
    while (out.length < max && end >= sep.length) {
      const j = s.lastIndexOf(sep, end - sep.length);
      if (j < 0) break;
      out.push(s.slice(j + sep.length, end));
      end = j;
    }
    return [...out, s.slice(0, end)].reverse();
  }
  for (;;) {
    while (end > 0 && isSpace(s[end - 1])) end--;
    if (end === 0) return out.reverse();
    if (out.length >= max) return [...out, s.slice(0, end)].reverse();   // 残りは前の空白も付いたまま
    const to = end;
    while (end > 0 && !isSpace(s[end - 1])) end--;
    out.push(s.slice(end, to));
  }
}

/** s.splitlines(keepends) */
export function splitLines(s, keepends) {
  const out = [];
  let from = 0;
  for (const m of s.matchAll(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/g)) {
    const to = m.index + m[0].length;
    out.push(s.slice(from, keepends ? to : m.index));
    from = to;
  }
  if (from < s.length) out.push(s.slice(from));
  return out;
}

/** s.replace(a, b, count)。count が負なら全部。a が空なら文字の間（と前後）に b を入れる */
export function replaceText(s, a, b, count) {
  const max = count < 0 ? Infinity : count;
  if (a !== '') return splitText(s, a, max).join(b);
  let out = '', n = 0;
  for (const ch of s) { if (n < max) { out += b; n++; } out += ch; }
  return n < max ? out + b : out;
}

/** 探す範囲 [始まり, 終わり]（負の位置は後ろから。CPython の ADJUST_INDICES）。始まりは長さを超えたまま返す（空の文字列も見つからない） */
export function sliceBounds(n, start, stop) {
  const from = start === null ? 0 : start < 0 ? Math.max(0, start + n) : start;
  const to = stop === null || stop > n ? n : stop < 0 ? Math.max(0, stop + n) : stop;
  return [from, to];
}

export function findText(s, x, from, to) {
  if (to - from < x.length) return -1;
  const i = s.indexOf(x, from);
  return i >= 0 && i + x.length <= to ? i : -1;
}

export function rfindText(s, x, from, to) {
  if (to - from < x.length) return -1;
  const i = s.lastIndexOf(x, to - x.length);
  return i >= from ? i : -1;
}

/** 重ならずに現れる回数（空の文字列は、文字の間と前後の数） */
export function countText(s, x, from, to) {
  if (x === '') return Math.max(0, to - from + 1);
  let n = 0;
  for (let i = from; (i = findText(s, x, i, to)) >= 0; i += x.length) n++;
  return n;
}

/** 範囲の始まり（atEnd なら終わり）が x か */
export const matchAt = (s, x, from, to, atEnd) => from <= to && (atEnd ? s.slice(from, to).endsWith(x) : s.slice(from, to).startsWith(x));

// ── 大文字・小文字の変換（title・capitalize・swapcase）。CPython の決まりの写し（台帳 XR-081） ──────────

// 「単語の先頭の形」（titlecase）が大文字と違う文字の表：元の文字 1 つ＋先頭の形（ǆ → ǅ、ß → Ss、ﬁ → Fi）。
// CPython 3.12 で、chr(cp).title() != chr(cp).upper() の文字を全部並べたもの
const TITLE_TABLE = new Map('ßSs Ǆǅ ǅǅ ǆǅ Ǉǈ ǈǈ ǉǈ Ǌǋ ǋǋ ǌǋ Ǳǲ ǲǲ ǳǲ ևԵւ აა ბბ გგ დდ ეე ვვ ზზ თთ იი კკ ლლ მმ ნნ ოო პპ ჟჟ რრ სს ტტ უუ ფფ ქქ ღღ ყყ შშ ჩჩ ცც ძძ წწ ჭჭ ხხ ჯჯ ჰჰ ჱჱ ჲჲ ჳჳ ჴჴ ჵჵ ჶჶ ჷჷ ჸჸ ჹჹ ჺჺ ჽჽ ჾჾ ჿჿ ᾀᾈ ᾁᾉ ᾂᾊ ᾃᾋ ᾄᾌ ᾅᾍ ᾆᾎ ᾇᾏ ᾈᾈ ᾉᾉ ᾊᾊ ᾋᾋ ᾌᾌ ᾍᾍ ᾎᾎ ᾏᾏ ᾐᾘ ᾑᾙ ᾒᾚ ᾓᾛ ᾔᾜ ᾕᾝ ᾖᾞ ᾗᾟ ᾘᾘ ᾙᾙ ᾚᾚ ᾛᾛ ᾜᾜ ᾝᾝ ᾞᾞ ᾟᾟ ᾠᾨ ᾡᾩ ᾢᾪ ᾣᾫ ᾤᾬ ᾥᾭ ᾦᾮ ᾧᾯ ᾨᾨ ᾩᾩ ᾪᾪ ᾫᾫ ᾬᾬ ᾭᾭ ᾮᾮ ᾯᾯ ᾲᾺͅ ᾳᾼ ᾴΆͅ ᾷᾼ͂ ᾼᾼ ῂῊͅ ῃῌ ῄΉͅ ῇῌ͂ ῌῌ ῲῺͅ ῳῼ ῴΏͅ ῷῼ͂ ῼῼ ﬀFf ﬁFi ﬂFl ﬃFfi ﬄFfl ﬅSt ﬆSt ﬓՄն ﬔՄե ﬕՄի ﬖՎն ﬗՄխ'.split(' ').map((e) => { const [c, ...t] = [...e]; return [c, t.join('')]; }));
const CASED = /\p{Cased}/u, CASE_IGNORABLE = /\p{Case_Ignorable}/u;
const titleChar = (c) => TITLE_TABLE.get(c) ?? c.toUpperCase();

/** i 番目の文字の小文字。Σ は、語の終わりなら ς（CPython の handle_capital_sigma と同じ決まり） */
function lowerAt(cs, i) {
  if (cs[i] !== 'Σ') return cs[i].toLowerCase();
  let j = i - 1;
  while (j >= 0 && CASE_IGNORABLE.test(cs[j])) j--;
  if (j < 0 || !CASED.test(cs[j])) return 'σ';
  j = i + 1;
  while (j < cs.length && CASE_IGNORABLE.test(cs[j])) j++;
  return j === cs.length || !CASED.test(cs[j]) ? 'ς' : 'σ';
}

/** str.title()：大文字・小文字のある文字の直後は小文字、それ以外の後（語の先頭）は先頭の形（o’hare → O’Hare） */
export function titleText(s) {
  const cs = [...s];
  let prevCased = false;
  return cs.map((c, i) => {
    const r = prevCased ? lowerAt(cs, i) : titleChar(c);
    prevCased = CASED.test(c);
    return r;
  }).join('');
}

/** str.capitalize()：最初の文字は先頭の形、残りは小文字 */
export function capitalizeText(s) {
  const cs = [...s];
  return cs.map((c, i) => (i === 0 ? titleChar(c) : lowerAt(cs, i))).join('');
}

/** str.swapcase()：大文字は小文字に、小文字は大文字に。どちらでもない文字（ǅ など）はそのまま */
export function swapCaseText(s) {
  const cs = [...s];
  return cs.map((c, i) => (/\p{Uppercase}/u.test(c) ? lowerAt(cs, i) : /\p{Lowercase}/u.test(c) ? c.toUpperCase() : c)).join('');
}
