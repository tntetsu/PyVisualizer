/**
 * parse.js — Python ソース → AST（Phase 0 スパイク）
 *
 * Lezer（@lezer/python）の構文木を、JSInterpreter と同じ流儀の AST（type 付きプレーンオブジェクト）に変換する。
 * 意味が同じ構文は ESTree（JS）のノード型名を使い、Python 固有の構文には新しい型を足す
 * （docs/development-plan.md 2.1 節）。
 *
 * 位置情報は JSInterpreter に合わせる：loc = {line(1始まり), column(1始まり)}、
 * end = {line, column(0始まりの終端の直後 = 1始まりの最終文字)}。
 *
 * Lezer はインデントの誤り（余計なインデント・字下げの不一致・タブ混在）を検出しないため、
 * checkIndentation() で先に検査する（docs/phase0-report.md）。
 */
import { parser } from '@lezer/python';

export class PySyntaxError extends Error {
  constructor(message, line, column) {
    super(`構文エラー（${line}行目）: ${message}`);
    this.name   = 'SyntaxError';
    this.pyType = 'SyntaxError';
    this.body   = message;
    this.line   = line;
    this.column = column;
    this.loc    = { line, column };
  }
}

/**
 * 書き方は正しいが、まだ対応していない構文。「構文エラー」とは表示せず、種類は実行時の未対応と同じ NotImplemented にする（ADR-051）。
 * 実行を始める前に止まるのは構文エラーと同じなので、name は 'SyntaxError' のまま（画面が、実行できなかったプログラムと見分けるのに使う）
 */
export class PyUnsupportedError extends PySyntaxError {
  constructor(what, line, column) {
    super(`${what} はまだ対応していません`, line, column);
    this.message = `NotImplemented: ${this.body}（${line}行目）`;
    this.pyType  = 'NotImplemented';
  }
}

// ── 位置 ──────────────────────────────────────────────────────────────────────

function makePosMapper(src) {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') starts.push(i + 1);
  const lineOf = (off) => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= off) lo = mid; else hi = mid - 1;
    }
    return lo;
  };
  return {
    loc(off) { const l = lineOf(off); return { line: l + 1, column: off - starts[l] + 1 }; },
    end(off) { const l = lineOf(Math.max(0, off - 1)); return { line: l + 1, column: off - starts[l] }; },
  };
}

// ── インデントの検査（Lezer が見逃す誤り） ──────────────────────────────────

/**
 * 論理行の先頭のインデントを検査する。括弧の中・三重引用符の文字列の中・行継続（\）の行は対象外。
 * 深さは CPython と同じく 2 通りに数える：col はタブを次の 8 の倍数の桁まで、alt はタブを 1 桁とする。2 つの数え方で深い・浅いが
 * 食い違う行だけが「タブと空白の混在」（TabError）。ブロックごとに字下げがタブか空白でそろっていれば、混在ではない（台帳 XR-068）
 * @throws {PySyntaxError}
 */
export function checkIndentation(src) {
  const lines = src.split('\n');
  const stack = [{ col: 0, alt: 0 }];
  let depth = 0;            // 括弧の深さ
  let tripleQuote = null;   // 三重引用符の文字列の中なら その引用符
  let continued = false;    // 前の行が \ で終わった
  let prevEndsColon = false;
  let prevHeaderNoColon = 0; // 直前の論理行が「:」のない if/while/def… の行ならその行番号
  const mixed = (lineNo) => new PySyntaxError('インデントにタブと空白が混ざっています（どちらかに統一してください）', lineNo, 1);
  let logical = '';         // 今の論理行（括弧の中・行継続で複数の行にまたがるときは、つないだもの）

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const lineNo = li + 1;
    const logicalStart = depth === 0 && !tripleQuote && !continued;
    const trimmed = line.trim();
    if (logicalStart) logical = '';
    if (!tripleQuote) logical += (logical ? '\n' : '') + trimmed;

    if (logicalStart && trimmed !== '' && !trimmed.startsWith('#')) {
      const { col, alt } = indentWidth(line);
      const top = stack[stack.length - 1];
      // 字句の検査（CPython の tokenizer と同じ順）：混在と、外側のどの行ともそろわない字下げ
      if (col === top.col ? alt !== top.alt : col > top.col && alt <= top.alt) throw mixed(lineNo);
      if (col < top.col) {
        while (stack[stack.length - 1].col > col) stack.pop();
        const outer = stack[stack.length - 1];
        if (outer.col !== col) throw new PySyntaxError('インデントの深さが、外側のどの行ともそろっていません', lineNo, 1);
        if (outer.alt !== alt) throw mixed(lineNo);
      }
      if (prevEndsColon) {
        if (col <= top.col) throw new PySyntaxError('「:」の次の行はインデント（字下げ）が必要です', lineNo, 1);
        stack.push({ col, alt });
      } else if (col > top.col) {
        if (prevHeaderNoColon) throw new PySyntaxError('行末に「:」がありません', prevHeaderNoColon, 1);
        throw new PySyntaxError('予期しないインデントがあります（前の行と同じ深さにそろえてください）', lineNo, 1);
      }
    }

    // この行を走査して、括弧の深さ・文字列・行末の状態を更新する
    let lastSignificant = '';
    let code = line;   // コメントを除いた部分（文字列の中の # はコメントではない）
    let i = 0;
    while (i < line.length) {
      const c = line[i];
      if (tripleQuote) {
        if (line.startsWith(tripleQuote, i)) { i += 3; tripleQuote = null; lastSignificant = '"'; continue; }
        if (c === '\\') { i += 2; continue; }
        i++; continue;
      }
      if (c === '#') { code = line.slice(0, i); break; }
      if (c === '"' || c === "'") {
        if (line.startsWith(c.repeat(3), i)) { tripleQuote = c.repeat(3); i += 3; continue; }
        // 1 行の文字列：閉じる引用符まで読み飛ばす（閉じていなければ行末まで。Lezer がエラーにする）
        i++;
        while (i < line.length && line[i] !== c) { if (line[i] === '\\') i++; i++; }
        i++; lastSignificant = c; continue;
      }
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) depth = Math.max(0, depth - 1);
      if (!/\s/.test(c)) lastSignificant = c;
      i++;
    }
    continued = !tripleQuote && /\\\s*$/.test(code);
    if (trimmed !== '' && !trimmed.startsWith('#') && depth === 0 && !tripleQuote && !continued) {
      // 「if x: pass」のように 1 行で本体まで書いた場合は行末が「:」でないので、次の行に字下げを求めない
      // 見出しかどうかは論理行の最初の行で見る（for x in [1,\n 2]: のように括弧で次の行に続くとき）
      prevEndsColon = lastSignificant === ':' && (HEADER_RE.test(logical) || SOFT_HEADER_RE.test(logical));
      prevHeaderNoColon = HEADER_RE.test(logical) && !/:/.test(stripStringsAndComments(logical)) ? lineNo : 0;
    }
  }
}

/** 行の字下げの深さ（col：タブを 8 の倍数の桁まで、alt：タブを 1 桁と数える） */
function indentWidth(line) {
  let col = 0, alt = 0;
  for (const ch of line) {
    if (ch === ' ') { col++; alt++; } else if (ch === '\t') { col = (Math.floor(col / 8) + 1) * 8; alt++; } else break;
  }
  return { col, alt };
}

function stripStringsAndComments(s) {
  return s.replace(/("([^"\\]|\\.)*"|'([^'\\]|\\.)*')/g, '""').replace(/#.*$/gm, '');
}

// ── 構文エラーの説明（Lezer のエラーノード → 初学者向けの日本語） ─────────────

const HEADER_RE = /^\s*(if|elif|else|while|for|def|class|try|except|finally|with|async)\b/;
/** match・case はソフトキーワード（変数名にも使える）なので、行末が「:」のときだけ見出しの行とみなす（ADR-012） */
const SOFT_HEADER_RE = /^\s*(match|case)\b/;

/** 文字列の中身とコメントを除いた行の並びと、閉じていない引用符の行（なければ 0）。三重引用符・行をまたぐ文字列も対応を取る */
function blankStrings(src) {
  const code = [''];
  let quote = null, start = 0, openQuote = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\n') {
      if (quote?.length === 1) { openQuote ||= start; quote = null; }   // 1 行の文字列は行末まで
      code.push('');
    } else if (quote) {
      if (c === '\\') { i++; if (src[i] === '\n') code.push(''); } else if (src.startsWith(quote, i)) { i += quote.length - 1; quote = null; }
    } else if (c === '#') {
      while (i + 1 < src.length && src[i + 1] !== '\n') i++;
    } else if (c === '"' || c === "'") {
      quote = src.startsWith(c.repeat(3), i) ? c.repeat(3) : c;
      start = code.length;
      i += quote.length - 1;
    } else code[code.length - 1] += c;
  }
  return { code, openQuote: openQuote || (quote ? start : 0) };
}

function explainSyntaxError(src, errFrom) {
  const pm = makePosMapper(src);
  const { line } = pm.loc(errFrom);
  const lines = src.split('\n');
  // エラー位置が行頭（直前の行の続きを待っていた）なら、直前の空でない行も見る
  const candidates = [line, line - 1].filter(l => l >= 1 && lines[l - 1].trim() !== '');
  for (const l of candidates) {
    const text = stripStringsAndComments(lines[l - 1]);
    if (/^\s*(else|elif)\b/.test(text) && l === line) {
      // 直前の同じ深さに if がないか、前の行で失敗していないか
      const indent = text.match(/^\s*/)[0].length;
      let k = l - 2;
      while (k >= 0 && (lines[k].trim() === '' || lines[k].match(/^\s*/)[0].length > indent)) k--;
      if (k < 0 || !/^\s*(if|elif|for|while|try|except)\b/.test(lines[k])) {
        return [`対応する if がない ${text.trim().split(/\b/)[0]} があります`, l];
      }
    }
    if (/^\s*(if|elif|while)\b[^=!<>]*[^=!<>]=[^=]/.test(text)) {
      return ['条件で等しいかを調べるときは「=」ではなく「==」を使います', l];
    }
    // with f() as (a, b):（読み取りの部品がこの形を扱わない。書き方は正しいので、書き間違いとは言わない。ADR-051）
    if (/^\s*(async\s+)?with\b.*\bas\s*[([]/.test(text)) throw new PyUnsupportedError('with の as に ( ) で複数の名前を書く形', l, 1);
    if (HEADER_RE.test(text) && /\{\s*$/.test(text)) {
      return ['Python ではブロックを { } ではなく「:」とインデントで表します', l];
    }
    if (HEADER_RE.test(text) && !/:\s*$/.test(text) && !/:\s*\S/.test(text)) {
      return ['行末に「:」がありません', l];
    }
  }
  // 引用符・括弧の閉じ忘れ
  const { code, openQuote } = blankStrings(src);
  if (openQuote) return ['文字列の引用符が閉じていません', openQuote];
  let depth = 0, openLine = 0;
  for (let l = 1; l <= lines.length; l++) {
    for (const c of code[l - 1]) {
      if ('([{'.includes(c)) { if (depth === 0) openLine = l; depth++; }
      else if (')]}'.includes(c)) depth--;
    }
    if (depth < 0) return ['閉じ括弧が多すぎます', l];
  }
  if (depth > 0) return ['括弧が閉じていません', openLine];
  return ['書き方に誤りがあります', line];
}

// ── 文字列リテラル ──────────────────────────────────────────────────────────

const SIMPLE_ESCAPES = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"', a: '\x07', b: '\b', f: '\f', v: '\v', '\n': '' };

function splitStringLiteral(raw) {
  const m = raw.match(/^([a-zA-Z]*)('''|"""|'|")/);
  const prefix = m[1].toLowerCase();
  const q = m[2];
  const body = raw.slice(m[0].length, raw.length - q.length);
  return { prefix, q, body, bodyOffset: m[0].length };
}

/** 文字列リテラルが、始まりと同じ引用符で閉じているか */
function isClosed(raw) {
  const [start, , q] = raw.match(/^([a-zA-Z]*)('''|"""|'|")/);
  return raw.length >= start.length + q.length && raw.endsWith(q);
}

function unescape(body, isRaw) {
  if (isRaw) return body;
  // \ooo（8 進で 1〜3 桁）・\xhh・\uXXXX・\UXXXXXXXX（CPython と同じ。\U は ADR-040 で足した）
  return body.replace(/\\([0-7]{1,3}|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|[\s\S])/g, (all, e) => {
    if (/^[0-7]/.test(e)) return String.fromCharCode(parseInt(e, 8));
    if (e[0] === 'x' || (e[0] === 'u' && e.length === 5)) return String.fromCharCode(parseInt(e.slice(1), 16));
    if (e[0] === 'U' && e.length === 9 && parseInt(e.slice(1), 16) <= 0x10ffff) return String.fromCodePoint(parseInt(e.slice(1), 16));
    return e in SIMPLE_ESCAPES ? SIMPLE_ESCAPES[e] : all;
  });
}

// ── 変換本体 ──────────────────────────────────────────────────────────────────

const COMPARE_OPS = new Set(['<', '>', '<=', '>=', '==', '!=', 'in', 'not in', 'is', 'is not']);

/** 文（と Program・except 節）のノード型。end を付けない（ADR-008） */
const STATEMENT_TYPES = new Set([
  'Program', 'BlockStatement', 'ExpressionStatement', 'IfStatement', 'WhileStatement', 'ForOfStatement',
  'FunctionDeclaration', 'ClassDeclaration', 'ReturnStatement', 'EmptyStatement', 'BreakStatement',
  'ContinueStatement', 'GlobalStatement', 'TryStatement', 'ExceptHandler', 'ImportStatement',
  'ImportFromStatement', 'RaiseStatement', 'DeleteStatement', 'AssertStatement',
  'WithStatement', 'DecoratedStatement', 'MatchStatement', 'MatchCase',
]);

/**
 * Lezer で構文木を作る。@lezer/python は、小数点で終わる小数（90.・1.e5）を「整数 90 の属性」と読み、名前がなければ誤りにする。
 * そこで、10 進の整数のすぐ後ろの「.」を数字の 0 に置き換えた文字列（長さは同じ）を読ませ直す。位置は変わらないので、
 * 数の文字列は元のソースから取り出せる（台帳 XR-068）。文字列・コメントの中は、数のノードにならないので変わらない
 *
 * f 文字列の書式指定が「=」で始まる形（f"{n:=05d}"）も、「:=」（代入式）と読んで誤りにする。かっこの外の「:=」は
 * 書式指定の始まりなので（CPython の決まり）、「=」を空白に置き換えて読ませ直す（書式指定の文字列は元のソースから取り出す。台帳 XR-081）
 */
function parseTree(src) {
  let chars = null, tree = parser.parse(src);
  // 読ませ直すと、誤りに隠れていた次の所が見つかることがあるので、見つからなくなるまで繰り返す
  for (;;) {
    const fixes = [];
    tree.iterate({ enter: n => {
      if (n.name === 'Number' && src[n.to] === '.' && src[n.to + 1] !== '_' && /^\d[\d_]*$/.test(src.slice(n.from, n.to))) fixes.push([n.to, '0']);
      if (n.name === 'FormatReplacement' && src[n.to - 1] !== '}' && src[n.to] === ':' && src[n.to + 1] === '=') fixes.push([n.to + 1, ' ']);
    } });
    const fresh = fixes.filter(([i, c]) => (chars ?? src)[i] !== c);
    if (!fresh.length) return tree;
    chars ??= src.split('');
    for (const [i, c] of fresh) chars[i] = c;
    tree = parser.parse(chars.join(''));
  }
}

/**
 * @param {string} src
 * @returns {object} Program ノード
 * @throws {PySyntaxError}
 */
export function parse(src) {
  checkIndentation(src);
  const tree = parseTree(src);
  let firstErr = null, openString = null;
  tree.iterate({ enter: n => {
    // Lezer は「case str():」「case []:」の空の中身に幅 0 のエラーノードを作る（書き方は正しい）ので、誤りとみなさない（ADR-012）
    if (n.type.isError && n.from === n.to && n.node.parent?.name === 'LiteralPattern') return;
    // 値のない yield（x = yield）も、幅 0 のエラーノードを中身に作る（ADR-018）。文の yield（yield だけの行）も同じ
    if (n.type.isError && n.from === n.to && n.node.parent?.name === 'YieldExpression') return;
    if (n.type.isError && n.from === n.to && n.node.parent?.name === 'YieldStatement' && src.slice(n.node.parent.from, n.node.parent.to) === 'yield') return;
    if (n.type.isError && !firstErr) firstErr = n.from;
    // Lezer は、行末までに閉じない 1 行の文字列も文字列として読むことがある（s = 'abc）
    if (openString === null && (n.name === 'String' || n.name === 'FormatString') && !isClosed(src.slice(n.from, n.to))) openString = n.from;
  } });
  if (firstErr !== null) {
    const [msg, line] = explainSyntaxError(src, firstErr);
    throw new PySyntaxError(msg, line, 1);
  }
  const pm = makePosMapper(src);
  if (openString !== null) throw new PySyntaxError('文字列の引用符が閉じていません', pm.loc(openString).line, 1);
  const text = (n) => src.slice(n.from, n.to);
  const kids = (n) => {
    const out = [];
    for (let c = n.firstChild; c; c = c.nextSibling) if (c.name !== 'Comment') out.push(c);
    return out;
  };
  // end（式の終わりの位置）は式にだけ付ける。JS のパーサーと同じく、文には付けない。
  // コード表示は end のあるイベントの範囲をオレンジ（評価中の式）にするため、文にも付けると
  // 実行した直後（Program）や if・for・def に止まったときに、ブロック全体がオレンジになる（ADR-008）
  const mk = (type, from, to, props) => ({ type, ...props, loc: pm.loc(from), end: STATEMENT_TYPES.has(type) ? null : pm.end(to), range: [from, to] });
  const unsupported = (what, n) => { const p = pm.loc(n.from); throw new PyUnsupportedError(what, p.line, p.column); };
  const isTok = (n, ...names) => names.includes(n.name);

  /**
   * not（from の位置から）を arg に付ける。@lezer/python は not を and・or より弱く読む（not a and b を not (a and b) にする）が、
   * Python では not のほうが強い（(not a) and b）。かっこのない and・or なら、not をその左端の項へ押し下げる
   * （not a and b or c → ((not a) and b) or c。tests/precedence.test.js が見つけた）
   */
  function notOf(from, arg) {
    if (arg.type === 'LogicalExpression' && !arg.parenthesized) {
      return mk('LogicalExpression', from, arg.range[1], { operator: arg.operator, left: notOf(from, arg.left), right: arg.right });
    }
    return mk('UnaryExpression', from, arg.range[1], { operator: 'not', prefix: true, argument: arg });
  }

  /** パターンの中のドット付きの名前（AttributePattern：Color.RED）→ MemberExpression の連なり */
  function dottedName(n) {
    const ks = kids(n).filter(k => !isTok(k, '.'));
    let e = mk('Identifier', ks[0].from, ks[0].to, { name: text(ks[0]) });
    for (const k of ks.slice(1)) {
      e = mk('MemberExpression', n.from, k.to, { object: e, computed: false, optional: false, property: mk('Identifier', k.from, k.to, { name: text(k) }) });
    }
    return e;
  }

  /** トークン（, や =）で子ノードを区切る */
  function splitBy(nodes, sepNames) {
    const groups = [[]];
    for (const c of nodes) {
      if (sepNames.includes(c.name)) groups.push([]);
      else groups[groups.length - 1].push(c);
    }
    return groups;
  }

  /** yield 値・yield from 反復できる物（ADR-018）。値のない yield は argument が null */
  function yieldOf(n, c) {
    const rest = c.filter(k => !isTok(k, 'yield') && !k.type.isError);
    const delegate = rest.length > 0 && isTok(rest[0], 'from');
    const args = delegate ? rest.slice(1) : rest;
    return mk('YieldExpression', n.from, n.to, { argument: args.length ? exprList(args) : null, delegate });
  }

  /** 「a, b」のようにカンマで並んだ式の並び → 1 個なら式、複数（または末尾カンマ）ならタプル */
  function exprList(nodes) {
    const groups = splitBy(nodes, [',']);
    const hasComma = groups.length > 1;
    const items = groups.filter(g => g.length > 0).map(element);
    if (!hasComma) return items[0];
    return mk('TupleExpression', nodes[0].from, nodes[nodes.length - 1].to, { elements: items });
  }

  /** 並び（タプル・リスト・集合）の 1 要素。「*xs」は SpreadElement（代入先では残りをまとめて受け取る。ADR-011） */
  function element(g) {
    if (g.length === 2 && isTok(g[0], '*')) return mk('SpreadElement', g[0].from, g[1].to, { argument: expr(g[1]) });
    if (g.length !== 1) unsupported(`式「${g.map(text).join(' ')}」`, g[0]);
    return expr(g[0]);
  }

  function block(bodyNode) {
    const stmts = kids(bodyNode).filter(c => !isTok(c, ':'));
    const body = stmts.flatMap(stmt);
    const from = stmts.length ? stmts[0].from : bodyNode.from;
    const to = stmts.length ? stmts[stmts.length - 1].to : bodyNode.to;
    return mk('BlockStatement', from, to, { body });
  }

  function stmt(n) {
    const c = kids(n);
    switch (n.name) {
      case 'ExpressionStatement':
        return [mk('ExpressionStatement', n.from, n.to, { expression: expr(c[0]) })];
      case 'YieldStatement':   // yield 文（ADR-018）。式文として持つ
        return [mk('ExpressionStatement', n.from, n.to, { expression: yieldOf(n, c) })];

      case 'AssignStatement': {
        let annotated = null;
        // 型注釈（x: int = 1）は読み飛ばす。値のない「x: int」は何もしない文（関数の中ではローカル変数の宣言になる。ADR-011）
        if (c.some(k => k.name === 'TypeDef')) {
          const rest = c.filter(k => k.name !== 'TypeDef');
          if (!rest.some(k => k.name === 'AssignOp')) {
            return [mk('EmptyStatement', n.from, n.to, { annotated: rest.length === 1 && rest[0].name === 'VariableName' ? text(rest[0]) : null })];
          }
          // 注釈した名前は、クラスの本体でフィールドの並びになる（dataclass。ADR-021）
          if (rest[0]?.name === 'VariableName' && rest[1]?.name === 'AssignOp') annotated = text(rest[0]);
          c.splice(0, c.length, ...rest);
        }
        const groups = splitBy(c, ['AssignOp']);
        // 「a = b = 0」は、値（最後の項）を 1 回だけ評価して、左の代入先から順に代入する。
        // ESTree の形を保つため、最初の代入先を left、残りを extraTargets に入れる
        const targets = groups.slice(0, -1).map(exprList);
        const right = exprList(groups[groups.length - 1]);
        const assign = mk('AssignmentExpression', n.from, n.to, {
          operator: '=', left: targets[0], right, ...(targets.length > 1 ? { extraTargets: targets.slice(1) } : {}),
        });
        return [mk('ExpressionStatement', n.from, n.to, { expression: assign, ...(annotated ? { annotated } : {}) })];
      }

      case 'UpdateStatement': {
        const opIdx = c.findIndex(k => k.name === 'UpdateOp');
        const left = exprList(c.slice(0, opIdx));
        const right = exprList(c.slice(opIdx + 1));
        const assign = mk('AssignmentExpression', n.from, n.to, { operator: text(c[opIdx]), left, right });
        return [mk('ExpressionStatement', n.from, n.to, { expression: assign })];
      }

      case 'IfStatement': {
        // if cond Body (elif cond Body)* (else Body)?  を入れ子の IfStatement に組み立てる
        const parts = [];
        for (let i = 0; i < c.length;) {
          if (isTok(c[i], 'if', 'elif')) { parts.push({ kw: c[i], test: c[i + 1], body: c[i + 2] }); i += 3; }
          else if (isTok(c[i], 'else')) { parts.push({ kw: c[i], test: null, body: c[i + 1] }); i += 2; }
          else i++;
        }
        let alternate = null;
        for (let i = parts.length - 1; i >= 0; i--) {
          const p = parts[i];
          if (!p.test) { alternate = block(p.body); continue; }
          alternate = mk('IfStatement', p.kw.from, (alternate ? alternate.range[1] : p.body.to), {
            test: expr(p.test), consequent: block(p.body), alternate,
          });
        }
        // 末尾の改行を含めないよう、if 文全体の終端は最後のブロックの終端にそろえる
        return [alternate];
      }

      case 'WhileStatement': {
        // while ... else：break しなかったときだけ else を実行する（orelse）
        const bodies = c.filter(k => k.name === 'Body');
        const body = block(bodies[0]);
        const orelse = bodies[1] ? block(bodies[1]) : null;
        return [mk('WhileStatement', n.from, (orelse ?? body).range[1], { test: expr(c[1]), body, orelse })];
      }

      case 'ForStatement': {
        const isAsync = isTok(c[0], 'async');   // async for（ADR-020）
        const forIdx = c.findIndex(k => isTok(k, 'for'));
        const inIdx = c.findIndex(k => isTok(k, 'in'));
        const bodyIdx = c.findIndex(k => k.name === 'Body');
        const left = exprList(c.slice(forIdx + 1, inIdx));
        const right = exprList(c.slice(inIdx + 1, bodyIdx));
        const body = block(c[bodyIdx]);
        const elseBody = c.slice(bodyIdx + 1).find(k => k.name === 'Body');
        const orelse = elseBody ? block(elseBody) : null;   // for ... else
        return [mk('ForOfStatement', n.from, (orelse ?? body).range[1], { left, right, body, orelse, await: isAsync })];
      }

      case 'FunctionDefinition': {
        const typeParams = c.find(k => k.name === 'TypeParamList');
        if (typeParams) unsupported('型引数（[T]）', typeParams);   // Python 3.12 の def f[T]()。黙って読み飛ばさない
        const nameNode = c.find(k => k.name === 'VariableName');
        const paramList = c.find(k => k.name === 'ParamList');
        const body = block(c.find(k => k.name === 'Body'));
        return [mk('FunctionDeclaration', n.from, body.range[1], {
          id: mk('Identifier', nameNode.from, nameNode.to, { name: text(nameNode) }),
          params: params(paramList),
          body,
          async: c.some(k => isTok(k, 'async')),   // async def（ADR-020）
        })];
      }

      case 'ReturnStatement': {
        const rest = c.slice(1);
        return [mk('ReturnStatement', n.from, n.to, { argument: rest.length ? exprList(rest) : null })];
      }
      case 'PassStatement':     return [mk('EmptyStatement', n.from, n.to, {})];
      case 'BreakStatement':    return [mk('BreakStatement', n.from, n.to, { label: null })];
      case 'ContinueStatement': return [mk('ContinueStatement', n.from, n.to, { label: null })];
      case 'ScopeStatement':
        return [mk('GlobalStatement', n.from, n.to, {
          kind: text(c[0]), names: c.filter(k => k.name === 'VariableName').map(text),
        })];
      case 'StatementGroup':    // 「a = 1; b = 2」
        return c.filter(k => !isTok(k, ';')).flatMap(stmt);

      case 'ClassDefinition': {
        const classTypeParams = c.find(k => k.name === 'TypeParamList');
        if (classTypeParams) unsupported('型引数（[T]）', classTypeParams);
        const nameNode = c.find(k => k.name === 'VariableName');
        const argList = c.find(k => k.name === 'ArgList');
        const keywords = [];   // class A(Base, flag=True)：__init_subclass__ に渡す（ADR-052）
        let metaclass = null;   // class A(metaclass=ABCMeta)（ADR-021）
        const bases = argList ? splitBy(kids(argList).filter(k => !isTok(k, '(', ')')), [',']).filter(g => g.length).flatMap(g => {
          if (g.length === 3 && g[0].name === 'VariableName' && text(g[0]) === 'metaclass' && g[1].name === 'AssignOp') {
            metaclass = expr(g[2]);
            return [];
          }
          if (g.length === 3 && g[0].name === 'VariableName' && g[1].name === 'AssignOp') {
            keywords.push({ name: text(g[0]), value: expr(g[2]) });
            return [];
          }
          if (g.length !== 1) unsupported(`基底クラスの指定「${g.map(text).join('')}」`, g[0]);
          return [expr(g[0])];
        }) : [];
        const body = block(c.find(k => k.name === 'Body'));
        return [mk('ClassDeclaration', n.from, body.range[1], {
          id: mk('Identifier', nameNode.from, nameNode.to, { name: text(nameNode) }), bases, body, ...(metaclass ? { metaclass } : {}), ...(keywords.length ? { keywords } : {}),
        })];
      }
      case 'TryStatement': {
        // try Body (except [型 [as 名前]] Body)* [else Body] [finally Body]
        let block_ = null, orelse = null, finalizer = null;
        const handlers = [];
        for (let i = 0; i < c.length;) {
          const k = c[i];
          if (isTok(k, 'try')) { block_ = block(c[i + 1]); i += 2; continue; }
          if (isTok(k, 'except')) {
            if (c[i + 1] && isTok(c[i + 1], '*')) unsupported('except*', k);   // 例外のグループ（Python 3.11）
            let j = i + 1;
            const head = [];
            while (c[j].name !== 'Body') head.push(c[j++]);
            const asIdx = head.findIndex(h => isTok(h, 'as'));
            const typeNodes = asIdx >= 0 ? head.slice(0, asIdx) : head;
            const handlerBody = block(c[j]);
            handlers.push(mk('ExceptHandler', k.from, handlerBody.range[1], {
              exType: typeNodes.length ? exprList(typeNodes) : null,
              name: asIdx >= 0 ? text(head[asIdx + 1]) : null,
              // except の行（「except 型 as 名前」の範囲）。捕まえたときの ExceptBinding の位置に使う
              head: { loc: pm.loc(k.from), end: pm.end((head.length ? head[head.length - 1] : k).to) },
              body: handlerBody,
            }));
            i = j + 1;
            continue;
          }
          if (isTok(k, 'else')) { orelse = block(c[i + 1]); i += 2; continue; }
          if (isTok(k, 'finally')) { finalizer = block(c[i + 1]); i += 2; continue; }
          i++;
        }
        const last = finalizer ?? orelse ?? handlers[handlers.length - 1] ?? block_;
        return [mk('TryStatement', n.from, last.range[1], { block: block_, handlers, orelse, finalizer })];
      }
      case 'WithStatement': {   // with 式 [as 代入先], ...:（ADR-012）。async with（ADR-020）
        const bodyNode = c.find(k => k.name === 'Body');
        const withIdx = c.findIndex(k => isTok(k, 'with'));
        const items = splitBy(c.slice(withIdx + 1, c.indexOf(bodyNode)).filter(k => !isTok(k, '(', ')')), [',']).filter(g => g.length).map(g => {
          const asIdx = g.findIndex(k => isTok(k, 'as'));
          const ctx = exprList(asIdx >= 0 ? g.slice(0, asIdx) : g);
          return { context: ctx, target: asIdx >= 0 ? exprList(g.slice(asIdx + 1)) : null, loc: ctx.loc, end: pm.end(g[g.length - 1].to) };
        });
        const body = block(bodyNode);
        return [mk('WithStatement', n.from, body.range[1], { items, body, async: withIdx > 0 })];
      }
      case 'ImportStatement': {
        // import a [as b], ... / from a import x [as y], ... / from a import *
        const isFrom = isTok(c[0], 'from');
        const importIdx = c.findIndex(k => isTok(k, 'import'));
        // ドットを含むモジュール名（import concurrent.futures）は、名前と「.」をつないだ 1 つの名前にする（ADR-048 の段階 2）
        const dotted = (g) => {
          if (!g.length || g.length % 2 === 0 || g.some((k, i) => (i % 2 ? !isTok(k, '.') : isTok(k, '.')))) unsupported('この形のモジュール名', g[0] ?? n);
          return g.map(text).join('');
        };
        const parseNames = (nodes, allowDots) => splitBy(nodes, [',']).filter(g => g.length).map(g => {
          const asIdx = g.findIndex(k => isTok(k, 'as'));
          const head = asIdx >= 0 ? g.slice(0, asIdx) : g;
          if (!allowDots && head.length !== 1) unsupported('ドットを含む名前', g[0]);
          return { name: dotted(head), alias: asIdx >= 0 && g.length === asIdx + 2 ? text(g[asIdx + 1]) : null };
        });
        if (!isFrom) return [mk('ImportStatement', n.from, n.to, { names: parseNames(c.slice(1), true) })];
        const moduleNodes = c.slice(1, importIdx);
        // 相対の import（from . import x・from .m import x）は扱わない（ファイルは 1 つ）
        if (!moduleNodes.length || isTok(moduleNodes[0], '.')) unsupported('この形の from … import', n);
        const rest = c.slice(importIdx + 1).filter(k => !isTok(k, '(', ')'));
        return [mk('ImportFromStatement', n.from, n.to, {
          module: dotted(moduleNodes),
          star: rest.length === 1 && isTok(rest[0], '*'),
          names: rest.length === 1 && isTok(rest[0], '*') ? [] : parseNames(rest, false),
        })];
      }
      case 'RaiseStatement': {
        const fromIdx = c.findIndex(k => isTok(k, 'from'));
        const excNodes = c.slice(1, fromIdx >= 0 ? fromIdx : c.length);
        return [mk('RaiseStatement', n.from, n.to, {
          exc: excNodes.length ? exprList(excNodes) : null,
          cause: fromIdx >= 0 ? exprList(c.slice(fromIdx + 1)) : null,
        })];
      }
      case 'DeleteStatement': {
        const targets = splitBy(c.slice(1), [',']).filter(g => g.length).map(g => {
          if (g.length !== 1) unsupported(`del の対象「${g.map(text).join('')}」`, g[0]);
          const t = expr(g[0]);
          if (t.type !== 'Identifier' && t.type !== 'MemberExpression') unsupported(`del の対象「${text(g[0])}」`, g[0]);
          return t;
        });
        return [mk('DeleteStatement', n.from, n.to, { targets })];
      }
      case 'AssertStatement': {
        const groups = splitBy(c.slice(1), [',']);
        return [mk('AssertStatement', n.from, n.to, {
          test: exprList(groups[0]), msg: groups[1]?.length ? exprList(groups[1]) : null,
        })];
      }
      case 'DecoratedStatement': {   // @dec ... def / class（ADR-012）
        const decorators = c.filter(k => k.name === 'Decorator').map(decorator);
        const [definition] = stmt(c.find(k => k.name === 'FunctionDefinition' || k.name === 'ClassDefinition'));
        return [mk('DecoratedStatement', n.from, definition.range[1], { decorators, definition })];
      }
      case 'MatchStatement': {   // match 式: case パターン [if 条件]: ...（ADR-012）
        const bodyIdx = c.findIndex(k => k.name === 'MatchBody');
        const subject = exprList(c.slice(1, bodyIdx));
        const cases = kids(c[bodyIdx]).filter(k => k.name === 'MatchClause').map(cl => {
          const ck = kids(cl);
          const guardNode = ck.find(k => k.name === 'Guard');
          const bodyNode = ck.find(k => k.name === 'Body');
          const patNodes = ck.slice(1, ck.indexOf(guardNode ?? bodyNode));
          const pats = splitBy(patNodes, [',']).filter(g => g.length).map(g => pattern(g[0]));
          // 「case a, b:」（括弧のない並び）は並びのパターン
          const pat = pats.length === 1 && !patNodes.some(k => isTok(k, ','))
            ? pats[0] : { type: 'SequencePattern', elements: pats, loc: pm.loc(patNodes[0].from), end: pm.end(patNodes[patNodes.length - 1].to) };
          const body = block(bodyNode);
          return mk('MatchCase', cl.from, body.range[1], {
            pattern: pat,
            guard: guardNode ? expr(kids(guardNode).find(k => !isTok(k, 'if'))) : null,
            head: { loc: pm.loc(cl.from), end: pm.end((guardNode ?? patNodes[patNodes.length - 1]).to) },
            body,
          });
        });
        return [mk('MatchStatement', n.from, cases.length ? cases[cases.length - 1].range[1] : n.to, { subject, cases })];
      }
      // Python 2 の print "a"（ADR-051）
      case 'PrintStatement': throw new PySyntaxError('print の後に ( ) がありません（print(…) と書きます）', pm.loc(n.from).line, pm.loc(n.from).column);
      case 'TypeDefinition': return unsupported('type 文', n);
      default:                  return unsupported(`文「${n.name}」`, n);
    }
  }

  /** デコレーター（@名前・@a.b・@名前(引数)）→ 式 */
  function decorator(d) {
    const dk = kids(d).filter(k => k.name !== 'At');
    let e = null;
    for (let i = 0; i < dk.length; i++) {
      const k = dk[i];
      if (k.name === 'VariableName' && !e) e = mk('Identifier', k.from, k.to, { name: text(k) });
      else if (isTok(k, '.')) {
        const p = dk[++i];
        e = mk('MemberExpression', dk[0].from, p.to, { object: e, computed: false, optional: false, property: mk('Identifier', p.from, p.to, { name: text(p) }) });
      } else if (k.name === 'ArgList') e = mk('CallExpression', dk[0].from, k.to, { callee: e, arguments: callArgs(k), optional: false });
      else unsupported(`デコレーター「${text(d).trim()}」`, d);
    }
    return e;
  }

  /** match のパターン（ADR-012） */
  function pattern(p) {
    const pk = kids(p).filter(k => !isTok(k, '(', ')', '[', ']', '{', '}', ',', ':') && !k.type.isError);
    const at = { loc: pm.loc(p.from), end: pm.end(p.to) };
    const nonEmpty = (ns) => ns.filter(k => !(k.name === 'LiteralPattern' && kids(k).every(x => x.type.isError)));
    switch (p.name) {
      case 'LiteralPattern': {
        const neg = pk.length === 2 && isTok(pk[0], '-');
        const v = expr(pk[pk.length - 1]);
        return { type: 'LiteralPattern', value: neg ? mk('UnaryExpression', p.from, p.to, { operator: '-', prefix: true, argument: v }) : v, ...at };
      }
      case 'CapturePattern': {
        const name = text(pk[0]);
        return name === '_' ? { type: 'WildcardPattern', ...at } : { type: 'CapturePattern', name, ...at };
      }
      case 'AttributePattern':
        return { type: 'ValuePattern', value: dottedName(p), ...at };
      case 'OrPattern':
        return { type: 'OrPattern', patterns: pk.filter(k => k.name !== 'LogicOp').map(pattern), ...at };
      case 'AsPattern':
        return { type: 'AsPattern', pattern: pattern(pk[0]), name: text(pk[pk.length - 1]), ...at };
      case 'StarPattern': {
        const name = text(pk[pk.length - 1]);
        return { type: 'StarPattern', name: name === '_' ? null : name, ...at };
      }
      case 'SequencePattern': {
        const items = nonEmpty(pk);
        // 「(x)」はかっこでまとめただけ（並びではない）
        if (text(p).startsWith('(') && items.length === 1 && !kids(p).some(k => isTok(k, ','))) return pattern(items[0]);
        return { type: 'SequencePattern', elements: items.map(pattern), ...at };
      }
      case 'MappingPattern': {
        const keys = [], values = [];
        let rest = null;
        for (let i = 0; i < pk.length; i++) {
          if (isTok(pk[i], '**')) { rest = text(pk[++i]); continue; }
          keys.push(pattern(pk[i])); values.push(pattern(pk[++i]));
        }
        return { type: 'MappingPattern', keys, values, rest, ...at };
      }
      case 'ClassPattern': {
        const argList = pk.find(k => k.name === 'PatternArgList');
        // クラスの名前：Point か、ドット付きの Shapes.Point（AttributePattern の中に入る）
        const head = pk.find(k => k.name === 'VariableName' || k.name === 'AttributePattern');
        const cls = head.name === 'AttributePattern' ? dottedName(head) : mk('Identifier', head.from, head.to, { name: text(head) });
        const args = [], keywords = [];
        for (const a of nonEmpty(kids(argList).filter(k => !isTok(k, '(', ')', ',') && !k.type.isError))) {
          if (a.name === 'KeywordPattern') {
            const ak = kids(a).filter(k => !isTok(k, '='));
            keywords.push({ name: text(ak[0]), pattern: pattern(ak[1]) });
          } else args.push(pattern(a));
        }
        return { type: 'ClassPattern', cls, args, keywords, ...at };
      }
      default:
        return unsupported(`パターン「${text(p)}」`, p);
    }
  }

  /**
   * 引数の並び。*args は RestElement、**kwargs は KeywordRestElement、単独の * は KwOnlyMarker
   * （その後ろの引数はキーワードでしか渡せない）。デフォルト値は AssignmentPattern。
   */
  function params(paramList) {
    const inner = kids(paramList).filter(k => !isTok(k, '(', ')'));
    return splitBy(inner, [',']).filter(g => g.length).map(g0 => {
      const g = g0.filter(k => k.name !== 'TypeDef');   // 引数の型注釈は評価しない（ADR-011）
      const typeDef = g0.find(k => k.name === 'TypeDef');
      // 注釈の文字列だけを、見えない欄に残す（functools.singledispatch の register が使う。ADR-030）
      const keepAnnotation = (node) => {
        if (typeDef) Object.defineProperty(node, 'annotationText', { value: text(typeDef).replace(/^\s*:\s*/, '').trim(), enumerable: false });
        return node;
      };
      if (isTok(g[0], '*', '**')) {
        if (g.length === 1 && isTok(g[0], '*')) return mk('KwOnlyMarker', g[0].from, g[0].to, {});
        if (g.length !== 2 || g[1].name !== 'VariableName') unsupported(`引数「${g.map(text).join('')}」`, g[0]);
        const arg = mk('Identifier', g[1].from, g[1].to, { name: text(g[1]) });
        return mk(isTok(g[0], '*') ? 'RestElement' : 'KeywordRestElement', g[0].from, g[1].to, { argument: arg });
      }
      if (g[0].name !== 'VariableName') unsupported(`引数「${g.map(text).join('')}」`, g[0]);
      const id = keepAnnotation(mk('Identifier', g[0].from, g[0].to, { name: text(g[0]) }));
      if (g.length === 1) return id;
      if (g.length !== 3) unsupported(`引数「${g.map(text).join('')}」`, g[0]);
      return mk('AssignmentPattern', g[0].from, g[2].to, { left: id, right: expr(g[2]) });
    });
  }

  /**
   * 内包表記の中身（括弧を除いた子ノードの並び）→ { head, generators }。
   * head は最初の for より前のノード。generators は [{ target, iter, ifs }]（for … in … if …）。
   */
  function comprehension(nodes) {
    const firstFor = nodes.findIndex(k => isTok(k, 'for'));
    const asyncTok = nodes.find(k => isTok(k, 'async'));
    if (asyncTok) unsupported('async の内包表記（内包表記の中の async for）', asyncTok);
    const head = nodes.slice(0, firstFor);
    const generators = [];
    let i = firstFor;
    while (i < nodes.length) {
      // for <target> in <iter> (if <cond>)*
      const inIdx = nodes.findIndex((k, j) => j > i && isTok(k, 'in'));
      const target = exprList(nodes.slice(i + 1, inIdx));
      let j = inIdx + 1;
      const iterStart = j;
      while (j < nodes.length && !isTok(nodes[j], 'for', 'if')) j++;
      const iter = exprList(nodes.slice(iterStart, j));
      const ifs = [];
      while (j < nodes.length && isTok(nodes[j], 'if')) {
        const condStart = ++j;
        while (j < nodes.length && !isTok(nodes[j], 'for', 'if')) j++;
        ifs.push(exprList(nodes.slice(condStart, j)));
      }
      generators.push({ target, iter, ifs });
      i = j;
    }
    return { head, generators };
  }

  function stringValue(n) {
    if (n.name === 'ContinuedString') return kids(n).map(stringValue).join('');
    const { prefix, body } = splitStringLiteral(text(n));
    if (prefix.includes('b')) unsupported('bytes', n);
    return unescape(body, prefix.includes('r'));
  }

  function formatString(n) {
    const raw = text(n);
    const { prefix, q, bodyOffset } = splitStringLiteral(raw);
    return formatPieces(n, n.from + bodyOffset, n.to - q.length, prefix.includes('r'), true);
  }

  /**
   * f 文字列の本体（from〜stop）→ TemplateLiteral。書式指定の中に置き換えの欄（f"{x:{w}}"）があれば、
   * 書式指定も TemplateLiteral にして、評価のときに作る（なければ文字列のまま）。
   * 書式指定の地の文字はエスケープを読まない（前からの扱い）。
   */
  function formatPieces(n, from, stop, isRaw, cook) {
    const quasis = [], expressions = [], specs = [], conversions = [];
    let pos = from;
    const pushQuasi = (a, b) => {
      let s = src.slice(a, b);
      if (cook) s = unescape(s.replace(/\{\{/g, '{').replace(/\}\}/g, '}'), isRaw);
      quasis.push({ type: 'TemplateElement', value: { raw: s, cooked: s } });
    };
    for (const r of kids(n)) {
      if (r.name !== 'FormatReplacement') continue;
      const rk = kids(r).filter(k => !isTok(k, '{', '}'));
      const selfDoc = rk.find(k => k.name === 'FormatSelfDoc');
      const conv = rk.find(k => k.name === 'FormatConversion');
      const spec = rk.find(k => k.name === 'FormatSpec');
      // f"{x=}"：式の書き方と「=」（前後の空白も含む）をそのまま出し、書式指定がなければ repr にする（ADR-011）
      if (selfDoc) {
        pushQuasi(pos, r.from);
        const doc = src.slice(r.from + 1, (conv ?? spec)?.from ?? r.to - 1);   // 「=」の後ろの空白も含める
        quasis[quasis.length - 1].value.raw += doc;
        quasis[quasis.length - 1].value.cooked += doc;
      } else {
        pushQuasi(pos, r.from);
      }
      expressions.push(exprList(rk.filter(k => !['FormatSpec', 'FormatSelfDoc', 'FormatConversion'].includes(k.name))));
      // 書式指定の入れ子（f"{x:>{w}.{p}f}"。ADR-042）
      specs.push(!spec ? '' : kids(spec).some(k => k.name === 'FormatReplacement')
        ? formatPieces(spec, spec.from + 1, spec.to, isRaw, false)
        : src.slice(spec.from + 1, spec.to));
      conversions.push(conv ? text(conv).slice(1) : (selfDoc && !spec ? 'r' : ''));
      pos = r.to;
    }
    pushQuasi(pos, stop);
    return mk('TemplateLiteral', n.from, n.to, { quasis, expressions, formatSpecs: specs, conversions });
  }

  /** 呼び出しの引数の並び（ArgList）→ 引数のノードの配列 */
  function callArgs(argList) {
    const inner = kids(argList).filter(k => !isTok(k, '(', ')'));
    // f(v for k, v in d.items())：括弧のないジェネレーター式は、引数がそれだけのときに書ける（CPython と同じ）。
    // 受け手（for と in の間）のカンマで引数を分けない。ほかの所にカンマがあれば構文エラー
    if (inner.some(k => isTok(k, 'for'))) {
      let inTarget = false;
      for (const k of inner) {
        if (isTok(k, 'for')) inTarget = true;
        else if (isTok(k, 'in')) inTarget = false;
        else if (k.name === ',' && !inTarget) {
          const p = pm.loc(k.from);
          throw new PySyntaxError('括弧のないジェネレーター式は、ほかの引数と並べられません（ジェネレーター式を ( ) で囲みます）', p.line, p.column);
        }
      }
      const { head, generators } = comprehension(inner);
      return [mk('GeneratorExpression', inner[0].from, inner[inner.length - 1].to, { element: exprList(head), generators })];
    }
    const args = splitBy(inner, [',']).filter(g => g.length).map(g => {
      if (g.length === 3 && g[1].name === 'AssignOp') {
        return mk('KeywordArgument', g[0].from, g[2].to, { name: text(g[0]), value: expr(g[2]) });
      }
      if (isTok(g[0], '*', '**') && g.length === 2) {
        return mk(isTok(g[0], '*') ? 'SpreadElement' : 'KeywordSpreadElement', g[0].from, g[1].to, { argument: expr(g[1]) });
      }
      if (g.length !== 1) unsupported(`引数「${g.map(text).join('')}」`, g[0]);
      return expr(g[0]);
    });
    return args;
  }

  function isCompare(n) {
    if (n.name !== 'BinaryExpression') return false;
    const op = binOp(kids(n)).op;
    return COMPARE_OPS.has(op);
  }

  /** BinaryExpression の子 → { left, op, right } */
  function binOp(c) {
    const left = c[0], right = c[c.length - 1];
    const op = c.slice(1, -1).map(text).join(' ');
    return { left, op, right };
  }

  function expr(n) {
    const c = kids(n);
    switch (n.name) {
      case 'Number': {
        const raw = text(n).replace(/_/g, '');
        if (/[jJ]$/.test(raw)) unsupported('複素数', n);
        const isFloat = !/^0[xob]/i.test(raw) && /[.eE]/.test(raw);
        if (!isFloat && /^0\d/.test(raw) && /[1-9]/.test(raw)) {
          const p = pm.loc(n.from);
          throw new PySyntaxError('0 で始まる整数は書けません（8 進数は 0o を付けます）', p.line, p.column);
        }
        const value = Number(raw);   // 0x・0o・0b の接頭辞も Number が解釈する
        // 安全な整数の範囲を超える int は、文字列のまま持たせて評価器で BigInt にする（AST は JSON にできる形に保つ）
        const bigint = !isFloat && !Number.isSafeInteger(value) ? BigInt(raw).toString() : undefined;
        return mk('Literal', n.from, n.to, { value, raw: text(n), pyKind: isFloat ? 'float' : 'int', ...(bigint ? { bigint } : {}) });
      }
      case 'String':
      case 'ContinuedString':
        return mk('Literal', n.from, n.to, { value: stringValue(n), raw: text(n) });
      case 'FormatString':
        return formatString(n);
      case 'Boolean':
        return mk('Literal', n.from, n.to, { value: text(n) === 'True', raw: text(n) });
      case 'None':
        return mk('Literal', n.from, n.to, { value: null, raw: 'None' });
      case 'Ellipsis':   // ...（抽象メソッドの本体などに書く。ADR-021）
        return mk('Literal', n.from, n.to, { value: null, raw: '...', pyKind: 'ellipsis' });
      case 'VariableName':
        return mk('Identifier', n.from, n.to, { name: text(n) });
      case 'ParenthesizedExpression': {
        const inner = expr(c.find(k => !isTok(k, '(', ')')));
        inner.parenthesized = true;
        return inner;
      }
      case 'TupleExpression': {
        const inner = c.filter(k => !isTok(k, '(', ')'));
        const elements = splitBy(inner, [',']).filter(g => g.length).map(element);
        return mk('TupleExpression', n.from, n.to, { elements });
      }
      case 'ArrayExpression': {
        const inner = c.filter(k => !isTok(k, '[', ']'));
        const elements = splitBy(inner, [',']).filter(g => g.length).map(element);
        return mk('ArrayExpression', n.from, n.to, { elements });
      }
      case 'DictionaryExpression': {
        const inner = c.filter(k => !isTok(k, '{', '}'));
        const entries = splitBy(inner, [',']).filter(g => g.length).map(g => {
          if (g.length === 2 && isTok(g[0], '**')) return { spread: expr(g[1]) };   // {**a, "k": 1}（ADR-034）
          if (g.length !== 3) unsupported('辞書の ** 展開', g[0]);
          return { key: expr(g[0]), value: expr(g[2]) };
        });
        return mk('DictExpression', n.from, n.to, { entries });
      }
      case 'UnaryExpression': {
        const op = text(c[0]);
        if (op === 'not') return notOf(n.from, expr(c[1]));
        return mk('UnaryExpression', n.from, n.to, { operator: op, prefix: true, argument: expr(c[1]) });
      }
      case 'BinaryExpression': {
        const { left, op, right } = binOp(c);
        if (op === 'and' || op === 'or') {
          return mk('LogicalExpression', n.from, n.to, { operator: op, left: expr(left), right: expr(right) });
        }
        if (COMPARE_OPS.has(op)) {
          const l = expr(left);
          // 括弧のない比較の連鎖（a < b < c）は 1 つの CompareChain にまとめる
          if (isCompare(left) && !l.parenthesized) {
            const prev = l.type === 'CompareChain' ? l : {
              operators: [l.operator], operands: [l.left, l.right],
            };
            return mk('CompareChain', n.from, n.to, {
              operators: [...prev.operators, op], operands: [...prev.operands, expr(right)],
            });
          }
          return mk('BinaryExpression', n.from, n.to, { operator: op, left: l, right: expr(right) });
        }
        if (op === '@') unsupported('@ 演算子', n);
        return mk('BinaryExpression', n.from, n.to, { operator: op, left: expr(left), right: expr(right) });
      }
      case 'ConditionalExpression': {
        const ifIdx = c.findIndex(k => isTok(k, 'if'));
        const elseIdx = c.findIndex(k => isTok(k, 'else'));
        return mk('ConditionalExpression', n.from, n.to, {
          consequent: expr(c[ifIdx - 1]), test: expr(c[ifIdx + 1]), alternate: expr(c[elseIdx + 1]),
        });
      }
      case 'CallExpression':
        return mk('CallExpression', n.from, n.to, { callee: expr(c[0]), arguments: callArgs(c[c.length - 1]), optional: false });
      case 'MemberExpression': {
        const object = expr(c[0]);
        if (isTok(c[1], '.')) {
          const p = c[2];
          return mk('MemberExpression', n.from, n.to, {
            object, computed: false, optional: false,
            property: mk('Identifier', p.from, p.to, { name: text(p) }),
          });
        }
        const inner = c.slice(2, -1); // [ ... ] の中身
        const slice = (g, from, to) => {
          const parts = splitBy(g, [':']);
          if (parts.length > 3) unsupported('この形のスライス', n);
          const [lower, upper, step] = parts.map(x => (x.length ? expr(x[0]) : null));
          return mk('SliceExpression', from, to, { lower, upper, step: step ?? null });
        };
        let property;
        const groups = splitBy(inner, [',']);
        if (groups.length > 1 && inner.some(k => isTok(k, ':'))) {
          // a[1:2, 3]：スライスを含む組（ADR-038。CPython は (slice(1, 2, None), 3) を __getitem__ に渡す）
          const elements = groups.filter(g => g.length).map(g => (g.some(k => isTok(k, ':')) ? slice(g, g[0].from, g[g.length - 1].to) : element(g)));
          property = mk('TupleExpression', inner[0].from, inner[inner.length - 1].to, { elements });
        } else if (inner.some(k => isTok(k, ':'))) {
          property = slice(inner, c[1].to, c[c.length - 1].from);
        } else {
          property = exprList(inner);
        }
        return mk('MemberExpression', n.from, n.to, { object, property, computed: true, optional: false });
      }
      case 'LambdaExpression': {
        const pl = c.find(k => k.name === 'ParamList');
        const bodyNode = c[c.length - 1];
        return mk('ArrowFunctionExpression', n.from, n.to, {
          params: pl ? params(pl) : [], body: expr(bodyNode), expression: true, async: false, isLambda: true,
        });
      }
      case 'ArrayComprehensionExpression':
      case 'SetComprehensionExpression':
      case 'ComprehensionExpression': {
        const inner = c.filter(k => !isTok(k, '[', ']', '{', '}', '(', ')'));
        const { head, generators } = comprehension(inner);
        const type = { ArrayComprehensionExpression: 'ListComprehension', SetComprehensionExpression: 'SetComprehension',
          ComprehensionExpression: 'GeneratorExpression' }[n.name];
        return mk(type, n.from, n.to, { element: exprList(head), generators });
      }
      case 'DictionaryComprehensionExpression': {
        const inner = c.filter(k => !isTok(k, '{', '}'));
        const { head, generators } = comprehension(inner);
        const colon = head.findIndex(k => isTok(k, ':'));
        if (colon < 0) unsupported('この形の辞書の内包表記', n);
        return mk('DictComprehension', n.from, n.to, {
          key: exprList(head.slice(0, colon)), value: exprList(head.slice(colon + 1)), generators,
        });
      }
      case 'SetExpression': {
        const inner = c.filter(k => !isTok(k, '{', '}'));
        const elements = splitBy(inner, [',']).filter(g => g.length).map(element);
        return mk('SetExpression', n.from, n.to, { elements });
      }
      case 'NamedExpression':   // n := 3（ADR-011）
        return mk('NamedExpression', n.from, n.to, {
          target: mk('Identifier', c[0].from, c[0].to, { name: text(c[0]) }), value: expr(c[c.length - 1]),
        });
      case 'AwaitExpression':   // await 式（ADR-020）
        return mk('AwaitExpression', n.from, n.to, { argument: expr(c[c.length - 1]) });
      case 'YieldExpression': return yieldOf(n, c);
      default:                return unsupported(`式「${text(n)}」`, n);
    }
  }

  const top = tree.topNode;
  const body = kids(top).flatMap(stmt);
  const program = mk('Program', 0, src.length, { body, sourceType: 'script' });
  checkYieldPlaces(program);
  return program;
}

/**
 * yield を書ける所か（CPython と同じく構文エラーにする。ADR-018）：関数の本体だけ。モジュール・クラスの本体と、
 * 内包表記・ジェネレーター式の中（最初の for の反復できる物を除く）は構文エラー。lambda の中は対応していない。
 * await・async for・async with を書ける所か（ADR-020）：async def の本体だけ。async def の中の yield（async ジェネレーター）と、
 * async def の中の内包表記の await（async の内包表記）は、まだ対応していない
 */
function checkYieldPlaces(program) {
  const COMP = { ListComprehension: 'リストの内包表記', SetComprehension: '集合の内包表記', DictComprehension: '辞書の内包表記', GeneratorExpression: 'ジェネレーター式' };
  // where：今いる所（module・class・function・lambda・内包表記の型）。fn：いちばん内側の関数（'none'・'def'・'async'・'lambda'）
  const walk = (n, where, fn) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(x => walk(x, where, fn)); return; }
    if (n.type === 'YieldExpression') {
      const what = n.delegate ? 'yield from' : 'yield';
      if (where === 'lambda') throw new PyUnsupportedError(`lambda の中の ${what}`, n.loc.line, n.loc.column);
      if (where !== 'function') {
        throw new PySyntaxError(COMP[where] ? `${COMP[where]}の中では ${what} は使えません` : `関数の外では ${what} は使えません（yield は関数の本体に書きます）`, n.loc.line, n.loc.column);
      }
      if (fn === 'async') throw new PyUnsupportedError('async ジェネレーター（async def の中の yield）', n.loc.line, n.loc.column);
    }
    const asyncWhat = n.type === 'AwaitExpression' ? 'await'
      : (n.type === 'ForOfStatement' && n.await) ? 'async for' : (n.type === 'WithStatement' && n.async) ? 'async with' : null;
    if (asyncWhat) {
      if (COMP[where]) {
        if (fn === 'async') throw new PyUnsupportedError('async の内包表記（内包表記の中の await）', n.loc.line, n.loc.column);
        throw new PySyntaxError('async の内包表記（中に await のある内包表記）は async def の中でだけ使えます', n.loc.line, n.loc.column);
      }
      if (fn !== 'async') {
        if (asyncWhat === 'await' && fn === 'none') throw new PySyntaxError('関数の外では await は使えません（await は async def の本体に書きます）', n.loc.line, n.loc.column);
        throw new PySyntaxError(`${asyncWhat} は async def の関数の中でだけ使えます`, n.loc.line, n.loc.column);
      }
    }
    switch (n.type) {
      case 'FunctionDeclaration':
        n.params.forEach(p => walk(p, where, fn));
        walk(n.body, 'function', n.async ? 'async' : 'def');
        return;
      case 'ArrowFunctionExpression':
        n.params.forEach(p => walk(p, where, fn));
        walk(n.body, 'lambda', 'lambda');
        return;
      case 'ClassDeclaration':
        walk(n.bases, where, fn);
        walk(n.body, 'class', 'none');   // クラスの本体は関数の外（CPython：'await' outside function）
        return;
      case 'ListComprehension': case 'SetComprehension': case 'DictComprehension': case 'GeneratorExpression':
        walk(n.generators[0].iter, where, fn);
        for (const [k, v] of Object.entries(n)) {
          if (k === 'generators') v.forEach((g, i) => { walk(g.target, n.type, fn); if (i) walk(g.iter, n.type, fn); walk(g.ifs, n.type, fn); });
          else if (k !== 'loc' && k !== 'end' && k !== 'range') walk(v, n.type, fn);
        }
        return;
    }
    for (const [k, v] of Object.entries(n)) if (k !== 'loc' && k !== 'end' && k !== 'range') walk(v, where, fn);
  };
  walk(program.body, 'module', 'none');
}
