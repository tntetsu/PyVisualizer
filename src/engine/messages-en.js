/**
 * messages-en.js — エラーメッセージの英語化（ADR-010）
 *
 * PyVisualizer のエンジンは、エラーメッセージを初学者向けの日本語で作る。英語表示のときは、ここで既知の文型を
 * 英語に置き換える（JSVisualizer の ADR-046 と同じ方式）。英語の文面は、なるべく CPython 3.12 のメッセージと同じにする。
 * CPython にない PyVisualizer 固有のもの（入力欄・import できるモジュール・未対応の構文）は説明文にする。
 *
 * - 表示：言語プロファイルの localizeError()（src/lang/python.js）が、エラーの表示欄の文字列を置き換える
 * - 実行時：英語表示で実行したときは、except で捕まえた例外の str(e)（args）も英語にする（objects.js の toPyException）
 * - 文型が見つからない本文（raise で書いたメッセージなど）はそのまま返す
 * - エンジンのメッセージを増やしたら、ここにも文型を足す
 *   （tests/messages-en.test.js がエンジンのソースから日本語のメッセージを集めて、漏れを検出する）
 */

/** 実行中のメッセージの言語（runPython が実行の間だけ設定する。except で捕まえた例外の str(e) に使う） */
let runtimeLang = 'ja';
/** @param {'ja'|'en'} lang */
export function setRuntimeLang(lang) { runtimeLang = lang === 'en' ? 'en' : 'ja'; }
/** 実行したときの表示言語（asyncio のプログラムの終わりの知らせに、日本語の説明を付けるか。ADR-020） */
export const getRuntimeLang = () => runtimeLang;
/** エンジンのメッセージの本文を、実行中の言語にする */
export const runtimeBody = (pyType, body) => (runtimeLang === 'en' ? bodyToEnglish(pyType, body) : body);

/**
 * デッドロックの説明（py-debugger.js の deadlockError）を英語にする。待っているもの「名前 → 待ち」を「、」で区切り、
 * そのあとに「。」で区切ったよくある原因の説明が続く（待ちの説明はもともと英語）
 */
function deadlockToEnglish(rest) {
  const [list, ...hints] = rest.split('。');
  const items = list.split('、').map(x => x.replace(' → ', ' waits for '));
  const en = hints.map((h) => {
    let m = h.match(/^(.+) は、自分が持っている Lock をもう一度 acquire\(\) しました（Lock は入り直せないので、同じスレッドで何度も取るなら RLock を使います）$/s);
    if (m) return `${m[1]} tried to acquire a Lock it already holds (a Lock is not reentrant; use RLock to acquire it again in the same thread)`;
    m = h.match(/^(.+) は (R?Lock) を持ったまま終わりました（with を使うと release\(\) を忘れません）$/s);
    if (m) return `${m[1]} finished while holding the ${m[2]} (a 'with' statement releases it for you)`;
    return h;
  });
  return `no thread can proceed (${items.join('; ')})${en.map(h => `. ${h}`).join('')}`;
}

const plural = (n, word) => `${n} ${word}${Number(n) === 1 ? '' : 's'}`;
const wasWere = (n) => (Number(n) === 1 ? 'was' : 'were');

/** datetime の型を作るときは、CPython の文面では関数の名前が出ない（timedelta は __new__。ADR-049） */
const clinicName = (f) => (['date', 'datetime', 'time'].includes(f) ? 'function' : f === 'timedelta' ? '__new__()' : `${f}()`);

/** 未対応の構文の名前（PyUnsupportedError の what） */
const UNSUPPORTED = [
  [/^式「(.*)」$/s,                     (x) => `the expression '${x}'`],
  [/^型注釈$/,                          () => 'type annotations'],
  [/^基底クラスの指定「(.*)」$/s,        (x) => `the base class specification '${x}'`],
  [/^クラス (\S+) の特殊メソッド (\w+)$/,  (c, m) => `the special method ${c}.${m}`],   // ADR-051
  [/^str\.(translate|format_map)\(\) に dict 以外(?:の表)?を渡す形$/, (m) => `passing something other than a dict to str.${m}()`],   // ADR-052
  [/^関数に属性を付ける書き方$/,          () => 'setting attributes on a function'],
  [/^モジュールの属性への代入$/,          () => 'assigning to a module attribute'],
  [/^type 文$/,                         () => "the 'type' statement"],
  [/^with の as に \( \) で複数の名前を書く形$/, () => "a parenthesized target after 'as' in a 'with' statement"],
  [/^register\(\) で、型注釈「(.*)」から型を決める形$/s, (t) => `deriving the type from the annotation '${t}' in register()`],   // ADR-030
  [/^組み込みの型 (\S+) を基底にするクラス$/, (t) => `a class with the built-in type ${t} as a base`],   // ADR-029
  [/^with 文$/,                         () => "the 'with' statement"],
  [/^この形のモジュール名$/,              () => 'this form of module name'],
  [/^ドットを含む名前$/,                  () => 'names containing dots'],
  [/^この形の from … import$/,          () => 'this form of from … import'],
  [/^del の対象「(.*)」$/s,             (x) => `deleting '${x}'`],
  [/^match 文$/,                        () => "the 'match' statement"],
  [/^デコレーター$/,                     () => 'decorators'],
  [/^文「(.*)」$/s,                     (x) => `the statement '${x}'`],
  [/^引数「(.*)」$/s,                   (x) => `the parameter '${x}'`],
  [/^引数の型注釈$/,                     () => 'parameter type annotations'],
  [/^async の内包表記（内包表記の中の (await|async for)）$/, (w) => `async comprehensions (${w === 'await' ? 'await' : "'async for'"} inside a comprehension)`],
  [/^async ジェネレーター（async def の中の yield）$/, () => "async generators ('yield' inside 'async def')"],
  [/^f 文字列の !r などの変換$/,          () => 'conversions such as !r in f-strings'],
  [/^複素数$/,                          () => 'complex numbers'],
  [/^bytes$/,                           () => 'bytes'],
  [/^except\*$/,                        () => "'except*'"],
  [/^型引数（\[T\]）$/,                  () => 'type parameters ([T])'],
  [/^リストの中の \*$/,                  () => '* inside a list'],
  [/^辞書の \*\* 展開$/,                 () => '** unpacking inside a dict'],
  [/^@ 演算子$/,                         () => "the '@' operator"],
  [/^この形のスライス$/,                  () => 'this form of slice'],
  [/^この形の辞書の内包表記$/,            () => 'this form of dict comprehension'],
  [/^集合の中の \*$/,                    () => '* inside a set'],
  [/^デコレーター「(.*)」$/s,             (x) => `the decorator '${x}'`],
  [/^パターン「(.*)」$/s,                 (x) => `the pattern '${x}'`],
  [/^lambda の中の (yield(?: from)?)$/,   (w) => `'${w}' inside lambda`],
  [/^enum\.(\w+)$/,                       (x) => `enum.${x}`],   // ADR-021
  [/^Enum\(…\) で列挙型を作る書き方$/,     () => 'creating an enum by calling Enum(…)'],
  [/^ABCMeta 以外の metaclass$/,           () => 'metaclasses other than ABCMeta'],
  [/^(field|dataclass|namedtuple)\(\) の引数 (\w+)$/, (f, k) => `the ${f}() argument '${k}'`],   // namedtuple は ADR-023
  [/^NamedTuple とほかの基底クラスを一緒に書く形$/, () => 'NamedTuple with other base classes'],   // ADR-023
  [/^NamedTuple\(名前, \[\(フィールド, 型\), …\]\) 以外の呼び方$/, () => 'calling NamedTuple() other than NamedTuple(name, [(field, type), ...])'],   // ADR-023
];

/**
 * 本文全体に一致させる文型と英訳。[例外の型（null ならどれでも）, 文型, 英訳]。
 * 同じ日本語で型によって英語が違うもの（モジュールに名前がない：ImportError と AttributeError）は型で分ける。
 * @type {Array<[string|null, RegExp, (...groups: string[]) => string]>}
 */
const PATTERNS = [
  // ── 構文エラー（parse.js） ──
  [null, /^インデントにタブと空白が混ざっています（どちらかに統一してください）$/, () => 'inconsistent use of tabs and spaces in indentation'],
  [null, /^「:」の次の行はインデント（字下げ）が必要です$/, () => 'expected an indented block'],
  [null, /^行末に「:」がありません$/,                     () => "expected ':'"],
  [null, /^予期しないインデントがあります（前の行と同じ深さにそろえてください）$/, () => 'unexpected indent'],
  [null, /^インデントの深さが、外側のどの行ともそろっていません$/, () => 'unindent does not match any outer indentation level'],
  [null, /^対応する if がない (.*) があります$/s,          () => 'invalid syntax'],
  [null, /^条件で等しいかを調べるときは「=」ではなく「==」を使います$/, () => "invalid syntax. Maybe you meant '==' or ':=' instead of '='?"],
  [null, /^Python ではブロックを \{ \} ではなく「:」とインデントで表します$/, () => "invalid syntax (Python uses ':' and indentation instead of { } for blocks)"],
  [null, /^文字列の引用符が閉じていません$/,               () => 'unterminated string literal'],
  [null, /^print の後に \( \) がありません（print\(…\) と書きます）$/, () => "Missing parentheses in call to 'print'. Did you mean print(...)?"],   // ADR-051
  [null, /^閉じ括弧が多すぎます$/,                         () => 'unmatched closing bracket'],
  [null, /^括弧が閉じていません$/,                         () => 'bracket was never closed'],
  [null, /^書き方に誤りがあります$/,                       () => 'invalid syntax'],
  // yield を書ける所（ADR-018）
  [null, /^関数の外では (.+?) は使えません（yield は関数の本体に書きます）$/, (w) => `'${w}' outside function`],
  // await・async for・async with を書ける所（ADR-020）
  [null, /^関数の外では await は使えません（await は async def の本体に書きます）$/, () => "'await' outside function"],
  [null, /^(.+?) は async def の関数の中でだけ使えます$/, (w) => `'${w}' outside async function`],
  [null, /^async の内包表記（中に await のある内包表記）は async def の中でだけ使えます$/, () => 'asynchronous comprehension outside of an asynchronous function'],
  [null, /^(.+)の中では (.+?) は使えません$/s,
    (c, w) => `'${w}' inside ${{ リストの内包表記: 'list comprehension', 集合の内包表記: 'set comprehension', 辞書の内包表記: 'dict comprehension', ジェネレーター式: 'generator expression' }[c] ?? c}`],
  [null, /^括弧のないジェネレーター式は、ほかの引数と並べられません（ジェネレーター式を \( \) で囲みます）$/, () => 'Generator expression must be parenthesized'],
  [null, /^0 で始まる整数は書けません（8 進数は 0o を付けます）$/,
    () => 'leading zeros in decimal integer literals are not permitted; use an 0o prefix for octal integers'],
  [null, /^(.*?) ?はまだ対応していません$/s, (what) => {
    for (const [re, en] of UNSUPPORTED) { const m = what.match(re); if (m) return `${en(...m.slice(1))} is not supported yet`; }
    return null;
  }],

  // ── 名前・スコープ ──
  [null, /^'(.*)' という名前は定義されていません$/s,        (n) => `name '${n}' is not defined`],
  [null, /^ローカル変数 '(.*)' に値を入れる前に使っています$/s,
    (n) => `cannot access local variable '${n}' where it is not associated with a value`],
  [null, /^nonlocal '(.*)' に対応する外側の変数がありません$/s, (n) => `no binding for nonlocal '${n}' found`],

  // ── 演算 ──
  [null, /^0 で割ることはできません$/,                     () => 'division by zero'],
  // 0 で割ったときの文面は、演算と型で変わる（CPython 3.12。interpreter.js の ZERO_DIV_MESSAGES）
  [null, /^0 で割ることはできません（小数の割り算）$/,       () => 'float division by zero'],
  [null, /^0 で割ることはできません（整数の切り捨て除算）$/, () => 'integer division or modulo by zero'],
  [null, /^0 で割ることはできません（小数の切り捨て除算）$/, () => 'float floor division by zero'],
  [null, /^0 で割った余りは求められません（整数）$/,        () => 'integer modulo by zero'],
  [null, /^0 で割った余りは求められません（小数）$/,        () => 'float modulo'],
  [null, /^0 で割ることはできません（小数の divmod\(\)）$/, () => 'float divmod()'],
  [null, /^0 で割ることはできません（timedelta）$/,          () => 'integer division or modulo by zero'],
  [null, /^0 を負の数で累乗することはできません$/,          () => '0.0 cannot be raised to a negative power'],
  [null, /^シフトする量に負の数は使えません$/,              () => 'negative shift count'],
  [null, /^「(.*)」は (\S+) と (\S+) の組み合わせには使えません$/s,
    (op, a, b) => ((op === '+' || op === '+=') && ['str', 'list', 'tuple'].includes(a)
      ? `can only concatenate ${a} (not "${b}") to ${a}`
      : `unsupported operand type(s) for ${op}: '${a}' and '${b}'`)],
  [null, /^未知の比較演算子 (.*)$/s,                       (op) => `unknown comparison operator ${op}`],
  [null, /^(\S+) と (\S+) は「(.*)」で比べられません$/s,
    (a, b, op) => `'${op}' not supported between instances of '${a}' and '${b}'`],
  [null, /^単項の「(.*)」は (\S+) には使えません$/s,         (op, t) => `bad operand type for unary ${op}: '${t}'`],
  [null, /^文字列の in の左側は文字列でなければなりません（(.*)）$/s,
    (t) => `'in <string>' requires string as left operand, not ${t}`],

  // ── 添字・スライス・代入 ──
  [null, /^(\S+) の添字は整数でなければなりません（(\S+) が指定されました）$/,
    (t, k) => (t === 'str' ? `string indices must be integers, not '${k}'` : `${t} indices must be integers or slices, not ${k}`)],
  [null, /^(\S+) の範囲外の位置 (\S+) は変更・削除できません（長さ (\d+)）$/, (t) => `${t} assignment index out of range`],
  [null, /^(\S+) の範囲外の位置 (\S+) を指定しています（長さ (\d+)）$/,
    (t) => (t === 'str' ? 'string index out of range' : `${t} index out of range`)],
  [null, /^(\S+) には \[ \] で添字を付けられません$/,       (t) => `'${t}' object is not subscriptable`],
  [null, /^(\S+) の要素は変更できません$/,                 (t) => `'${t}' object does not support item assignment`],
  [null, /^(\S+) の要素は消せません$/,                     (t) => `'${t}' object doesn't support item deletion`],
  [null, /^スライスの step に 0 は使えません$/,             () => 'slice step cannot be zero'],
  [null, /^スライスの位置には整数か None を書きます$/,               () => 'slice indices must be integers or None or have an __index__ method'],
  [null, /^slice\.indices\(\) の長さに負の数は使えません$/,         () => 'length should not be negative'],
  [null, /^(\S+) はスライスできません$/,                    (t) => `'${t}' object is not subscriptable`],
  [null, /^値が多すぎて (\d+) 個の変数に分けられません（(\d+) 個）$/, (n) => `too many values to unpack (expected ${n})`],
  [null, /^値が足りず 少なくとも (\d+) 個の変数に分けられません（(\d+) 個）$/,
    (n, got) => `not enough values to unpack (expected at least ${n}, got ${got})`],
  [null, /^値が足りず (\d+) 個の変数に分けられません（(\d+) 個）$/,
    (n, got) => `not enough values to unpack (expected ${n}, got ${got})`],
  [null, /^ここには代入できません$/,                       () => 'cannot assign to expression'],
  [null, /^長さ (\d+) の拡張スライスに、長さ (\d+) の並びは代入できません$/,
    (a, b) => `attempt to assign sequence of size ${b} to extended slice of size ${a}`],
  [null, /^この形の複合代入はまだ対応していません$/,         () => 'this form of augmented assignment is not supported yet'],

  // ── 辞書・集合・反復 ──
  [null, /^(\S+) は辞書のキーに使えません（unhashable type: '(.*)'）$/s, (t) => `unhashable type: '${t}'`],
  [null, /^__hash__\(\) は整数を返さなければなりません$/,           () => '__hash__ method should return an integer'],
  [null, /^辞書にキー (.*) がありません$/s,                 (k) => k],   // CPython の KeyError の str はキーの repr
  [null, /^集合に (.*) がありません$/s,                     (k) => k],
  [null, /^(\S+) は繰り返し（for など）に使えません$/,       (t) => `'${t}' object is not iterable`],

  // ── 関数の呼び出し ──
  [null, /^(.*)\(\) の位置引数は (\d+)〜(\d+) 個ですが、(\d+) 個渡されました$/s,
    (f, a, b, m) => `${f}() takes from ${a} to ${b} positional arguments but ${m} ${wasWere(m)} given`],
  [null, /^(.*)\(\) の位置引数は (\d+) 個までですが、(\d+) 個渡されました$/s,
    (f, n, m) => `${f}() takes ${plural(n, 'positional argument')} but ${m} ${wasWere(m)} given`],
  [null, /^(.*)\(\) に (.*) という名前の引数はありません$/s, (f, k) => `${f}() got an unexpected keyword argument '${k}'`],
  [null, /^(.*)\(\) の引数 (.*) が 2 回指定されています$/s,  (f, k) => `${f}() got multiple values for argument '${k}'`],
  [null, /^(.*)\(\) のキーワード専用引数 '(.*)' が渡されていません$/s,
    (f, p) => `${f}() missing 1 required keyword-only argument: '${p}'`],
  [null, /^(.*)\(\) の引数 '(.*)' が渡されていません$/s,
    (f, p) => `${f}() missing 1 required positional argument: '${p}'`],
  [null, /^(\S+) は関数ではないので呼び出せません$/,         (t) => `'${t}' object is not callable`],
  [null, /^関数の呼び出しが (\d+) 段を超えました（再帰が止まっていない可能性があります）$/,
    () => 'maximum recursion depth exceeded'],
  [null, /^関数の呼び出しが深くなりすぎたため停止しました（組み込み関数（map・sorted など）に渡した関数や特殊メソッド（__str__ など）の中から呼び出しを重ねる再帰は、このツールでは Python 本体より浅い所で止まります）$/,
    () => 'maximum recursion depth exceeded (in this tool, recursion that keeps calling through functions passed to built-in functions (map, sorted, ...) or special methods such as __str__ stops earlier than in Python itself)'],
  [null, /^辞書の \*\* の後ろは辞書でなければなりません（(.*)）$/s, (t) => `'${t}' object is not a mapping`],   // {**a}（ADR-034）
  [null, /^\*\* の後ろは辞書でなければなりません（(.*)）$/s, (t) => `argument after ** must be a mapping, not ${t}`],
  [null, /^キーワード引数の名前は文字列でなければなりません$/, () => 'keywords must be strings'],
  [null, /^(.*)\(\) の引数は (\d+) 個ですが、(\d+) 個渡されました$/s,
    (f, n, m) => `${f}() takes exactly ${plural(n, 'argument')} (${m} given)`],
  [null, /^(.*)\(\) の引数は (\d+)〜(\d+) 個ですが、(\d+) 個渡されました$/s,
    (f, lo, hi, m) => `${f}() takes from ${lo} to ${hi} arguments (${m} given)`],

  // 組み込みの関数・メソッドの引数の決まり（signatures.js。ADR-049）
  [null, /^([\w.]+)\(\) の引数は 1 個です（(\d+) 個渡されました）$/, (f, n) => `${f}() takes exactly one argument (${n} given)`],
  [null, /^([\w.]+) の引数は (\d+) 個です（(\d+) 個渡されました）$/, (f, n, g) => `${f} expected ${plural(n, 'argument')}, got ${g}`],
  [null, /^([\w.]+) の引数は (\d+) 個以上です（(\d+) 個渡されました）$/, (f, n, g) => `${f} expected at least ${plural(n, 'argument')}, got ${g}`],
  [null, /^([\w.]+) の引数は (\d+) 個までです（(\d+) 個渡されました）$/, (f, n, g) => `${f} expected at most ${plural(n, 'argument')}, got ${g}`],
  [null, /^([\w.]+)\(\) の引数はちょうど (\d+) 個です（(\d+) 個渡されました）$/, (f, n, g) => `${f}() takes exactly ${plural(n, 'argument')} (${g} given)`],
  [null, /^([\w.]+)\(\) の引数は (\d+) 個以上です（(\d+) 個渡されました）$/, (f, n, g) => `${f}() takes at least ${plural(n, 'argument')} (${g} given)`],
  [null, /^([\w.]+)\(\) の引数は (\d+) 個までです（(\d+) 個渡されました）$/, (f, n, g) => `${clinicName(f)} takes at most ${plural(n, 'argument')} (${g} given)`],
  [null, /^([\w.]+)\(\) の位置引数は (\d+) 個以上です（(\d+) 個渡されました）$/, (f, n, g) => `${f}() takes at least ${plural(n, 'positional argument')} (${g} given)`],
  [null, /^(date|datetime|time|replace)\(\) の位置引数は (\d+) 個までです（(\d+) 個渡されました）$/, (f, n, g) => `${clinicName(f)} takes at most ${plural(n, 'positional argument')} (${g} given)`],
  [null, /^([\w.]+)\(\) は位置引数を受け取りません$/,          (f) => `${f}() takes no positional arguments`],
  [null, /^([\w.]+)\(\) の引数 '(\w+)' が、位置（(\d+) 番目）と名前の両方で渡されています$/, (f, k, i) => `argument for ${clinicName(f)} given by name ('${k}') and position (${i})`],
  [null, /^([\w.]+)\(\) に '(\w+)' という名前付きの引数は使えません$/, (f, k) => `'${k}' is an invalid keyword argument for ${clinicName(f) === 'function' ? 'this function' : clinicName(f)}`],
  [null, /^enumerate\(\) に引数 'iterable'（1 番目）がありません$/, () => "enumerate() missing required argument 'iterable'"],
  [null, /^([\w.]+)\(\) に引数 '(\w+)'（(\d+) 番目）がありません$/, (f, a, n) => `${clinicName(f)} missing required argument '${a}' (pos ${n})`],
  [null, /^([\w.]+)\(\) の引数 ('\w+'(?:・'\w+')+) の (\d+) 個が渡されていません$/, (f, names, n) => {
    const list = names.split('・');
    return `${f}() missing ${n} required positional arguments: ${list.length === 2 ? list.join(' and ') : `${list.slice(0, -1).join(', ')}, and ${list[list.length - 1]}`}`;
  }],
  [null, /^([\w.]+)\(\) の引数 (\d+) 番目 はまだ対応していません$/, (f, n) => `argument ${n} of ${f}() is not supported yet`],
  [null, /^([\w.]+)\(\) の引数 (\w+) はまだ対応していません$/, (f, k) => `the '${k}' argument of ${f}() is not supported yet`],
  [null, /^type\(\) の引数は 1 個か 3 個です$/,                 () => 'type() takes 1 or 3 arguments'],
  [null, /^type\(\) でクラスを作る形（引数 3 個）はまだ対応していません$/, () => 'creating a class with type() (3 arguments) is not supported yet'],
  [null, /^引数が 1 個の super\(\) はまだ対応していません$/,      () => 'super() with one argument is not supported yet'],
  [null, /^map\(\) には引数が 2 個以上必要です$/,               () => 'map() must have at least two arguments.'],
  [null, /^引数が 2 個の iter\(\) の最初の引数には、呼び出せるものを渡します$/, () => 'iter(object, sentinel): object must be callable'],
  [null, /^(\S+)\(\) に値を 2 個以上渡すときは、default を指定できません$/, (f) => `Cannot specify a default for ${f}() with multiple positional arguments`],
  [null, /^print\(\) の (\S+) には文字列か None を渡します（(\S+) が渡されました）$/, (k, t) => `${k} must be None or a string, not ${t}`],
  [null, /^zip\(\) の 2 番目の引数が、1 番目の引数より(\S+)です$/, (how) => `zip() argument 2 is ${how === '短い' ? 'shorter' : 'longer'} than argument 1`],
  [null, /^zip\(\) の (\d+) 番目の引数が、1〜(\d+) 番目の引数より(\S+)です$/, (n, m, how) => `zip() argument ${n} is ${how === '短い' ? 'shorter' : 'longer'} than arguments 1-${m}`],
  [null, /^int\(\) の基数は 2〜36 か 0 にします$/,              () => 'int() base must be >= 2 and <= 36, or 0'],
  [null, /^int\(\) に基数だけが渡されています（文字列が要ります）$/, () => 'int() missing string argument'],
  [null, /^int\(\) に基数を渡すときは、最初の引数を文字列にします$/, () => "int() can't convert non-string with explicit base"],
  [null, /^引数が 3 個の pow\(\) には、整数だけを渡します$/,     () => 'pow() 3rd argument not allowed unless all arguments are integers'],
  [null, /^文字列を渡します（(\S+) が渡されました）$/,           (t) => `must be str, not ${t}`],
  [null, /^区切り文字に空の文字列は使えません$/,                 () => 'empty separator'],
  [null, /^区切り文字には文字列か None を渡します（(\S+) が渡されました）$/, (t) => `must be str or None, not ${t}`],
  [null, /^replace\(\) の (\d) 番目の引数には文字列を渡します（(\S+) が渡されました）$/, (n, t) => `replace() argument ${n} must be str, not ${t}`],
  [null, /^(\S+)\(\) の最初の引数には、文字列か文字列のタプルを渡します（(\S+) が渡されました）$/, (f, t) => `${f} first arg must be str or a tuple of str, not ${t}`],
  [null, /^(\S+)\(\) のタプルには文字列だけを入れます（(\S+) が入っています）$/, (f, t) => `tuple for ${f} must only contain str, not ${t}`],
  [null, /^(\S+)\(\) の引数には文字列か None を渡します$/, (f) => `${f} arg must be None or str`],
  [null, /^埋める文字には文字列を渡します（(\S+) が渡されました）$/, (t) => `The fill character must be a unicode character, not ${t}`],
  [null, /^埋める文字は 1 文字にします$/,                       () => 'The fill character must be exactly one character long'],
  [null, /^index\(\) の範囲には整数を書きます$/,                () => 'slice indices must be integers or have an __index__ method'],
  [null, /^タプルの中にその値がありません$/,                     () => 'tuple.index(x): x not in tuple'],
  [null, /^(.*) は deque にありません$/s,                        (v) => `${v} is not in deque`],
  [null, /^isoformat\(\) の timespec には文字列を渡します（(\S+) が渡されました）$/, (t) => `isoformat() argument 'timespec' must be str, not ${t}`],
  [null, /^isoformat\(\) の timespec に使えない値です$/,        () => 'Unknown timespec value'],
  [null, /^isoformat\(\) の sep には 1 文字の文字列を渡します（(\S+) が渡されました）$/, (t) => `isoformat() argument 1 must be a unicode character, not ${t}`],
  [null, /^weights と cum_weights は、どちらか 1 つだけを渡します$/, () => 'Cannot specify both weights and cumulative weights'],

  // ── クラス・例外 ──
  [null, /^__init__\(\) は None を返さなければなりません$/,  () => '__init__() should return None'],
  [null, /^(\S+)\(\) はキーワード引数を受け取りません$/,       (c) => `${c}() takes no keyword arguments`],   // ADR-025
  [null, /^(\S+)\(\) は引数を受け取りません（(\d+) 個渡されました）$/, (c, n) => `${c}() takes no arguments (${n} given)`],   // int・float のメソッド（ADR-025）
  [null, /^(.*)\(\) は引数を受け取りません$/s,               (c) => `${c}() takes no arguments`],
  [null, /^except の後ろには例外のクラスを書きます$/,
    () => 'catching classes that do not inherit from BaseException is not allowed'],
  [null, /^基底クラスには クラスを書きます（(.*) が書かれています）$/s, (t) => `bases must be classes, not ${t}`],
  [null, /^クラス (.*) の基底クラスの順序が矛盾しています（MRO を作れません）$/s,
    (c) => `Cannot create a consistent method resolution order (MRO) for bases of ${c}`],
  [null, /^投げ直す例外がありません（raise だけの文は except の中で使います）$/, () => 'No active exception to reraise'],
  [null, /^raise できるのは例外だけです（(.*)）$/s,          () => 'exceptions must derive from BaseException'],
  [null, /^(\S+) はまだ評価できません$/,                    (t) => `${t} cannot be evaluated yet`],

  // ── 属性・モジュール ──
  [null, /^(.*) の property '(.*)' には代入できません（setter がありません）$/s, (c, n) => `property '${n}' of '${c}' object has no setter`],
  [null, /^(.*) の property '(.*)' は読み出せません（getter がありません）$/s, (c, n) => `property '${n}' of '${c}' object has no getter`],
  [null, /^(\S+) は with で使えません（__enter__ と __exit__ がありません）$/, (t) => `'${t}' object does not support the context manager protocol`],
  [null, /^(.*)\(\) のパターンの位置引数は 1 つまでです$/s,          (c) => `${c}() accepts 1 positional sub-pattern`],
  [null, /^(.*)\(\) のパターンに位置引数を使うには __match_args__ が必要です$/s, (c) => `${c}() accepts 0 positional sub-patterns`],
  [null, /^open\(\) によるファイルの読み書きはまだ対応していません（データはプログラムの中に書いてください）$/,
    () => 'reading and writing files with open() is not supported yet (write the data in the program)'],
  [null, /^super\(\) の先に (.*) という属性はありません$/s,   (n) => `'super' object has no attribute '${n}'`],
  [null, /^クラス (\S+) に (.*) という属性はありません$/s,     (c, n) => `type object '${c}' has no attribute '${n}'`],
  [null, /^(\S+) に (.*) という属性はありません$/s,           (t, n) => `'${t}' object has no attribute '${n}'`],
  [null, /^(\S+) には属性を追加できません$/,                  (t) => `cannot set attributes on '${t}' objects`],
  ['ImportError', /^モジュール '(.*)' に (.*) はありません$/s, (m, n) => `cannot import name '${n}' from '${m}'`],
  [null, /^vars\(\) の引数には __dict__ のあるもの（インスタンスなど）を渡します$/, () => 'vars() argument must have __dict__ attribute'],   // ADR-027
  [null, /^(aiter|anext)\(\) はまだ対応していません$/,         (f) => `${f}() is not supported yet`],
  [null, /^functools\.partialmethod はまだ対応していません$/,  () => 'functools.partialmethod is not supported yet'],
  [null, /^singledispatchmethod を classmethod・staticmethod に重ねる形はまだ対応していません$/, () => 'singledispatchmethod over classmethod or staticmethod is not supported yet'],
  [null, /^dir\(\) に組み込みの値（(.+)）を渡す形はまだ対応していません$/, (t) => `dir() of a built-in value ('${t}') is not supported yet`],
  [null, /^dir\(\) にクラス (\S+) とそのインスタンスを渡す形はまだ対応していません（.*）$/s,
    (c) => `dir() of class '${c}' or its instances is not supported yet (enums mixed with int or str, named tuples, classes with __slots__, etc.)`],
  [null, /^クラスの本体の中の (\S+)\(\) はまだ対応していません$/, (f) => `${f}() in a class body is not supported yet`],
  [null, /^globals\(\) に文字列でないキー（(.*)）を入れる形はまだ対応していません$/s, (k) => `non-string key ${k} in globals() is not supported yet`],
  [null, /^vars\(\) に(クラス|モジュール|列挙型のメンバー)を渡す形はまだ対応していません$/, (w) => `vars() of a ${{'クラス': 'class', 'モジュール': 'module', '列挙型のメンバー': 'enum member'}[w]} is not supported yet`],
  [null, /^__dict__ に文字列でないキー（(.*)）を入れる形はまだ対応していません$/s, (k) => `non-string key ${k} in __dict__ is not supported yet`],
  [null, /^(\S+) は型で選ぶための引数が 1 個以上要ります（引数がありません）$/, () => 'tuple index out of range'],   // singledispatchmethod（ADR-033）
  [null, /^(\S+) は位置引数が 1 個以上要ります$/,              (f) => `${f} requires at least 1 positional argument`],   // singledispatch（ADR-030）
  [null, /^register\(\) の最初の引数 (.*) は型ではありません$/s, (t) => `Invalid first argument to \`register()\`. ${t} is not a class or union type.`],
  [null, /^register\(\) の最初の引数 (.*) は型ではありません（型注釈もありません）$/s, (t) => `Invalid first argument to \`register()\`: ${t}. Use either \`@register(some_class)\` or plain \`@register\` on an annotated function.`],
  [null, /^register\(\) に渡した関数の引数 (\S+) の型注釈 (.*) は型ではありません$/s, (p, t) => `Invalid annotation for '${p}'. ${t} is not a class.`],
  [null, /^register\(\) の引数は 1〜2 個ですが、(\d+) 個渡されました$/, (n) => `register() takes from 1 to 2 positional arguments but ${n} were given`],
  [null, /^dispatch\(\) の引数 (.*) は型ではありません$/s,     (t) => `${t} is not a class`],
  [null, /^tee\(\) の n は 0 以上の整数です$/,                  () => 'n must be >= 0'],   // ADR-028
  [null, /^NaN は分数にできません$/,                         () => 'cannot convert NaN to integer ratio'],   // ADR-025
  [null, /^無限大は分数にできません$/,                       () => 'cannot convert Infinity to integer ratio'],
  [null, /^モジュール '(.*)' に (.*) はありません$/s,         (m, n) => `module '${m}' has no attribute '${n}'`],
  // 特殊メソッドと str・dict・math（ADR-052）
  [null, /^クラス (\S+) には \[ \] で添字を付けられません$/, (c) => `type '${c}' is not subscriptable`],
  [null, /^int\(\) には数か文字列を渡します（(.*) が渡されました）$/, (t) => `int() argument must be a string, a bytes-like object or a real number, not '${t}'`],
  [null, /^float\(\) には数か文字列を渡します（(.*) が渡されました）$/, (t) => `float() argument must be a string or a real number, not '${t}'`],
  [null, /^(\S+) には (__round__|__trunc__) がないので使えません$/, (t, m) => `type ${t} doesn't define ${m} method`],
  [null, /^(\S+) は逆の順に取り出せません$/, (t) => `'${t}' object is not reversible`],
  [null, /^(\w+) は整数を返さなければなりません（(.*) が返されました）$/, (n, t) => `${n} returned non-int (type ${t})`],
  [null, /^(\S+)\.__float__ は小数を返さなければなりません（(.*) が返されました）$/, (c, t) => `${c}.__float__ returned non-float (type ${t})`],
  [null, /^object\.__init__\(\) にはインスタンスのほかに引数を渡せません$/, () => 'object.__init__() takes exactly one argument (the instance to initialize)'],
  [null, /^object\.__new__\(\) にはクラスのほかに引数を渡せません$/, () => 'object.__new__() takes exactly one argument (the type to instantiate)'],
  [null, /^object\.__new__\(\) の最初の引数にはクラスを渡します（(.*) が渡されました）$/, (t) => `object.__new__(X): X is not a type object (${t})`],
  [null, /^(\S+)\.__init_subclass__\(\) はキーワード引数を受け取りません$/, (c) => `${c}.__init_subclass__() takes no keyword arguments`],
  [null, /^(\w+)\.(\w+)\(\) には、最初の引数に \w+ の値を渡します$/, (t, m) => `unbound method ${t}.${m}() needs an argument`],
  [null, /^(\w+)\.(\w+)\(\) の最初の引数は \w+ でなければなりません（(.*) が渡されました）$/, (t, m, v) => `descriptor '${m}' for '${t}' objects doesn't apply to a '${v}' object`],
  [null, /^空の辞書から popitem\(\) しようとしました$/, () => "'popitem(): dictionary is empty'"],
  [null, /^str\.maketrans\(\) に引数を 1 個だけ渡すときは、辞書を渡します$/, () => 'if you give only one argument to maketrans it must be a dict'],
  [null, /^変換の表のキーの文字列は、1 文字でなければなりません$/, () => 'string keys in translate table must be of length 1'],
  [null, /^変換の表のキーは、文字列か整数でなければなりません$/, () => 'keys in translate table must be strings or integers'],
  [null, /^maketrans\(\) の (\d) 番目の引数には文字列を渡します（(.*) が渡されました）$/, (i, t) => (i === '1' ? 'first maketrans argument must be a string if there is a second argument' : `maketrans() argument ${i} must be str, not ${t}`)],
  [null, /^maketrans\(\) の最初の 2 つの引数は、同じ長さでなければなりません$/, () => 'the first two maketrans arguments must have equal length'],
  [null, /^変換の表の値は、整数・None・文字列のどれかでなければなりません$/, () => 'character mapping must return integer, None or str'],
  [null, /^変換の表の値が、文字の番号の範囲（0x110000 未満）にありません$/, () => 'character mapping must be in range(0x110000)'],
  [null, /^math\.dist\(\) の 2 つの点は、同じ次元でなければなりません$/, () => 'both points must have the same number of dimensions'],
  // まだ対応していない名前と、書き間違い（ADR-051）
  [null, /^モジュール '(.*)' は Python にはありますが、まだ対応していません（PyVisualizer で import できるのは (.*) です）$/s,
    (m, list) => `No module named '${m}' (it exists in Python, but it is not supported yet; PyVisualizer can import only ${list.split('・').join(', ')})`],
  [null, /^モジュール '(.*)' が見つかりません。つづりを確かめてください。別に入れて使うライブラリなら、まだ対応していません（PyVisualizer で import できるのは (.*) です）$/s,
    (m, list) => `No module named '${m}' (check the spelling; third-party libraries are not supported yet; PyVisualizer can import only ${list.split('・').join(', ')})`],
  [null, /^組み込みの (\w+) は Python にはありますが、まだ対応していません$/, (n) => `the built-in '${n}' exists in Python, but it is not supported yet`],
  [null, /^(\S+) は Python にはありますが、まだ対応していません$/, (n) => `'${n}' exists in Python, but it is not supported yet`],

  // ── 組み込み関数・メソッド（builtins.js） ──
  [null, /^isinstance\(\) の 2 番目の引数は、クラスか型（またはそのタプル）です$/,
    () => 'isinstance() arg 2 must be a type, a tuple of types, or a union'],
  [null, /^issubclass\(\) の最初の引数はクラスです$/,         () => 'issubclass() arg 1 must be a class'],
  [null, /^(min|max)\(\) に空の並びが渡されました$/,        (f) => `${f}() iterable argument is empty`],
  [null, /^(.*)\(\) に空の並びが渡されました$/s,               (f) => `${f}() arg is an empty sequence`],
  [null, /^書式指定「(.*)」は (\S+) の値に使えない形です$/s,     (s, t) => `Invalid format specifier '${s}' for object of type '${t}'`],
  [null, /^書式「(.*)」は (\S+) の値には使えません$/s,         (c, t) => `Unknown format code '${c}' for object of type '${t}'`],
  [null, /^書式「(.*)」に桁区切り「(.)」は付けられません$/s,     (c, g) => `Cannot specify '${g}' with '${c}'.`],
  [null, /^文字列の書式に符号は付けられません$/,               () => 'Sign not allowed in string format specifier'],
  [null, /^文字列の書式に z は付けられません$/,                () => 'Negative zero coercion (z) not allowed in string format specifier'],
  [null, /^文字列の書式に # は付けられません$/,                () => 'Alternate form (#) not allowed in string format specifier'],
  [null, /^文字列の書式に「=」の揃えは使えません$/,            () => "'=' alignment not allowed in string format specifier"],
  [null, /^整数の書式に z は付けられません$/,                  () => 'Negative zero coercion (z) not allowed in integer format specifier'],
  [null, /^整数の書式「c」に符号は付けられません$/,            () => "Sign not allowed with integer format specifier 'c'"],
  [null, /^整数の書式「c」に # は付けられません$/,             () => "Alternate form (#) not allowed with integer format specifier 'c'"],
  [null, /^(.+) の値に書式指定「(.*)」は付けられません$/s,       (t) => `unsupported format string passed to ${t}.__format__`],
  [null, /^__format__ は文字列を返します（(\S+) が返されました）$/, (t) => `__format__ must return a str, not ${t}`],
  [null, /^整数の書式に精度（\.(\d+)）は指定できません$/,        () => 'Precision not allowed in integer format specifier'],
  [null, /^書式「c」に使える文字の番号の範囲外です（(.*)）$/s,   () => '%c arg not in range(0x110000)'],
  [null, /^(.*) は (\d+) 進数の整数に変換できません$/s,          (r, b) => `invalid literal for int() with base ${b}: ${r}`],
  [null, /^書式の名前 (.*) に対応する引数がありません$/s,         (k) => k],   // KeyError の str はキーの repr
  [null, /^書式の \{\} に対して引数が足りません$/,              () => 'Replacement index out of range for positional args tuple'],
  [null, /^__iter__\(\) が返した (\S+) はイテレーターではありません$/, (t) => `iter() returned non-iterator of type '${t}'`],
  [null, /^(\S+) はイテレーターではありません$/,                 (t) => `'${t}' object is not an iterator`],
  [null, /^pow\(\) の 3 番目の引数に 0 は使えません$/,           () => 'pow() 3rd argument cannot be 0'],
  [null, /^pow\(\) の底が、法に対して逆元を持ちません$/,         () => 'base is not invertible for the given modulus'],
  [null, /^文字列の中に (.*) が見つかりません$/s,                 () => 'substring not found'],
  [null, /^% 書式に対して値が足りません$/,                     () => 'not enough arguments for format string'],
  [null, /^% 書式に対して値が多すぎます$/,                     () => 'not all arguments converted during string formatting'],
  [null, /^%\(名前\)s の形の書式には辞書が必要です$/,         () => 'format requires a mapping'],
  [null, /^%(\S) には数が必要です（(\S+) が渡されました）$/,    (c, t) => `%${c} format: a real number is required, not ${t}`],
  [null, /^%(\S) には整数が必要です（(\S+) が渡されました）$/,  (c, t) => `%${c} format: an integer is required, not ${t}`],
  [null, /^属性の名前は文字列でなければなりません（(\S+) が渡されました）$/, (t) => `attribute name must be string, not '${t}'`],
  [null, /^(.*) には整数が必要です（(\S+) が渡されました）$/s, (_, t) => `'${t}' object cannot be interpreted as an integer`],
  [null, /^(\S+) には len\(\) を使えません$/,                   (t) => `object of type '${t}' has no len()`],
  [null, /^range\(\) の step に 0 は使えません$/,               () => 'range() arg 3 must not be zero'],
  [null, /^(\S+) には abs\(\) を使えません$/,                   (t) => `bad operand type for abs(): '${t}'`],
  [null, /^sum\(\) は数値の並びにしか使えません（(\S+) が含まれています）$/,
    (t) => `unsupported operand type(s) for +: 'int' and '${t}'`],
  [null, /^(.*) は整数に変換できません$/s, (r) => (/^-?inf$/.test(r) ? 'cannot convert float infinity to integer'
    : r === 'nan' ? 'cannot convert float NaN to integer' : `invalid literal for int() with base 10: ${r}`)],
  [null, /^(.*) は小数に変換できません$/s,                     (r) => `could not convert string to float: ${r}`],
  [null, /^辞書の更新の並びの (\d+) 番目の要素の長さが (\d+) です（\(キー, 値\) の 2 つ組でなければなりません）$/,
    (i, n) => `dictionary update sequence element #${i} has length ${n}; 2 is required`],
  [null, /^辞書の更新の並びの (\d+) 番目の要素 .* は \(キー, 値\) の組に変換できません$/s,
    (i) => `cannot convert dictionary update sequence element #${i} to a sequence`],
  [null, /^(\S+)\(\) は位置引数を 1 個までしか受け取りません（(\d+) 個渡されました）$/,
    (f, n) => `${f} expected at most 1 argument, got ${n}`],
  [null, /^ord\(\) には 1 文字の文字列が必要です$/,             () => 'ord() expected a character'],
  [null, /^(\S+) は呼び出せません$/,                           (t) => `cannot create '${t}' instances`],
  [null, /^super\(\) は、クラスの中で定義したメソッドの中で使います$/, () => 'super(): no arguments'],
  [null, /^super\(\) を使うメソッドには self の引数が必要です$/,     () => 'super(): no arguments'],
  [null, /^入力が足りません（画面の「入力」の欄に、input\(\) で読む行を書いてください）$/,
    () => 'EOF when reading a line (write the lines for input() in the "Input" box)'],
  [null, /^空のリストから pop\(\) しようとしました$/,           () => 'pop from empty list'],
  [null, /^pop\(\) の位置 (\S+) がリストの範囲外です$/,         () => 'pop index out of range'],
  [null, /^リストに (.*) がありません$/s,                       () => 'list.remove(x): x not in list'],
  [null, /^(.*) はリストにありません$/s,                        (r) => `${r} is not in list`],
  [null, /^join\(\) に文字列でない値（(\S+)）が含まれています$/, (t) => `sequence item: expected str instance, ${t} found`],
  [null, /^update\(\) には辞書を渡してください$/,               () => 'update() requires a dict'],
  [null, /^空の集合から pop\(\) しようとしました$/,             () => 'pop from an empty set'],

  // ── モジュール（lib/。ADR-013） ──
  [null, /^空の deque から (pop|popleft)\(\) しようとしました$/,      () => 'pop from an empty deque'],
  [null, /^有限でない数は statistics で使えません$/,                  () => 'statistics functions require finite numbers'],
  [null, /^statistics\.(\w+)\(\) には数のデータが必要です（(\S+) が含まれています）$/, (f, t) => `statistics.${f}() requires numeric data, not '${t}'`],
  [null, /^mode\(\) に空のデータが渡されました$/,                      () => 'no mode for empty data'],
  [null, /^(\w+)\(\) に空のデータが渡されました$/,                     (f) => `${f} requires at least one data point`],
  [null, /^(\w+)\(\) には少なくとも (\d+) 個のデータが必要です$/,      (f) => `${f} requires at least two data points`],
  [null, /^年 (-?\d+) は範囲外です（1〜9999）$/,                       (y) => `year ${y} is out of range`],
  [null, /^月は 1〜12 でなければなりません$/,                          () => 'month must be in 1..12'],
  [null, /^その月にない日です$/,                                       () => 'day is out of range for month'],
  [null, /^時は 0〜23 でなければなりません$/,                          () => 'hour must be in 0..23'],
  [null, /^分は 0〜59 でなければなりません$/,                          () => 'minute must be in 0..59'],
  [null, /^秒は 0〜59 でなければなりません$/,                          () => 'second must be in 0..59'],
  [null, /^マイクロ秒は 0〜999999 でなければなりません$/,              () => 'microsecond must be in 0..999999'],
  [null, /^timedelta の日数が範囲外です$/,                             () => 'days must have magnitude <= 999999999'],
  [null, /^strptime の書式 %(.) はまだ対応していません$/,              (c) => `the strptime directive '%${c}' is not supported yet`],
  [null, /^(.*) は書式 (.*) に合いません$/s,                           (d, f) => `time data ${d} does not match format ${f}`],
  [null, /^日付の書き方として正しくありません: (.*)$/s,                (s) => `Invalid isoformat string: ${s}`],
  [null, /^日付が範囲外です$/,                                         () => 'date value out of range'],
  [null, /^timedelta の (\w+) には数が必要です（(\S+) が渡されました）$/, (k, t) => `unsupported type for timedelta ${k} component: ${t}`],
  [null, /^time\.sleep\(\) には数が必要です（(\S+) が渡されました）$/, (t) => `'${t}' object cannot be interpreted as an integer`],
  [null, /^time\.sleep\(\) に負の数は使えません$/,                     () => 'sleep length must be non-negative'],
  [null, /^random\.(\w+)\(\) には list・tuple・文字列・range を渡します（(\S+) が渡されました）$/, (f, t) => `random.${f}() requires a list, tuple, str or range, not '${t}'`],
  [null, /^random\.seed\(\) には整数を渡してください（(\S+) はまだ対応していません）$/, (t) => `random.seed() accepts only integers in PyVisualizer ('${t}' is not supported yet)`],
  [null, /^random\.uniform\(\) には数が必要です（(\S+) が渡されました）$/, (t) => `random.uniform() requires numbers, not '${t}'`],
  [null, /^空の並びからは選べません$/,                                 () => 'Cannot choose from an empty sequence'],
  [null, /^random\.shuffle\(\) にはリストを渡します（(\S+) が渡されました）$/, (t) => `'${t}' object does not support item assignment`],
  [null, /^取り出す数が、並びの長さより大きいか負です$/,               () => 'Sample larger than population or is negative'],
  [null, /^重みの数が、並びの長さと違います$/,                         () => 'The number of weights does not match the population'],
  [null, /^重みの合計は 0 より大きくなければなりません$/,              () => 'Total of weights must be greater than zero'],
  [null, /^random\.(\w+)\(\) の範囲が空です（(.*)）$/s,                (_, r) => `empty range in randrange(${r})`],
  [null, /^random\.(\w+)\(\) の範囲が空です$/,                         () => 'empty range for randrange()'],
  [null, /^random\.randrange\(\) の step に 0 は使えません$/,          () => 'zero step for randrange()'],

  // ── ジェネレーター（ADR-018。interpreter.js） ──
  [null, /^ジェネレーターは実行中です（自分自身を next\(\) で進めようとしました）$/, () => 'generator already executing'],
  [null, /^動き始める前のジェネレーターに send\(\) で送れるのは None だけです（最初は next\(\) か send\(None\) で動かします）$/,
    () => "can't send non-None value to a just-started generator"],
  [null, /^ジェネレーターが GeneratorExit を無視しました（close\(\) のあとに yield しています）$/, () => 'generator ignored GeneratorExit'],
  [null, /^ジェネレーターの中で StopIteration が起きました$/,   () => 'generator raised StopIteration'],

  // ── スレッド（ADR-048。threads.js・lib/threading.js・py-debugger.js）。CPython 3.12 と同じ文面 ──
  [null, /^組み込みの関数（map・sorted など）が呼ぶ関数や、ジェネレーター・コルーチンの中では、まだスレッドを止められません（for 文で書き直します）$/,
    () => 'blocking a thread inside a function called by a built-in function (map, sorted, ...), a generator or a coroutine is not supported yet (use a for loop)'],
  [null, /^スレッドは 1 回だけ start\(\) できます$/,             () => 'threads can only be started once'],
  [null, /^start\(\) する前のスレッドは join\(\) できません$/,   () => 'cannot join thread before it is started'],
  [null, /^自分自身のスレッドは join\(\) できません（待ち続けて終わらなくなります）$/, () => 'cannot join current thread'],
  [null, /^持っていない RLock は release\(\) できません$/,       () => 'cannot release un-acquired lock'],
  [null, /^ロックされていない Lock は release\(\) できません$/,  () => 'release unlocked lock'],
  [null, /^Thread\.__init__\(\) が呼ばれていません（Thread を継いだクラスの __init__ では super\(\)\.__init__\(\) を呼びます）$/, () => 'thread.__init__() not called'],
  [null, /^Thread\(\) の位置引数は (\d+) 個までです（(\d+) 個渡されました）$/, (m, n) => `Thread.__init__() takes from 1 to ${Number(m) + 1} positional arguments but ${Number(n) + 1} were given`],
  [null, /^Thread\(\) に '(\w+)' というキーワード引数はありません$/, (k) => `Thread.__init__() got an unexpected keyword argument '${k}'`],
  [null, /^Thread\(\) の引数 '(\w+)' が 2 回渡されました$/,     (k) => `Thread.__init__() got multiple values for argument '${k}'`],
  [null, /^group 引数はまだ使えないので None にします$/,        () => 'group argument must be None for now'],
  [null, /^kwargs には辞書を渡します（(\S+) が渡されました）$/, (t) => `argument after ** must be a mapping, not ${t}`],
  [null, /^動き始めたスレッドの daemon は変えられません$/,      () => 'cannot set daemon status of active thread'],
  [null, /^(\w+)\(\) の timeout には数が必要です（(\S+) が渡されました）$/, (f, t) => `the timeout of ${f}() must be a number, not ${t}`],
  [null, /^acquire\(\) の timeout に使える負の数は -1（待ち続ける）だけです$/, () => 'timeout value must be positive'],
  [null, /^blocking=False のときは timeout を指定できません$/, () => "can't specify a timeout for a non-blocking call"],
  [null, /^(R?Lock)\(\) は引数を取りません$/,                    (n) => `${n}() takes no arguments`],
  [null, /^スレッドを動かす準備ができていません（評価器の誤り）$/, () => 'the thread scheduler is not ready (an error in PyVisualizer)'],
  ['Deadlock', /^どのスレッドも進めません（デッドロック）。待っているもの：(.*)$/s, (rest) => deadlockToEnglish(rest)],
  // 段階 2（Event・Condition・Semaphore・queue・concurrent.futures）
  [null, /^(\S+)\(\) の位置引数は (\d+) 個までです（(\d+) 個渡されました）$/, (f, m, n) => `${f}() takes at most ${m} positional arguments (${n} given)`],
  [null, /^(\S+)\(\) に '(\w+)' というキーワード引数はありません$/, (f, k) => `${f}() got an unexpected keyword argument '${k}'`],
  [null, /^(\S+)\(\) の引数 '(\w+)' が 2 回渡されました$/,       (f, k) => `${f}() got multiple values for argument '${k}'`],
  [null, /^(\S+)\(\) には (\w+) が必要です$/,                     (f, k) => `${f}() missing 1 required positional argument: '${k}'`],
  [null, /^(\S+)\(\) は引数を取りません$/,                        (f) => `${f}() takes no arguments`],
  [null, /^ロックを持っていない Condition は (wait|notify)\(\) できません（with cond: の中で呼びます）$/, (w) => `cannot ${w} on un-acquired lock`],
  [null, /^BoundedSemaphore を、acquire\(\) した回数より多く release\(\) しました$/, () => 'Semaphore released too many times'],
  [null, /^release\(\) の n は 1 以上にします$/,                  () => 'n must be one or more'],
  [null, /^(\S+)\(\) の value は 0 以上にします$/,                () => 'semaphore initial value must be >= 0'],
  [null, /^Condition\(\) の lock には Lock か RLock を渡します（(\S+) が渡されました）$/, (t) => `the lock of Condition() must be a Lock or an RLock, not ${t}`],
  [null, /^task_done\(\) を、get\(\) した回数より多く呼びました$/, () => 'task_done() called too many times'],
  [null, /^'timeout' には 0 以上の数を渡します$/,                () => "'timeout' must be a non-negative number"],
  [null, /^timeout には数が必要です（(\S+) が渡されました）$/,    (t) => `'<' not supported between instances of '${t}' and 'int'`],
  [null, /^キューを使う準備ができていません（評価器の誤り）$/,    () => 'the queue is not ready (an error in PyVisualizer)'],
  [null, /^shutdown\(\) した Executor には、新しい仕事を submit\(\) できません$/, () => 'cannot schedule new futures after shutdown'],
  [null, /^プログラムの終わりの後には、新しい仕事を submit\(\) できません$/, () => 'cannot schedule new futures after interpreter shutdown'],
  [null, /^(\S+)\(\) には Future の並びを渡します（(\S+) が入っていました）$/, (_f, t) => `'${t}' object has no attribute '_condition'`],
  [null, /^ThreadPoolExecutor の initializer はまだ対応していません$/, () => 'the initializer of ThreadPoolExecutor is not supported yet'],
  [null, /^max_workers は 1 以上にします$/,                      () => 'max_workers must be greater than 0'],
  [null, /^max_workers には整数が必要です（(\S+) が渡されました）$/, (t) => `'<=' not supported between instances of '${t}' and 'int'`],
  [null, /^return_when には ALL_COMPLETED・FIRST_COMPLETED・FIRST_EXCEPTION のどれかを渡します（(.+) が渡されました）$/, (v) => `Invalid return condition: ${v}`],

  // ── async／await と asyncio（ADR-020。interpreter.js・asyncio.js） ──
  [null, /^コルーチンは実行中です（自分自身を await しようとしました）$/, () => 'coroutine already executing'],
  [null, /^このコルーチンはもう ?(?:await しました|終わっています)（コルーチンは 1 回だけ await できます）$/, () => 'cannot reuse already awaited coroutine'],
  [null, /^コルーチンの中で StopIteration が起きました$/,       () => 'coroutine raised StopIteration'],
  [null, /^(\S+) は await できません（await できるのはコルーチン・タスク・Future です）$/, (t) => `object ${t} can't be used in 'await' expression`],
  [null, /^(\S+) は await できません（__await__ を持つ自作のクラスの await は、まだ対応していません）$/,
    (t) => `awaiting an object with a user-defined __await__ (${t}) is not supported yet`],
  [null, /^(\S+) は async with で使えません（__aenter__ と __aexit__ がありません）$/,
    (t) => `'${t}' object does not support the asynchronous context manager protocol`],
  [null, /^(\S+) は async for で使えません（__aiter__ がありません）$/, (t) => `'async for' requires an object with __aiter__ method, got ${t}`],
  [null, /^async for の __aiter__ が返した (\S+) には __anext__ がありません$/,
    (t) => `'async for' received an object from __aiter__ that does not implement __anext__: ${t}`],
  [null, /^すべてのタスクが待ったままで、進められるものがありません（Python 本体では、プログラムが止まったまま終わりません）$/,
    () => 'all tasks are waiting and none can proceed (CPython would wait here forever)'],
  [null, /^イベントループが動いていません（asyncio\.run\(\) で動かしたコルーチンの中で使います）$/, () => 'no running event loop'],
  [null, /^タスクにできるのはコルーチンだけです（(.*) が渡されました）$/s, (r) => `a coroutine was expected, got ${r}`],
  [null, /^asyncio\.run\(\) にはコルーチンを渡します（(.*) が渡されました）$/s, (r) => `a coroutine was expected, got ${r}`],
  [null, /^await できる物（コルーチン・タスク・Future）が必要です（(.*) が渡されました）$/s, () => 'An asyncio.Future, a coroutine or an awaitable is required'],
  [null, /^asyncio\.(\w+)\(\) の時間には数を渡します（(.*) が渡されました）$/s, (f, r) => `asyncio.${f}() needs a number of seconds (got ${r})`],
  [null, /^asyncio\.run\(\) は、動いているイベントループの中からは呼べません$/, () => 'asyncio.run() cannot be called from a running event loop'],
  [null, /^task_done\(\) を、取り出した数より多く呼びました（task_done\(\) called too many times）$/, () => 'task_done() called too many times'],
  [null, /^ロックを取っていないのに release\(\) を呼びました（Lock is not acquired\.）$/, () => 'Lock is not acquired.'],
  [null, /^TaskGroup に async with で入る前に create_task\(\) を呼びました$/, () => 'TaskGroup has not been entered'],
  [null, /^TaskGroup はもう終わっています$/,                   () => 'TaskGroup is finished'],
  [null, /^TaskGroup は取り消しの途中です$/,                   () => 'TaskGroup is shutting down'],
  [null, /^この TaskGroup にはもう入っています$/,               () => 'TaskGroup has already been entered'],
  [null, /^TaskGroup はタスクの中で使います$/,                 () => 'TaskGroup cannot determine the parent task'],
  [null, /^asyncio\.as_completed\(\) の timeout は、まだ対応していません$/, () => 'the timeout of asyncio.as_completed() is not supported yet'],
  [null, /^Queue の maxsize には整数を渡します（(.*) が渡されました）$/s, (r) => `the maxsize of Queue must be an integer (got ${r})`],

  // ── enum・dataclasses・abc（ADR-021。lib/classlib.js） ──
  [null, /^抽象クラス (\S+) はインスタンスを作れません（抽象メソッド (.*) を実装していません）$/s,
    (c, list) => `Can't instantiate abstract class ${c} without an implementation for abstract method${list.includes(',') ? 's' : ''} ${list}`],
  [null, /^列挙型のメンバー '(.*)' は、すでに (.*) として定義されています$/s, (n, v) => `'${n}' already defined as ${v}`],
  [null, /^メンバーのある列挙型 (.*) は継承できません（(.*)）$/s,    (b, e) => `${e} cannot extend ${b}`],
  [null, /^(.*) は (\S+) の値にありません$/s,                       (v, c) => `${v} is not a valid ${c}`],
  [null, /^列挙型 (\S+) に名前 (.*) のメンバーはありません$/s,      (_, k) => k],
  [null, /^@unique は列挙型のクラスに付けます（(.*) に付いています）$/s, (t) => `unique() must be applied to an Enum class, not ${t}`],
  [null, /^(.*) に同じ値のメンバーがあります: (.*)$/s,              (e, list) => `duplicate values found in ${e}: ${list}`],
  [null, /^列挙型のメンバー '(.*)' には代入できません$/s,            (n) => `cannot reassign member '${n}'`],
  [null, /^列挙型のメンバーの (\S+) には代入できません$/,           (n) => `<enum 'Enum'> cannot set attribute '${n}'`],
  [null, /^field\(\) の引数はキーワードで渡します$/,                () => 'field() takes 0 positional arguments'],
  [null, /^field\(\) に default と default_factory の両方は指定できません$/, () => 'cannot specify both default and default_factory'],
  [null, /^フィールド (\S+) の既定値に、変更できる値（(\S+)）は使えません（default_factory を使います）$/,
    (f, t) => `mutable default <class '${t}'> for field ${f} is not allowed: use default_factory`],
  [null, /^order=True には eq=True が必要です$/,                    () => 'eq must be true if order is true'],
  [null, /^既定値のない引数 '(.*)' が、既定値のある引数の後ろにあります$/s, (n) => `non-default argument '${n}' follows default argument`],
  [null, /^order=True のクラス (\S+) の (\S+) は書けません（自分で書くときは order=True を外します）$/,
    (c, m) => `Cannot overwrite attribute ${m} in class ${c}. Consider using functools.total_ordering`],
  [null, /^@dataclass はクラスに付けます（(.*) に付いています）$/s, (t) => `dataclass() must be applied to a class, not ${t}`],
  [null, /^frozen の dataclass のフィールド '(.*)' は変更できません$/s, (n) => `cannot assign to field '${n}'`],
  [null, /^frozen の dataclass のフィールド '(.*)' は消せません$/s,   (n) => `cannot delete field '${n}'`],
  [null, /^(\w+)\(\) には dataclass のインスタンスを渡します（(.*) が渡されました）$/s, (f) => `${f}() should be called on dataclass instances`],
  [null, /^fields\(\) には dataclass かそのインスタンスを渡します（(.*) が渡されました）$/s, () => 'must be called with a dataclass type or instance'],

  // ── IntEnum・StrEnum（lib/classlib.js。ADR-024） ──
  [null, /^列挙型 StrEnum の値 (.*) は文字列ではありません$/s,            (v) => `${v} is not a string`],
  // ── 名前付きタプル（lib/namedtuple.js。ADR-023） ──
  [null, /^名前付きタプルのフィールド \S+ には代入できません$/,             () => "can't set attribute"],
  [null, /^ないフィールドの名前です：(\[.*\])$/s,                         (l) => `Got unexpected field names: ${l}`],
  [null, /^引数は (\d+) 個ですが、(\d+) 個渡されました$/,                  (n, m) => `Expected ${n} arguments, got ${m}`],
  [null, /^型の名前とフィールドの名前には識別子を書きます（(.*)）$/s,        (n) => `Type names and field names must be valid identifiers: ${n}`],
  [null, /^型の名前とフィールドの名前にキーワードは使えません（(.*)）$/s,    (n) => `Type names and field names cannot be a keyword: ${n}`],
  [null, /^フィールドの名前を _ で始めることはできません（(.*)）$/s,         (n) => `Field names cannot start with an underscore: ${n}`],
  [null, /^フィールドの名前 (.*) が重なっています$/s,                        (n) => `Encountered duplicate field name: ${n}`],
  [null, /^フィールドの数より多くの既定値が渡されました$/,                   () => 'Got more default values than field names'],
  [null, /^既定値のないフィールド (\S+) は、既定値のあるフィールド (\S+) の後に書けません$/, (b, a) => `Non-default namedtuple field ${b} cannot follow default field ${a}`],
  [null, /^namedtuple\(\) の位置引数は 2 個ですが、(\d+) 個渡されました$/,   (n) => `namedtuple() takes 2 positional arguments but ${n} were given`],
  [null, /^namedtuple\(\) に (\S+) という引数はありません$/,                (k) => `namedtuple() got an unexpected keyword argument '${k}'`],
  [null, /^NamedTuple\(\) のフィールドは \(名前, 型\) の組で書きます$/,     () => 'NamedTuple() fields must be (name, type) pairs'],
  // ── itertools・functools・typing（lib/itertools.js・functools.js・typing.js。ADR-022） ──
  [null, /^count\(\) には数を渡します（(\S+) が渡されました）$/,      () => 'a number is required'],
  [null, /^batched\(\) の n には 1 以上の数を書きます$/,             () => 'n must be at least one'],
  [null, /^islice\(\) の stop には None か 0 以上の整数を書きます$/, () => 'Stop argument for islice() must be None or an integer: 0 <= x <= sys.maxsize.'],
  [null, /^islice\(\) の位置には None か 0 以上の整数を書きます$/,   () => 'Indices for islice() must be None or an integer: 0 <= x <= sys.maxsize.'],
  [null, /^islice\(\) の step には None か 1 以上の整数を書きます$/, () => 'Step for islice() must be a positive integer or None.'],
  [null, /^product\(\) の repeat には 0 以上の数を書きます$/,        () => 'repeat argument cannot be negative'],
  [null, /^r には整数を書きます（(\S+) が渡されました）$/,           () => 'Expected int as r'],
  [null, /^r には 0 以上の数を書きます$/,                           () => 'r must be non-negative'],
  [null, /^(combinations|combinations_with_replacement)\(\) には r（組の長さ）を渡します$/, (f) => `${f}() missing required argument 'r' (pos 2)`],
  [null, /^reduce\(\) に空のものを渡すときは、初めの値（3 つ目の引数）が要ります$/, () => 'reduce() of empty iterable with no initial value'],
  [null, /^partial\(\) の最初の引数には関数を渡します$/,             () => 'the first argument must be callable'],
  [null, /^lru_cache\(\) の maxsize には整数か None を書きます$/,    () => 'Expected first argument to be an integer, a callable, or None'],
  [null, /^total_ordering はクラスに付けます$/,                      () => 'total_ordering() argument must be a class'],
  [null, /^total_ordering のクラスには < > <= >= のどれかを書きます$/, () => 'must define at least one ordering operation: < > <= >='],
  [null, /^型 (\S+) には \[ \] で添字を付けられません$/,            (t) => `type '${t}' is not subscriptable`],
  [null, /^(.+) にはもう型の引数が付いています$/s,                  (t) => `${t} is not a generic class`],
  [null, /^typing の (\S+) からは作れません（(\S+)\(\) を使います）$/, (n, b) => `Type ${n} cannot be instantiated; use ${b}() instead`],
  [null, /^(typing\.\S+) は型の引数を取りません$/,                   (t) => `${t} is not subscriptable`],
  [null, /^typing\.(\S+) からはインスタンスを作れません$/,
    (n) => n === 'Any' ? 'Any cannot be instantiated' : n === 'Annotated' ? 'Type Annotated cannot be instantiated.' : `Cannot instantiate typing.${n}`],
  [null, /^Annotated\[\.\.\.\] には型と付け足しの値の 2 つ以上を書きます$/, () => 'Annotated[...] should be used with at least two arguments (a type and an annotation).'],
  [null, /^Concatenate の最後の引数は ParamSpec か \.\.\. です$/, () => 'The last parameter to Concatenate should be a ParamSpec variable or ellipsis.'],
  [null, /^Optional\[\] には型を 1 つ書きます$/,                    () => 'typing.Optional requires a single type.'],
  [null, /^TypedDict のクラスの位置引数は 1 つまでです（(\d+) 個渡されました）$/, (n) => `dict expected at most 1 argument, got ${n}`],
  [null, /^TypedDict のクラスには辞書かキーワード引数を渡します（(\S+) が渡されました）$/, (t) => `'${t}' object is not iterable`],
  [null, /^(TypeVar|NewType)\(\) の最初の引数には名前（文字列）を書きます$/, (f) => `${f} name must be a string`],

  // ── heapq（lib/heapq.js。ADR-013 の追記） ──
  [null, /^(\w+)\(\) の引数にはリストを渡します（(\S+) が渡されました）$/, (f, t) => `${f}() argument must be list, not ${t}`],
  [null, /^(\w+)\(\) の最初の引数にはリストを渡します（(\S+) が渡されました）$/, (f, t) => `${f}() argument 1 must be list, not ${t}`],
  [null, /^空のヒープから取り出そうとしました$/,                  () => 'index out of range'],

  // ── json（lib/json.js。ADR-040） ──
  [null, /^JSON として読めません：.*（(.*)）$/s,                  (en) => en],
  [null, /^(\S+) の値は JSON にできません$/,                     (t) => `Object of type ${t} is not JSON serializable`],
  [null, /^JSON のキーにできるのは str・int・float・bool・None です（(\S+) が渡されました）$/, (t) => `keys must be str, int, float, bool or None, not ${t}`],
  [null, /^JSON にする値が自分自身を含んでいます$/,               () => 'Circular reference detected'],
  [null, /^allow_nan=False のときは (\S+) を JSON にできません$/, (r) => `Out of range float values are not JSON compliant: ${r}`],
  [null, /^json\.loads\(\) には文字列を渡します（(\S+) が渡されました）$/, (t) => `the JSON object must be str, bytes or bytearray, not ${t}`],
  [null, /^(loads|dumps)\(\) に必要な位置引数 '(\w+)' がありません$/, (f, a) => `${f}() missing 1 required positional argument: '${a}'`],
  [null, /^(loads|dumps)\(\) の位置引数は 1 個です（(\d+) 個渡されました）$/, (f, n) => `${f}() takes 1 positional argument but ${n} were given`],
  [null, /^json\.dumps\(\) の indent には整数か文字列を渡します（(\S+) が渡されました）$/, (t) => `indent must be an int or a str, not ${t}`],
  [null, /^json\.dumps\(\) の separators には .*$/,           () => 'separators must be a pair of strings (item_separator, key_separator)'],
  [null, /^json\.(loads|dumps)\(\) の cls= の指定はまだ対応していません$/, (f) => `cls= in json.${f}() is not supported yet`],
  [null, /^json\.(dump|load)\(\) はファイルを使うので、まだ対応していません.*$/s,
    (f) => `json.${f}() uses a file and is not supported yet (use json.${f}s() with a string)`],

  // ── re（lib/re.js。ADR-041） ──
  [null, /^正規表現の書き方に誤りがあります（(.*)）$/s,           (en) => en],
  [null, /^そのグループはありません$/,                            () => 'no such group'],
  [null, /^グループの名前 (.+) はありません$/s,                   (n) => `unknown group name ${n}`],
  [null, /^正規表現で調べる値には文字列を渡します（(\S+) が渡されました）$/, (t) => `expected string or bytes-like object, got '${t}'`],
  [null, /^正規表現のパターンには文字列かコンパイル済みのパターンを渡します（(\S+) が渡されました）$/, () => 'first argument must be string or compiled pattern'],
  [null, /^コンパイル済みのパターンにはフラグを指定できません$/,   () => 'cannot process flags argument with a compiled pattern'],
  [null, /^re\.sub\(\) の置き換えの関数は文字列を返します（(\S+) が返されました）$/, (t) => `expected str instance, ${t} found`],
  [null, /^bisect の lo は 0 以上にします$/,                   () => 'lo must be non-negative'],
  [null, /^(\w+)\(\) に引数 '(\w+)'（(\d+) 番目）がありません$/,   (f, a, n) => `${f}() missing required argument '${a}' (pos ${n})`],
  [null, /^attrgetter の属性の名前は文字列にします$/,          () => 'attribute name must be a string'],
  [null, /^methodcaller には、少なくともメソッドの名前を渡します$/, () => 'methodcaller needs at least one argument, the method name'],
  [null, /^methodcaller のメソッドの名前は文字列にします$/,     () => 'method name must be a string'],
  [null, /^(\S+) はつなげられません（concat は列に使います）$/, (t) => `'${t}' object can't be concatenated`],
  [null, /^列の中に値が見つかりません$/,                       () => 'sequence.index(x): x not in sequence'],
  [null, /^標準入力には書けません$/,                           () => 'not writable'],
  [null, /^標準(?:出力|エラー)からは読めません$/,              () => 'not readable'],
  [null, /^write\(\) の引数には文字列を渡します（(\S+) が渡されました）$/, (t) => `write() argument must be str, not ${t}`],
  [null, /^呼び出しの深さの上限は 1 以上にします$/,             () => 'recursion limit must be greater or equal than 1'],
  [null, /^呼び出しの深さの上限を (\d+) にはできません（今の深さが (\d+) です）$/, (n, d) => `cannot set the recursion limit to ${n} at the recursion depth ${d}: the limit is too low`],
  [null, /^(readline|read)\(\) の文字数の指定はまだ対応していません$/, (f) => `the size argument of ${f}() is not supported yet`],
  [null, /^(\w+) には整数を渡します（(\S+) が渡されました）$/,  (_, t) => `'${t}' object cannot be interpreted as an integer`],
  [null, /^整数が大きすぎて小数にできません$/, () => 'int too large to convert to float'],
  [null, /^長さが大きすぎます（len\(\) は 2\*\*63 未満の長さだけを返せます）$/, () => 'Python int too large to convert to C ssize_t'],
  [null, /^正規表現の繰り返しの回数が大きすぎます$/,              () => 'the repetition number is too large'],
  [null, /^正規表現の照合が深くなりすぎました（文字列が長すぎます）$/, () => 'maximum recursion depth exceeded while matching a regular expression (the string is too long)'],
  [null, /^正規表現の (.+) はまだ対応していません$/,              (w) => `${w} in regular expressions is not supported yet`],
  [null, /^(\w+)\(\) の位置引数は (\d+)〜(\d+) 個です（(\d+) 個渡されました）$/, (f, lo, hi, n) => `${f}() takes from ${lo} to ${hi} positional arguments but ${n} were given`],
  [null, /^(\w+)\(\) に必要な位置引数 '(\w+)' がありません$/,  (f, a) => `${f}() missing required argument '${a}'`],

  // ── math（modules.js） ──
  [null, /^math\.(\w+)\(\) には数を渡します（(\S+) が渡されました）$/, (_, t) => `must be real number, not ${t}`],
  [null, /^math\.(\w+)\(\) には整数を渡します（(\S+) が渡されました）$/, (_, t) => `'${t}' object cannot be interpreted as an integer`],
  [null, /^数学の関数の定義域の外の値です（math domain error）$/, () => 'math domain error'],
  [null, /^数学の関数の結果が大きすぎます（math range error）$/, () => 'math range error'],
  [null, /^小数の累乗の結果が大きすぎます（Numerical result out of range）$/, () => "(34, 'Numerical result out of range')"],
  [null, /^整数にできない値です$/,                             () => 'cannot convert float NaN or infinity to integer'],
  [null, /^math\.factorial\(\) に負の数は使えません$/,          () => 'factorial() not defined for negative values'],
  [null, /^math\.isqrt\(\) に負の数は使えません$/,              () => 'isqrt() argument must be nonnegative'],
  [null, /^math\.(comb|perm)\(\) に負の数は使えません$/,        () => 'n and k must be non-negative integers'],
];

const UNSURE = '（つづりを確かめてください。まだ対応していないだけかもしれません）';

/**
 * 例外のメッセージの本文（型や行番号を含まない部分）を英語にする。文型が見つからなければそのまま返す。
 * @param {string|null} pyType 例外の型（'TypeError' など。構文エラーは null）
 * @param {string} body
 * @returns {string}
 */
export function bodyToEnglish(pyType, body) {
  // どちらか分からない名前の補足（ADR-051）。前の部分を訳してから添える
  if (body.endsWith(UNSURE)) return `${bodyToEnglish(pyType, body.slice(0, -UNSURE.length))} (check the spelling; it may also just not be supported yet)`;
  if (typeof body !== 'string') return body;
  for (const [type, re, toEnglish] of PATTERNS) {
    if (type && type !== pyType) continue;
    const m = body.match(re);
    if (!m) continue;
    const en = toEnglish(...m.slice(1));
    if (en != null) return en;
  }
  return body;
}

/** 構文エラー：「構文エラー（3行目）: 本文」 */
const SYNTAX_RE = /^構文エラー（(\d+)行目）: (.*)$/s;
/** 実行時の例外：「ValueError: 本文（3行目）」「ValueError（3行目）」（本文がない raise） */
const RUNTIME_RE = /^([A-Za-z_]\w*)(?:: (.*?))?（(\d+)行目）$/s;
const RUNTIME_NO_LINE_RE = /^([A-Za-z_]\w*): (.*)$/s;

/**
 * エラーの表示欄の文字列を英語にする。文型が見つからない部分はそのまま残す。
 * @param {string} message
 * @returns {string|null} 英語にした文字列（PyVisualizer の形のメッセージでなければ null）
 */
export function messageToEnglish(message) {
  if (typeof message !== 'string') return null;
  let m = message.match(SYNTAX_RE);
  if (m) return `SyntaxError (line ${m[1]}): ${bodyToEnglish(null, m[2])}`;
  m = message.match(RUNTIME_RE);
  if (m) return `${m[1]}${m[2] != null ? `: ${bodyToEnglish(m[1], m[2])}` : ''} (line ${m[3]})`;
  m = message.match(RUNTIME_NO_LINE_RE);
  if (m) return `${m[1]}: ${bodyToEnglish(m[1], m[2])}`;
  return null;
}
