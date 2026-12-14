/**
 * lang/python.js — Python の言語プロファイル（JSVisualizer のフロントエンドに渡す）
 *
 * JSVisualizer の src/lang/index.js の LanguageProfile の形。値の表現は ADR-002、トレースへの追加は ADR-003。
 */
import { python } from '@codemirror/lang-python';
import { PyDebugger, ExecutionError, lastRunUsesThreads } from '../engine/py-debugger.js';
import {
  PyFloat, PyRange, PySlice, ELLIPSIS, NOT_IMPLEMENTED, PyIterator, PyGenerator, PyCoroutine, isTuple, isSet, isDict, num, repr, strRepr,
} from '../engine/values.js';
import { isClass, isInstance, isException } from '../engine/objects.js';
import { messageToEnglish } from '../engine/messages-en.js';
import { isModule } from '../engine/modules.js';
import { getLang } from 'js-visualizer/src/i18n.js';
import { localizeErrorMessage } from 'js-visualizer/src/utils/error-message.js';

/**
 * 画面の表示言語で実行する PyDebugger（except で捕まえた例外の str(e) が表示言語になる。ADR-010）。
 * options.lang を渡せば、それを優先する
 */
export class DisplayLangPyDebugger extends PyDebugger {
  constructor(source, options = {}) {
    super(source, { lang: getLang(), ...options });
  }
}

/**
 * エラーの表示欄の文字列を表示言語に合わせる（ADR-010）。エンジンのメッセージは日本語で作られるので、英語表示のときだけ置き換える。
 * PyVisualizer の形でないメッセージ（共通コアの「最大ステップ数を超えた」など）は、JS 用の英語化に任せる
 * @param {string} message
 * @param {'ja'|'en'} lang
 */
export function localizePythonError(message, lang) {
  if (lang !== 'en') return message;
  return messageToEnglish(message) ?? localizeErrorMessage(message, lang);
}

/** 名前付きタプルのフィールドの名前（ADR-023） */
const ntFields = (v) => v.pyCls.mro.find(c => c.namedTuple).namedTuple.fields;

/** Python の値の見せ方（JSVisualizer の ValueModel） */
export const pythonValueModel = {
  kind(v) {
    if (v === undefined) return 'undefined';
    if (v === null) return 'none';
    switch (typeof v) {
      case 'boolean':  return 'bool';
      case 'number':
      case 'bigint':   return 'number';
      case 'string':   return 'string';
      case 'function': return 'native';
      case 'symbol':   return 'other';
    }
    if (v instanceof PyFloat) return 'number';
    if (v instanceof PyRange || v instanceof PySlice) return 'other';   // slice は repr で書く（ADR-038）
    if (v === ELLIPSIS || v === NOT_IMPLEMENTED) return 'other';   // ...・NotImplemented（ADR-021）
    // イテレーター・ジェネレーターは中身を見せず <zip object>・<generator object count> と書く（ADR-018）
    if (v instanceof PyIterator || v instanceof PyGenerator) return 'other';
    // コルーチン・asyncio の Task・Queue などの写しも、中身を見せず repr で書く（ADR-020）
    if (v instanceof PyCoroutine || v.__type__ === 'PySnapshot') return 'other';
    if (isModule(v)) return 'other';   // モジュールは中身を見せず <module 'math'> と書く（ADR-013）
    if (isClass(v)) return 'class';
    if (isInstance(v)) return 'object';
    if (v.__type__ === 'JSFunction') return 'function';
    // staticmethod・classmethod・property は、ビューでは関数として見せる（名前は中の関数の名前。ADR-012）
    if (v.__type__ === 'PyStaticMethod' || v.__type__ === 'PyClassMethod' || v.__type__ === 'PyProperty') return 'function';
    if (isDict(v)) return 'mapping';
    if (Array.isArray(v)) return 'sequence';
    return 'object';
  },
  numberValue: (v) => num(v),
  literal(v) {
    if (v === undefined) return 'None';
    if (typeof v === 'string') return strRepr(v);
    return repr(v);
  },
  entries(v) {
    if (isDict(v)) return v.keys.map((k, i) => [repr(k), v.values[i]]);
    if (isInstance(v)) return [...(isException(v) ? [['args', v.args]] : []), ...Object.entries(v.attrs)];
    if (isTuple(v) && v.pyCls) return ntFields(v).map((f, i) => [f, v[i]]);   // 名前付きタプルはフィールドの名前で（ADR-023）
    if (Array.isArray(v)) return v.map((x, i) => [i, x]);
    return Object.entries(v).filter(([k]) => !k.startsWith('__'));
  },
  length(v) {
    if (isDict(v)) return v.keys.length;
    if (isInstance(v)) return Object.keys(v.attrs).length + (isException(v) ? 1 : 0);
    if (Array.isArray(v)) return v.length;
    return Object.keys(v).filter(k => !k.startsWith('__')).length;
  },
  label(v) {
    if (isInstance(v)) return v.cls.name;
    if (isDict(v)) return `${v.subtype ?? 'dict'}[${v.keys.length}]`;   // Counter・defaultdict（ADR-013）
    if (v.__pydeque__) return `deque[${v.length}]`;
    if (isTuple(v) && v.pyCls) return v.pyCls.name;   // 名前付きタプル（ADR-023）
    if (isTuple(v)) return `tuple[${v.length}]`;
    if (isSet(v)) return `${v.__pyfrozen__ ? 'frozenset' : 'set'}[${v.length}]`;   // frozenset（ADR-039）
    if (Array.isArray(v)) return `list[${v.length}]`;
    return 'object';
  },
  shortLabel(v) {
    if (isInstance(v)) return v.cls.name;
    if (isDict(v)) return v.subtype ?? 'dict';
    if (v.__pydeque__) return 'deque';
    if (isTuple(v) && v.pyCls) return v.pyCls.name;
    if (isTuple(v)) return 'tuple';
    if (isSet(v)) return v.__pyfrozen__ ? 'frozenset' : 'set';
    if (Array.isArray(v)) return 'list';
    return 'object';
  },
  brackets(v) {
    if (isDict(v) && v.subtype === 'Counter') return ['Counter({', '})'];   // ADR-013
    if (isDict(v)) return ['{', '}'];
    if (Array.isArray(v) && v.__pydeque__) return ['deque([', '])'];
    if (isTuple(v) && v.pyCls) return [`${v.pyCls.name}(`, ')'];   // P(x: 1, y: 2)（ADR-023）
    if (isTuple(v)) return ['(', ')'];
    if (isSet(v) && v.__pyfrozen__) return ['frozenset({', '})'];   // ADR-039
    if (isSet(v)) return ['{', '}'];   // set は JS の配列で表す（sequence）。かっこだけ { }
    if (Array.isArray(v)) return ['[', ']'];
    if (isInstance(v)) return [`${v.cls.name}{`, '}'];   // Dog{name: 'Rex'}。辞書と区別する（ADR-009）
    return ['{', '}'];
  },
  // Python の書き方：かっこの内側に空白を入れない（{'a': 1}）、空の集合は set()、1 要素の tuple は (1,)（ADR-009）
  padMapping: false,
  emptyText: (v) => (isSet(v) ? (v.__pyfrozen__ ? 'frozenset()' : 'set()') : isDict(v) && v.subtype === 'Counter' ? 'Counter()' : null),
  trailingComma: (v, count) => isTuple(v) && !v.pyCls && count === 1,
  /** ジェネレーターの実行の流れの番号（メモリのビューが、yield で止まっているジェネレーターの箱へ矢印を引く。ADR-018） */
  flowOf: (v) => (v instanceof PyGenerator || v?.__type__ === 'PySnapshot' ? v.flowId : null),
};


/**
 * Python の言語プロファイルを作る。
 * @param {Object<string, {label: string, code: string}>} samples 組み込みサンプル（ビルドでは samples/*.py と samples.json から作る）
 * @param {{ groups?: {label: string, keys: string[]}[], defaultSample?: string }} [opts] サンプル選択の分類と既定のサンプル
 * @returns {import('js-visualizer/src/lang/index.js').LanguageProfile}
 */
export const createPythonProfile = (samples, { groups, defaultSample } = {}) => ({
  id: 'python',
  name: 'Python',
  Debugger: DisplayLangPyDebugger,
  ExecutionError,
  localizeError: localizePythonError,
  editorExtension: () => python(),
  supportsInput: true,   // 入力欄を出し、実行時に { stdin } を渡す（input()。ADR-007）
  // ジェネレーター（種類 generator の流れ）は、メモリのビューの箱の見出しを「ジェネレーター」にし、途中まで使って
  // 終わっても「リーク」と書かない（JSVisualizer の台帳 XR-031。ADR-018）
  // asyncio のタスク（流れの種類 async）の箱は「タスク」（ADR-020 の決定 9。JS の async 関数と同じ口 words）
  // threading のスレッド（流れの種類 thread）の箱は「スレッド」（ADR-048 ★7 案 a）
  generatorFlows: { word: { ja: 'ジェネレーター', en: 'generator' }, words: { async: { ja: 'タスク', en: 'task' }, thread: { ja: 'スレッド', en: 'thread' } }, leak: false },
  // スレッドの流れの見出しは本物の名前（Thread-1 (work)。Java と同じく本物の name）。ほかの流れは今までどおり（ADR-048 ★7）
  flowLabel: (f) => (f.kind === 'thread' ? f.name : `${f.kind} ${f.id}`),
  // スレッドを使うプログラムだけ、止まっているスレッドの変数も描く（Go・Java と同じ）。ジェネレーター・asyncio の見え方は変えない
  get flowStacks() { return lastRunUsesThreads(); },
  // 画面の言葉の差し替え（Go の「ゴルーチン」「go 文」。ADR-048 ★7。Java の 3 つのキーと同じ）
  messages: {
    ja: {
      'race-var': 'データ競合の候補：ほかのスレッドが同期なしで読み書きする（今の CPython では GIL のためにたまたま値が失われないことが多いが、言語は約束していない）',
      'flow-follow-title': 'ステップのボタンで、この流れ（スレッド・タスク・ジェネレーター）のイベントだけに止まる（ほかの流れのイベントは飛ばす）',
      'memoryview-flow-not-started': '{line} 行目で作られ、まだ動いていない',
    },
    en: {
      'race-var': 'Data race candidate: another thread reads or writes it without synchronization (CPython often happens not to lose updates because of the GIL, but the language does not guarantee it)',
      'flow-follow-title': 'Step buttons stop only at events of this flow (thread, task or generator); events of other flows are skipped',
      'memoryview-flow-not-started': 'created at line {line}, not running yet',
    },
  },
  // 終わったときに await で待ったままのタスクは「待ったまま終わった」（JS と同じ。ジェネレーターは途中まで使うのがふつうなので印なし）
  flowEnd: (f) => (f.kind === 'async' && f.state === 'waiting' ? 'waiting' : null),
  samples,
  sampleGroups: groups ?? [{ label: '─ Samples ─', keys: Object.keys(samples) }],
  defaultSample: defaultSample ?? Object.keys(samples)[0],
  // for の各回（LoopBinding）でも行を作る。Python には宣言・++・C 形式の for はない
  traceRowTypes: {
    enter: ['ExpressionStatement', 'IfStatement', 'BreakStatement', 'ContinueStatement', 'RaiseStatement', 'AssertStatement'],
    exit:  ['AssignmentExpression', 'ReturnStatement', 'CallExpression', 'LoopBinding', 'ExceptBinding', 'CaseBinding', 'WithBinding'],
  },
  valueModel: pythonValueModel,
  syntaxTokens: [
    { cls: 'tok-comment', re: /(#[^\n]*)/g },
    { cls: 'tok-string',  re: /((?:[rRbBuUfF]{1,2})?(?:"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'))/g },
    { cls: 'tok-number',  re: /\b(\d+(?:\.\d+)?)\b/g },
    { cls: 'tok-keyword', re: /\b(def|return|if|elif|else|while|for|in|not|and|or|is|None|True|False|pass|break|continue|global|nonlocal|lambda|class|import|from|as|try|except|finally|raise|with|yield|del|assert|async|await)\b/g },
  ],
});
