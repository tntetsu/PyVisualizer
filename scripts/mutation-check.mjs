/**
 * mutation-check.mjs — わざと壊す確認（mutation）：テストが誤りを見つけられるかを、わざと壊して確かめる（docs/harness-plan.md 3.3 節。CppVisualizer の写し、JavaVisualizer 経由。Cpp-HAR-001・010。変わった通りだけ流すのは HAR-015、Cpp-HAR-036）
 *
 * ミューテーションテストの考え方だが、壊し方は機械的に作らず、見張り続けたい誤りを人が選んで下の表に書く（docs/harness/README.md）
 *
 *   node scripts/mutation-check.mjs                   # ふだん：前に通ってから「壊すファイル・テストのファイル・壊し方」が変わった通りだけ
 *   node scripts/mutation-check.mjs --all             # 全部の通り（高々 1 日 1 回、人の手で。CI には載せない。台帳 XR-034）
 *   node scripts/mutation-check.mjs [名前の一部...]   # 名前にそれを含むものだけ
 *   node scripts/mutation-check.mjs --defer-alone     # 単独で流すテスト（lib/alone-tests.mjs）を使う通りを後回しにする（--alone はその通りだけ。npm run test:alone が使う。HAR-020）
 *   node scripts/mutation-check.mjs --status [ファイル...]   # 印の確かめ（commit-gate.py が使う）：ファイルに関わる通りのうち、まだ流していないもの
 *
 * 一時的な作業ツリー（HEAD に、今の作業中の変更を重ねたもの）で、ソースやハーネスを 1 か所ずつわざと壊し、
 * 対応するテストが**失敗する**ことを確かめる。失敗しなかった（見逃した）ものがあれば終了コード 1。
 * 壊し方を足すときは、下の MUTATIONS に足す（見逃したら、テストを直す）。
 * 壊し方は、Python の過去の失敗（Phase 2・5 の報告書、ADR-014 で直した食い違い）と、ADR の決定と、写した hook・文書の約束から
 * 選んだ（網羅を目指さない。JavaVisualizer の harness-plan.md 5 節の決定 2 と同じ）。
 * 作業ツリーを PYV_MUTATION_JOBS（既定は 4 と CPU の数の小さいほう）だけ作り、並べて流す（HAR-013、Cpp-HAR-034。台帳 XR-022）。
 *
 * 印（.harness/mutation.json）は通りごとに「壊し方＋壊すファイル＋テストのファイル」のハッシュを持つ（HAR-015、Cpp-HAR-036）。
 * テストが読むほかのファイル（tests/cases/ など）は見ない（利用者の決定。台帳 XR-034）。全部を流して見逃しがなかった日時は fullAt
 */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { stampDir } from './harness-stamp.mjs';
import { basename, dirname, join, resolve } from 'node:path';
import { overlayFiles } from './lib/worktree-overlay.mjs';
import { ALONE_TESTS } from './lib/alone-tests.mjs';

const ROOT = resolve(new URL('..', import.meta.url).pathname);

/** { name, file, from, to, test }：file の from（1 か所だけあること）を to に変えると、test が失敗するはず */
const MUTATIONS = [
  // 整数（ADR-002、Phase 2 の報告書 2.2 節）
  { name: '整数：安全な範囲を超えても BigInt にしない（2 ** 64 が不正確になる）', file: 'src/engine/values.js',
    from: '    if (Number.isSafeInteger(r)) return r;\n', to: '    return r;\n', test: 'tests/adr-examples.test.js' },
  { name: '整数：ビット演算を JS の 32 ビットで計算する（1 << 40 が 256 になった。Phase 2 で直した）', file: 'src/engine/values.js',
    from: "      default: r = NaN;   // ビット演算は BigInt で", to: "      default: r = op === '<<' ? a << b : NaN;   // ビット演算は BigInt で", test: 'tests/adr-examples.test.js' },
  { name: '辞書：1 と 1.0 と True を同じキーにしない（ADR-002 例 3）', file: 'src/engine/values.js',
    from: 'const v = isFloat(x) ? x.v : isBool(x) ? (x ? 1 : 0) : x;', to: 'const v = isFloat(x) ? x.v : x;', test: 'tests/adr-examples.test.js' },
  { name: '連続代入：2 つ目からの代入先に入れない（Phase 2 の報告書 2.3 節）', file: 'src/engine/interpreter.js',
    from: '        for (const t of node.extraTargets ?? []) yield assignTarget(t, value, env, rt, d, callDepth);\n', to: '', test: 'tests/oracle.test.js' },

  // ステップ・トレース（ADR-003・006）
  { name: 'ステップ：for の各回のループ変数への代入で「人」のステップが止まらない（ADR-003 例）', file: 'src/engine/py-debugger.js',
    from: "'ReturnStatement', 'LoopBinding', 'ExceptBinding',", to: "'ReturnStatement', 'ExceptBinding',", test: 'tests/adr-examples.test.js' },
  { name: 'ステップ：except で捕まえたところで止まらない（ADR-006 例 3。Phase 5 の報告書 3 節）', file: 'src/engine/py-debugger.js',
    from: "'LoopBinding', 'ExceptBinding', 'CaseBinding',", to: "'LoopBinding', 'CaseBinding',", test: 'tests/adr-examples.test.js' },
  { name: 'トレース：呼び出しごとの番号を付けない（sorted の key の呼び出しの切れ目が消える。ADR-003）', file: 'src/engine/interpreter.js',
    from: 'callId: rt.callCount,', to: 'callId: 0,', test: 'tests/line-state.test.js' },
  { name: 'トレース：tuple をクローンするとき印を落とす（ビューで list に見える）', file: 'src/engine/values.js',
    from: "const marker = v.__pytuple__ === true ? '__pytuple__' :", to: "const marker = false ? '__pytuple__' :", test: 'tests/debugger.test.js' },

  // 構文（parse.js）
  // 「かっこ付きの比較も連鎖にまとめる」は壊し方にならない（isCompare は Lezer のノードを見るので、かっこ付きはもともと連鎖にならない。HAR-006）
  { name: '構文：比較の連鎖（1 < x <= 3）をまとめず、(1 < x) <= 3 と読む', file: 'src/engine/parse.js',
    from: 'if (isCompare(left) && !l.parenthesized) {', to: 'if (false) {', test: 'tests/parse.test.js' },
  { name: '構文：not を and・or より弱く読む（@lezer/python のまま。ADR-014 例 1）', file: 'src/engine/parse.js',
    from: "if (arg.type === 'LogicalExpression' && !arg.parenthesized) {", to: 'if (false) {', test: 'tests/precedence.test.js' },
  { name: '構文：ドット付きのクラスのパターン（case Shapes.Point(x=0)）を読まない', file: 'src/engine/parse.js',
    from: "const cls = head.name === 'AttributePattern' ? dottedName(head) :", to: "const cls = false ? dottedName(head) :", test: 'tests/oracle.test.js' },

  // 評価器の形（ADR-015。駆動役そのものの壊し方は共通コアのテストへ移った。台帳 XR-030）
  { name: '再帰：モジュールのフレームを 1 段と数えない（total(999) が動いてしまう。ADR-015 例 1）', file: 'src/engine/interpreter.js',
    from: 'if (callDepth + 2 > limit) {', to: 'if (callDepth + 1 > limit) {', test: 'tests/adr-examples.test.js' },
  { name: '評価器：del の対象を消す呼び出しの yield を付け忘れる（黙って何もしない）', file: 'src/engine/interpreter.js',
    from: '      for (const t of node.targets) yield deleteTarget(t, env, rt, d, callDepth);', to: '      for (const t of node.targets) deleteTarget(t, env, rt, d, callDepth);', test: 'tests/trampoline.test.js' },

  // 書き込みの追跡（ADR-016）：知らせ忘れると、外側のフレームが古い値のまま表示される
  { name: '書き込みの追跡：組み込みの関数・メソッドを呼んだ後に知らせない（xs.append で外側の xs が古いまま）', file: 'src/engine/interpreter.js',
    from: '    } finally {\n      noteHeapWrite();\n    }', to: '    } finally {\n    }', test: 'tests/write-tracking.test.js' },
  { name: '書き込みの追跡：list の要素への代入を知らせない', file: 'src/engine/interpreter.js',
    from: 'if (isList(obj)) { obj[normIndex(obj, key, loc, true)] = value; noteHeapWrite(); return; }', to: 'if (isList(obj)) { obj[normIndex(obj, key, loc, true)] = value; return; }', test: 'tests/write-tracking.test.js' },
  { name: '書き込みの追跡：属性への代入を知らせない（self.n = …）', file: 'src/engine/builtins.js',
    from: '{ obj.attrs[name] = value; refreshInstanceDict(obj); noteHeapWrite(); return; }', to: '{ obj.attrs[name] = value; refreshInstanceDict(obj); return; }', test: 'tests/write-tracking.test.js' },
  { name: '書き込みの追跡：defaultdict の読み出しで入れたのを知らせない', file: 'src/engine/interpreter.js',
    from: '      noteHeapWrite();   // defaultdict は読み出しで入れる', to: '      // defaultdict は読み出しで入れる', test: 'tests/write-tracking.test.js' },
  { name: '書き込みの追跡：del xs[0] で、添字を評価する前に知らせる（添字の記録で使われてしまい、消したことが知らされない）', file: 'src/engine/interpreter.js',
    from: '  const key = yield* subscriptKey(t.property, ev);\n  if (delItem(obj, key, t.loc)) noteHeapWrite();',
    to: '  noteHeapWrite();\n  const key = yield* subscriptKey(t.property, ev);\n  delItem(obj, key, t.loc);', test: 'tests/write-tracking.test.js' },

  // 利用者の __hash__・__eq__（ADR-017）
  { name: '辞書のキー：利用者の __hash__ を使わず、同じ物かだけで比べる（前の誤り）', file: 'src/engine/values.js',
    from: '      if (uh !== null) { eq = true; return `u:${String(uh)}`; }', to: '', test: 'tests/adr-examples.test.js' },
  { name: '辞書のキー：hash が同じキーを __eq__ で比べない', file: 'src/engine/values.js',
    from: '  for (const p of e) if (items[p] === k || pyEq(items[p], k)) return { info, pos: p };', to: '  for (const p of e) if (items[p] === k) return { info, pos: p };', test: 'tests/oracle.test.js' },
  { name: '辞書の表示：16 組以上でも、全部を評価してから入れる（__hash__ を呼ぶ順が CPython と変わる）', file: 'src/engine/interpreter.js',
    from: '      if (node.entries.length * 2 > 30) {', to: '      if (false) {', test: 'tests/line-state.test.js' },

  // ジェネレーター（ADR-018。台帳 XR-028）
  { name: 'ジェネレーター：流れのあるトレースで、流れごとの「人」の停止点を足さない（while の条件・yield で止まらない。ADR-018 例 2）', file: 'src/engine/py-debugger.js',
    from: '    if (!trace.some(ev => ev.flow != null)) return super._getHumanIndices();', to: '    return super._getHumanIndices();', test: 'tests/adr-examples.test.js' },
  { name: 'ジェネレーター：全体の「人」の停止点の計算からループの条件を外さない（ほかの流れの式にも止まる。ADR-018 例 7、台帳 XR-040）', file: 'src/engine/py-debugger.js',
    from: '    const set = humanIndicesOf(trace, { ...cat, condLoop: [], forLoop: [] });', to: '    const set = humanIndicesOf(trace, cat);', test: 'tests/adr-examples.test.js' },
  { name: 'ジェネレーター：流れごとの「人」の停止点で、深さを数え直さない（別の関数から再開した回の while の条件で止まらない。ADR-018 例 8、台帳 XR-040）', file: 'src/engine/py-debugger.js',
    from: "      for (const ev of sub) ev.depth = ev.phase === 'enter' ? open++ : --open;", to: '      void open;', test: 'tests/adr-examples.test.js' },
  { name: 'ジェネレーター：yield from で止まった外側の流れの行を、yield from の行にしない（ADR-018 例 9、台帳 XR-040）', file: 'src/engine/interpreter.js',
    from: '    flow.pausedAt = !err && !out.done ? out.op.loc : null;', to: '    flow.pausedAt = null;', test: 'tests/adr-examples.test.js' },
  { name: 'ジェネレーター：遅延の map が別の関数の中で関数を呼ぶとき、呼び出しの深さを合わせない（呼び出しの記録がずれる）', file: 'src/engine/interpreter.js',
    from: '          if (delta === 0) return callFunction(', to: '          if (true) return callFunction(', test: 'tests/debugger.test.js' },
  { name: 'ジェネレーター：作った所と違う深さで進めるとき、記録の深さをずらさない', file: 'src/engine/interpreter.js',
    from: '  if (rec) rec.shift = shift.cd === 0 ? null : shift;', to: '  if (rec) rec.shift = null;', test: 'tests/debugger.test.js' },
  { name: 'ジェネレーター：中から出た StopIteration を RuntimeError にしない（PEP 479）', file: 'src/engine/interpreter.js',
    from: '    if (exc && exc.cls === EXCEPTIONS.StopIteration) {\n      throw new', to: '    if (false) {\n      throw new', test: 'tests/oracle.test.js' },
  { name: 'yield：文の値のない yield（yield だけの行）を構文エラーにする（ADR-018 の追記）', file: 'src/engine/parse.js',
    from: "    if (n.type.isError && n.from === n.to && n.node.parent?.name === 'YieldStatement' && src.slice(n.node.parent.from, n.node.parent.to) === 'yield') return;\n",
    to: '', test: 'tests/oracle.test.js' },
  { name: 'SystemExit：code を args のタプルのまま返す（引数が 1 つのとき CPython はその値）', file: 'src/engine/builtins.js',
    from: '      return a.length === 0 ? null : a.length === 1 ? a[0] : obj.args;', to: '      return a.length === 0 ? null : obj.args;', test: 'tests/oracle.test.js' },
  { name: 'ライブラリ：前の Release と比べる道具が、トレース全体を 1 つの文字列にしてハッシュを取る（台帳 XR-058）', file: 'scripts/compare-lib-release.mjs',
    from: "  for (const ev of trace) h.update(JSON.stringify(lib.traceToJSON([ev])[0]) + '\\n');", to: '  h.update(JSON.stringify(lib.traceToJSON(trace)));', test: 'tests/library.test.js' },
  { name: 'トレースを比べる道具：エラーで終わるプログラムの途中までのトレースを読まない（空どうしを比べて「同じ」になる）', file: 'scripts/compare-traces.mjs',
    from: 'const trace = e.partialTrace ?? [];', to: 'const trace = e.trace ?? [];', test: 'tests/library.test.js' },
  // async／await と asyncio（ADR-020）
  { name: 'asyncio：1 回りで、回りの途中で待ち行列に入った物まで動かす（CPython と順が変わる）', file: 'src/engine/asyncio.js',
    from: '    for (let i = 0; i < n; i++) {\n      const h = this.ready.shift();', to: '    while (this.ready.length) {\n      const h = this.ready.shift();', test: 'tests/oracle.test.js' },
  { name: 'asyncio：TaskGroup が BaseException の派生をすべて、まとめずに投げ直す（CPython は SystemExit・KeyboardInterrupt だけ）', file: 'src/engine/asyncio.js',
    from: 'const isBaseError = (e) => e.cls.mro.includes(EXCEPTIONS.SystemExit) || e.cls.mro.includes(EXCEPTIONS.KeyboardInterrupt);',
    to: 'const isBaseError = (e) => !e.cls.mro.includes(EXCEPTIONS.Exception);', test: 'tests/oracle.test.js' },
  { name: 'async：止まったコルーチンを再開するとき、記録の深さのずらしを数え直す（呼び出しの記録がずれる）', file: 'src/engine/interpreter.js',
    from: "    if (im.state === 'suspended' && im.shift !== undefined) shift = im.shift;", to: "    if (false) shift = im.shift;", test: 'tests/debugger.test.js' },

  // スレッド（threading。ADR-048）と、取り出したメソッドの呼び出し（ADR-015 の追記）
  { name: 'threading：release() で、待っているスレッドに Lock を渡さない（待っているスレッドが進めない）', file: 'src/engine/threads.js',
    from: '    const next = l.waiters.shift();', to: '    const next = undefined;', test: 'tests/oracle.test.js' },
  { name: 'threading：RLock を持ち主がもう一度取れない（入り直しでデッドロック）', file: 'src/engine/threads.js',
    from: '    } else if (l.reentrant && l.holder === me) {', to: '    } else if (false) {', test: 'tests/oracle.test.js' },
  { name: 'threading：sleep(0) で次のスレッドに譲らない（値が失われない）', file: 'src/engine/threads.js',
    from: '    if (secs <= 0) {\n      this.queue.push(me);', to: '    if (secs <= 0) {\n      return;', test: 'tests/adr-examples.test.js' },
  { name: '競合の候補：Lock を取ったスレッドが、手放したスレッドの時計を受け取らない（with lock の中にも印が付く）', file: 'src/engine/race.js',
    from: '    if (s) join(this.#vc(g), s[side]);', to: '    if (false) join(this.#vc(g), s[side]);', test: 'tests/adr-examples.test.js' },
  { name: 'メソッド：取り出したメソッドを入れ子の駆動役で呼ぶ（メソッドの中で待てない・再帰が浅く止まる）', file: 'src/engine/interpreter.js',
    from: "  if (typeof callee === 'function' && callee.pyBound) {", to: '  if (false) {', test: 'tests/adr-examples.test.js' },

  // スレッドの段階 2（Event・Condition・Semaphore・queue・concurrent.futures。ADR-048）
  { name: 'queue：満杯でも put を待たせない（生産者と消費者の交ざり方が変わる）', file: 'src/engine/threads.js',
    from: '    const full = () => q.maxsize > 0 && q.items.length >= q.maxsize;', to: '    const full = () => false;', test: 'tests/adr-examples.test.js' },
  { name: 'Condition：wait() から戻るときにロックを取り直さない', file: 'src/engine/threads.js',
    from: '    yield* this.acquire(l, true, null, loc);\n    l.count = saved;', to: '    l.count = saved;', test: 'tests/oracle.test.js' },
  { name: 'Semaphore：release() で待っているスレッドに渡さず、値だけを増やす（待っているスレッドが進めない）', file: 'src/engine/threads.js',
    from: '      if (!this.wakeFrom(s.waiters, 1)) s.value += 1;', to: '      s.value += 1;', test: 'tests/oracle.test.js' },
  { name: 'ThreadPoolExecutor：空いているスレッドがあってもスレッドを足す（スレッドの名前が本物と変わる）', file: 'src/engine/lib/futures.js',
    from: '    if (idle.value > 0) { idle.value -= 1; return; }', to: '', test: 'tests/oracle.test.js' },
  { name: 'ThreadPoolExecutor：main が終わってもスレッドに終わりの印を送らない（デッドロックになる）', file: 'src/engine/lib/futures.js',
    from: '    if (this.st.threads.length) this.#put(null);', to: '', test: 'tests/oracle.test.js' },
  { name: 'import a.b：a ではなく a.b を名前に結ぶ', file: 'src/engine/interpreter.js',
    from: "assignName(alias ?? name.split('.')[0], alias ? m : importModule(name.split('.')[0], node.loc, rt), env, node.loc);", to: 'assignName(alias ?? name, m, env, node.loc);', test: 'tests/oracle.test.js' },

  // enum・dataclasses・abc（ADR-021）
  { name: 'abc：抽象メソッドの並びに、基底から受け継いだ実装のない抽象メソッドを入れない（派生でもインスタンスを作れてしまう）', file: 'src/engine/lib/classlib.js',
    from: '  for (const b of cls.bases) for (const k of b.abstracts ?? []) if (isAbstract(classLookup(cls, k))) names.add(k);\n', to: '', test: 'tests/oracle.test.js' },
  { name: 'enum：同じ値の 2 つ目の名前を別名にせず、別のメンバーにする（for・len に出てしまう）', file: 'src/engine/lib/classlib.js',
    from: '    const alias = members.find(m => pyEq(m.attrs.value, value));', to: '    const alias = null;', test: 'tests/oracle.test.js' },
  { name: 'dataclasses：init=False の既定値も __init__ でインスタンスに入れる（CPython はクラスの属性のまま）', file: 'src/engine/lib/classlib.js',
    from: '        if (!f.init && f.factory === null) continue;\n', to: '        if (!f.init && f.factory === null) { self.attrs[f.name] = f.default; continue; }\n', test: 'tests/line-state.test.js' },
  { name: 'dataclasses：frozen の dataclass の属性に代入できてしまう', file: 'src/engine/builtins.js',
    from: '  checkFrozen(obj, name, loc);   // frozen の dataclass（ADR-021）\n', to: '', test: 'tests/oracle.test.js' },

  // heapq と sorted の reverse（ADR-013 の追記）
  { name: 'heapq：下ろすとき、小さい方ではなく左の子をいつも上げる（ヒープの並びが崩れる）', file: 'src/engine/lib/heapq.js',
    from: "    if (right < end && !lt(heap[child], heap[right], loc)) child = right;\n", to: '', test: 'tests/oracle.test.js' },
  { name: 'heapq：heappushpop で比べる向きが逆（先頭より大きい値を押し込むと、そのまま返してしまう）', file: 'src/engine/lib/heapq.js',
    from: '    if (heap.length && lt(heap[0], item, ctx.loc)) {', to: '    if (heap.length && lt(item, heap[0], ctx.loc)) {', test: 'tests/oracle.test.js' },
  { name: 'sorted：reverse=True で並べる前に逆にしない（同じ値の要素の順が逆になる）', file: 'src/engine/builtins.js',
    from: '  if (rev) keyed.reverse();\n  keyed.sort(', to: '  keyed.sort(', test: 'tests/oracle.test.js' },

  // 自作のクラスの反復（ADR-006 の追記、台帳 XR-048）
  { name: '反復：自作の __iter__ を、最初に取り出す時まで遅らせる（zip が __iter__ と __next__ を CPython と違う順に呼ぶ）', file: 'src/engine/values.js',
    from: "  if (isInstance(v) && classLookup(v.cls, '__iter__') !== undefined) return iterateIterator(callSpecial(v, '__iter__'), loc);\n",
    to: "  if (isInstance(v) && classLookup(v.cls, '__iter__') !== undefined) return (function* () { yield* iterateIterator(callSpecial(v, '__iter__'), loc); })();\n", test: 'tests/oracle.test.js' },
  { name: '反復：__iter__ がイテレーターでない物（リストなど）を返しても TypeError にしない', file: 'src/engine/values.js',
    from: '  if (!isIterator(it)) throw', to: '  if (false) throw', test: 'tests/oracle.test.js' },
  { name: '反復：next(it, 既定値) で、自作のイテレーターが終わっても既定値を返さない', file: 'src/engine/builtins.js',
    from: '      return r.done ? args[1] : r.value;', to: '      return r.value;', test: 'tests/oracle.test.js' },

  // itertools・functools・typing（ADR-022）
  { name: 'lru_cache：キャッシュに当たっても使わず、いつも関数を呼ぶ', file: 'src/engine/lib/functools.js',
    from: '    if (this.maxsize !== 0 && dictHas(this.cache, key, h.loc)) {', to: '    if (false) {', test: 'tests/oracle.test.js' },
  { name: 'islice：次の位置を stop で止めない（stop の先の要素まで読んでしまう）', file: 'src/engine/lib/itertools.js',
    from: '        if (stop !== null && next > stop) next = stop;\n', to: '', test: 'tests/oracle.test.js' },
  { name: 'typing：Union[X, None] を typing.Optional[X] と書かない', file: 'src/engine/lib/typing.js',
    from: "        if (this.name === 'Union' && this.args.length === 2 && this.args.includes(null))", to: '        if (false)', test: 'tests/oracle.test.js' },

  // re（ADR-041）
  { name: 're：空に合った次の照合で、同じ位置の空を認める（re.findall("|a", "a") が CPython と違う）', file: 'src/engine/lib/re-core.js',
    from: '      if (advance && j === p) return false;\n', to: '', test: 'tests/oracle.test.js' },
  { name: 're：空に合った繰り返しを止めない（(a*)* が止まらない）', file: 'src/engine/lib/re-core.js',
    from: "      if (count < max && i !== last && item(st, i, (j) => rep(st, j, count + 1, i, k))) return true;",
    to: "      if (count < max && item(st, i, (j) => rep(st, j, count + 1, i, k))) return true;", test: 'tests/oracle.test.js' },
  { name: 're：\\w を ASCII だけにする（é・東京 に合わない）', file: 'src/engine/lib/re-core.js',
    from: "const isWordChar = (ch, ascii) => (ascii ? /[A-Za-z0-9_]/.test(ch) : RE_WORD.test(ch));",
    to: "const isWordChar = (ch) => /[A-Za-z0-9_]/.test(ch);", test: 'tests/oracle.test.js' },

  // 名前付きタプル（ADR-023）
  { name: '名前付きタプル：hash を repr から作る（同じ要素の tuple と辞書の同じキーにならない）', file: 'src/engine/builtins.js',
    from: '  if (isTuple(v) && v.pyCls) return pyHash(makeTuple(v), loc);', to: '', test: 'tests/oracle.test.js' },
  { name: '名前付きタプル：トレースの写しでクラスの印を落とす（メモリのビューでフィールドの名前が出ない）', file: 'src/engine/values.js',
    from: "  if (v.pyCls) Object.defineProperty(c, 'pyCls', { value: v.pyCls, enumerable: false });", to: '', test: 'tests/adr-examples.test.js' },
  { name: 'NamedTuple：既定値のあるフィールドの後の、既定値のないフィールドを許す', file: 'src/engine/lib/namedtuple.js',
    from: '    else if (defaults.size) throw', to: '    else if (false) throw', test: 'tests/oracle.test.js' },

  // IntEnum・StrEnum（ADR-024）
  { name: 'IntEnum：演算でメンバーを値に読み替えない（Priority.HIGH + 1 が TypeError）', file: 'src/engine/interpreter.js',
    from: '  a = mixinValue(a);   // IntEnum・StrEnum のメンバーは値で計算する', to: '  // IntEnum・StrEnum のメンバーは値で計算する', test: 'tests/oracle.test.js' },
  { name: 'IntEnum：辞書のキーでメンバーを値に読み替えない（{3: "x"}[Priority.HIGH] が KeyError）', file: 'src/engine/values.js',
    from: '    x = mixinValue(x);   // IntEnum・StrEnum のメンバーは値と同じキー', to: '    // IntEnum・StrEnum のメンバーは値と同じキー', test: 'tests/oracle.test.js' },
  { name: 'StrEnum：auto() を名前の小文字にしない（整数になる）', file: 'src/engine/lib/classlib.js',
    from: "raw.cls === AutoClass && cls.enumMixin === 'str' && cls.enumStrValue) {", to: "raw.cls === AutoClass && false) {", test: 'tests/oracle.test.js' },

  // int・float のメソッドと属性（ADR-025）
  { name: 'int：bit_length() で負の数の絶対値を取らない（(-13).bit_length() が 5 になる）', file: 'src/engine/builtins.js',
    from: "return b < 0n ? -b : b; };", to: "return b; };", test: 'tests/oracle.test.js' },
  { name: 'float：NaN の as_integer_ratio() を ValueError にしない（OverflowError になる）', file: 'src/engine/builtins.js',
    from: "  if (Number.isNaN(x)) throw new PyError('ValueError'", to: "  if (false) throw new PyError('ValueError'", test: 'tests/oracle.test.js' },
  { name: 'int：メソッドに渡した引数を黙って捨てる（n.bit_length(2) が TypeError にならない）', file: 'src/engine/signatures.js',
    from: "if (sig.style === '0') { if (args.length) throw", to: "if (sig.style === '0') { if (false) throw", test: 'tests/oracle.test.js' },

  // functools.cached_property（ADR-026）
  { name: 'cached_property：結果をインスタンスに入れない（毎回メソッドを呼ぶ）', file: 'src/engine/builtins.js',
    from: '      obj.attrs[name] = v;\n      refreshInstanceDict(obj);   // __dict__ も合わせる（ADR-027）\n      noteHeapWrite();   // 書き換えの後に知らせる（ADR-016）\n      return v;', to: '      return v;', test: 'tests/oracle.test.js' },
  { name: 'cached_property：インスタンスの属性より先に見る（入れた値・上書きした値を無視して呼び直す）', file: 'src/engine/builtins.js',
    from: "    if (Object.prototype.hasOwnProperty.call(obj.attrs, name)) return obj.attrs[name];\n    if (name === 'args' && obj.args)", to: "    if (Object.prototype.hasOwnProperty.call(obj.attrs, name) && !isCachedProperty(cv)) return obj.attrs[name];\n    if (name === 'args' && obj.args)", test: 'tests/oracle.test.js' },

  // vars() とインスタンスの __dict__（ADR-027）
  { name: '__dict__：辞書を書き換えてもインスタンスに書き戻さない（vars(p)["z"] = 3 の後の p.z が AttributeError）', file: 'src/engine/values.js',
    from: "        view.keys.forEach((k, i) => { obj.attrs[k] = view.values[i]; });", to: '', test: 'tests/oracle.test.js' },
  { name: '__dict__：インスタンスを書き換えても辞書を作り直さない（d = vars(p) の後の p.x = 10 が d に出ない）', file: 'src/engine/values.js',
    from: '  const d = obj.dictView;\n  if (!d) return;', to: '  const d = obj.dictView;\n  return;', test: 'tests/oracle.test.js' },

  // itertools.tee（ADR-028）
  { name: 'tee：控えを共有せず、読んだ値を次のイテレーターに残さない（list(b) が先に読んだ分を欠く）', file: 'src/engine/lib/itertools.js',
    from: '        shared.buffer.push(r.value);', to: '        shared.buffer.push(r.value); pos.fill(pos[i]);', test: 'tests/oracle.test.js' },
  { name: 'tee：いちばん遅いものより前の値を捨てるときに、遅いものの位置を見ない（読めない値が出る）', file: 'src/engine/lib/itertools.js',
    from: '      const low = Math.min(...pos);', to: '      const low = pos[i];', test: 'tests/oracle.test.js' },
  { name: '型の __name__ にモジュールの名前を付けたまま返す（type(chain(...)).__name__ が itertools.chain）', file: 'src/engine/builtins.js',
    from: "    return obj.isType ? n.slice(n.lastIndexOf('.') + 1) : n;", to: '    return n;', test: 'tests/oracle.test.js' },

  // class C(str, Enum)・class N(int, Enum)（ADR-029）
  { name: 'C(str, Enum)：StrEnum と同じ扱いにする（"%s" % Color.RED が red、auto() が名前の小文字）', file: 'src/engine/lib/classlib.js',
    from: '  cls.enumStrValue = cls.mro.some(c => c.enumStrValue);', to: '  cls.enumStrValue = !!cls.enumMixin;', test: 'tests/oracle.test.js' },
  { name: 'C(str, Enum)：%s で値を出す（"%s" % Color.RED が red）', file: 'src/engine/builtins.js',
    from: "type === 's' ? mixinStrValue(v0) : mixinValue(v0);", to: 'mixinValue(v0);', test: 'tests/oracle.test.js' },
  { name: 'C(str, Enum)：書式付きの format() で値を出す（format(Color.RED, ">8") が "     red"）', file: 'src/engine/builtins.js',
    from: '  if (isInstance(v) && (v.cls.enumMixin || isEnumMember(v))) v = str(v);', to: '  if (isInstance(v) && (v.cls.enumMixin || isEnumMember(v))) v = mixinValue(v);', test: 'tests/oracle.test.js' },

  // sys・bisect・operator・datetime.time（ADR-044〜046）
  { name: 'sys.stdin.readline：最後の行に改行がなくても改行を付ける（CPython は付けない）', file: 'src/engine/lib/sys.js',
    from: "(last && rt.stdinNoFinalNewline ? '' : '\\n')", to: "'\\n'", test: 'tests/oracle.test.js' },
  { name: 'bisect：bisect_right も x <= a[mid] で左へ寄せる（同じ値の右に入らない）', file: 'src/engine/lib/bisect.js',
    from: 'if (right ? lt(x, at(mid), ctx.loc) : !lt(at(mid), x, ctx.loc)) hi = mid;', to: 'if (!lt(at(mid), x, ctx.loc)) hi = mid;', test: 'tests/oracle.test.js' },
  { name: 'itemgetter：項目が複数でも最初の 1 つだけを返す（tuple にしない）', file: 'src/engine/lib/operator.js',
    from: 'return this.items.length === 1 ? one(this.items[0]) : makeTuple(this.items.map(one));', to: 'return one(this.items[0]);', test: 'tests/oracle.test.js' },
  { name: 'datetime.time：repr で 0 の分も省く（datetime.time(9) になる）', file: 'src/engine/lib/datetime.js',
    from: 'while (parts.length > 2 && parts[parts.length - 1] === 0) parts.pop();', to: 'while (parts.length > 1 && parts[parts.length - 1] === 0) parts.pop();', test: 'tests/oracle.test.js' },

  // exit() の文と、C で書かれた型の名前（ADR-047）
  { name: 'exit("文")：文を書かずに終わる', file: 'src/engine/py-debugger.js',
    from: "recorder.write(`${str(code)}\\n`, 'warn');", to: '{}', test: 'tests/adr-examples.test.js' },
  { name: '型の名前：C で書かれた型にもモジュールの名前を付けない（date のまま）', file: 'src/engine/values.js',
    from: 'return v.cls.qualifiedName ? `${v.cls.moduleName}.${v.cls.name}` : v.cls.name;', to: 'return v.cls.name;', test: 'tests/oracle.test.js' },

  // 書式化の __format__ と、書式指定を受け付けない値（ADR-043）
  { name: '__format__：書式指定が空のときは __format__ を呼ばない（f"{m}" が __format__ を通らない）', file: 'src/engine/builtins.js',
    from: "    const r = callSpecial(v, '__format__', [spec]);", to: "    const r = spec ? callSpecial(v, '__format__', [spec]) : undefined;", test: 'tests/oracle.test.js' },
  { name: '書式指定：None・リストに書式指定を付けても str() で通す（CPython は TypeError）', file: 'src/engine/builtins.js',
    from: '  if (!isNumber && !isStr(v)) throw', to: '  if (false) throw', test: 'tests/format.test.js' },

  // functools.singledispatch（ADR-030）
  { name: 'singledispatch：MRO をたどらず、値の型そのものだけを見る（Circle が Shape の関数にならない）', file: 'src/engine/lib/functools.js',
    from: '  find(keys) { for (const k of keys) if (this.impls.has(k)) return this.impls.get(k); return this.fn; }', to: '  find(keys) { return this.impls.get(keys[0]) ?? this.fn; }', test: 'tests/oracle.test.js' },
  { name: 'singledispatch：bool を int の派生として数えない（describe(True) が other になる）', file: 'src/engine/lib/functools.js',
    from: "const BUILTIN_BASES = { bool: ['int'] };", to: 'const BUILTIN_BASES = {};', test: 'tests/oracle.test.js' },
  { name: 'singledispatch：@register で型注釈を見ない', file: 'src/engine/lib/functools.js',
    from: '    const ann = resolveFirstAnnotation(t, ctx.loc, this.argIndex);', to: '    const ann = undefined;', test: 'tests/oracle.test.js' },
  { name: '実行の始めに、番号の数だけ戻して表を作り直さない（2 回目の実行で {ValueError: 1, MyErr: 2} のキーがぶつかる）', file: 'src/engine/values.js',
    from: 'export function resetObjectKeys() { funcIds = new WeakMap(); nextFuncId = 1; }', to: 'export function resetObjectKeys() { nextFuncId = 1; }', test: 'tests/value-model.test.js' },

  // dict.update のキーワード引数・組の並び（ADR-031）
  { name: 'dict.update：キーワード引数を入れない', file: 'src/engine/builtins.js',
    from: '  for (const [k, v] of Object.entries(kwargs ?? {})) dictSet(d, k, v, loc);', to: '', test: 'tests/oracle.test.js' },
  { name: 'dict.update・{**a}：keys() を持つ物を辞書として読まない', file: 'src/engine/builtins.js',
    from: "  if (!isDict(src) && !(isInstance(src) && classLookup(src.cls, 'keys') !== undefined)) return null;", to: '  if (!isDict(src)) return null;', test: 'tests/oracle.test.js' },
  { name: 'dict.update：keys() を持つ物の組を、全部読んでから入れる（__getitem__ の中から見た d が空）', file: 'src/engine/builtins.js',
    from: "    add(k, callSpecial(src, '__getitem__', [k]));\n  }\n  return out;", to: "    out.push([k, callSpecial(src, '__getitem__', [k])]);\n  }\n  if (put) out.forEach(([k, v]) => put(k, v));\n  return out;", test: 'tests/oracle.test.js' },
  { name: 'dict.update：組の並びの何番目かを数えない（いつも 0 番目と書く）', file: 'src/engine/builtins.js',
    from: '        dictSet(d, kv[0], kv[1], loc);\n        i++;', to: '        dictSet(d, kv[0], kv[1], loc);', test: 'tests/oracle.test.js' },

  // locals()・globals()・vars()・dir()、__name__（ADR-032）
  { name: 'locals()：値のない変数のキーを消さない（内包表記を出た後も i が残る）', file: 'src/engine/builtins.js',
    from: '    else if (dictHas(d, name)) dictDelete(d, name);', to: '', test: 'tests/oracle.test.js' },
  { name: 'globals()：辞書の書き換えを変数に書き戻さない（globals()["counter"] = 1 が変数にならない）', file: 'src/engine/builtins.js',
    from: '      for (const [k, v] of want) if (b.get(k) !== v || !b.has(k)) proto.set.call(b, k, v);', to: '', test: 'tests/oracle.test.js' },
  { name: 'globals()：変数を書き換えても辞書を合わせ直さない（g["x"] が古い値のまま）', file: 'src/engine/builtins.js',
    from: "  Object.defineProperty(b, 'set', { value(k, v) { const r = proto.set.call(this, k, v); refresh(); return r; }, configurable: true });", to: '', test: 'tests/oracle.test.js' },
  { name: '__name__ を "__main__" にしない', file: 'src/engine/interpreter.js',
    from: "  if (name === '__name__') return '__main__';", to: '', test: 'tests/oracle.test.js' },

  // 辞書の ** 展開（ADR-034）
  { name: '{**a}：** の前の組を先に入れない（{"size": 9, **d} で size が 9 のまま）', file: 'src/engine/interpreter.js',
    from: '          flush();\n          const m = yield ev(e.spread);', to: '          const m = yield ev(e.spread);', test: 'tests/oracle.test.js' },

  // functools.singledispatchmethod（ADR-033）
  { name: 'singledispatchmethod：@register で self の型注釈を見る（self の次の引数を見ない）', file: 'src/engine/lib/functools.js',
    from: '  get argIndex() { return 1; }', to: '  get argIndex() { return 0; }', test: 'tests/oracle.test.js' },
  { name: 'singledispatchmethod：クラスから引いたときも self を前に付ける（Fmt.show(f, 1) の引数がずれる）', file: 'src/engine/lib/functools.js',
    from: '    return yield h.call(impl, this.inst === null ? args : [this.inst, ...args], kwargs);', to: '    return yield h.call(impl, [this.inst, ...args], kwargs);', test: 'tests/oracle.test.js' },

  // 深い再帰の画面のテストを単独で流す（HAR-020、Cpp-HAR-043。台帳 XR-066）
  ...[
    ['単独で流すテストを、ほかと並べて流す', "f.endsWith('.test.js') && !ALONE_TESTS.includes(f)", "f.endsWith('.test.js')"],
    ['後回しにしても、全部を確かめた印を書く', "deferAlone ? 'coverage-part' : 'coverage'", "'coverage'"],
    ['後回しにした確認のあとでソースが変わっても、印を仕上げる', '  if (!r.ok) return false;', '  if (!r.stamp) return false;'],
  ].map(([name, from, to]) => ({ name: `単独のテスト：${name}`, file: 'scripts/lib/alone-tests.mjs', from, to, test: 'tests/harness.test.js' })),

  // 見張りが自分に当たる（HAR-013、Cpp-HAR-034。台帳 XR-022）
  { name: 'hook：while・until の条件の pgrep -f を止めない', file: '.claude/hooks/command-guard.py',
    from: '    if pgrep_full_in_wait(command):', to: '    if False:', test: 'tests/harness.test.js' },
  { name: 'hook：[ ] で自分に当たらない pgrep -f の待ちも止める', file: '.claude/hooks/command-guard.py',
    from: '            if "[" not in p.group(2):', to: '            if True:', test: 'tests/harness.test.js' },
  { name: 'hook：pgrep -f の結果をそのまま kill に渡す形を止めない', file: '.claude/hooks/command-guard.py',
    from: '    if pgrep_full_into_kill(command):', to: '    if False:', test: 'tests/harness.test.js' },

  // 共有のリポジトリの push（HAR-011、Cpp-HAR-032）
  { name: 'hook：共有のリポジトリの push を、ほかのコマンドとつないでも止めない', file: '.claude/hooks/command-guard.py',
    from: '    if other_push and other_push[1]:', to: '    if False:', test: 'tests/harness.test.js' },
  // 共有のリポジトリのブランチの push は、確かめたコミットを名指しする（HAR-018、Cpp-HAR-040）
  { name: 'hook：共有のリポジトリで、名指ししないブランチの push を止めない', file: '.claude/hooks/command-guard.py',
    from: '    if other_push and unpinned_branch_push(other_push[0], other_push[2]):', to: '    if False:', test: 'tests/harness.test.js' },
  { name: 'hook：共有のリポジトリで、行き先だけの push（今のブランチ）を名指しとみなす', file: '.claude/hooks/command-guard.py',
    from: '        return True       # 今のブランチを、その時の先頭まで出す', to: '        return False', test: 'tests/harness.test.js' },

  // 小数（ADR-014）
  { name: '小数：// を Math.floor(x / y) で計算する（5 // 0.04 が 125.0 になる）', file: 'src/engine/interpreter.js',
    from: 'fl(a, b, loc, (x, y) => floatDivmod(x, y)[0])', to: 'fl(a, b, loc, (x, y) => Math.floor(x / y))', test: 'tests/oracle.test.js' },
  { name: '小数：-0.0 を 0.0 と表示する', file: 'src/engine/values.js',
    from: "  if (Object.is(v, -0)) return '-0.0';", to: '', test: 'tests/oracle.test.js' },
  { name: '小数：累乗を JS の ** で計算する（144 ** -3 の最後の桁がずれる）', file: 'src/engine/values.js',
    from: 'if (!Number.isInteger(y) || y === 0 ||', to: 'if (true ||', test: 'tests/oracle.test.js' },
  { name: '小数：sum() で誤差を補正しない（CPython 3.12 の sum([0.1] * 10) は 1.0）', file: 'src/engine/builtins.js',
    from: 'if (isFloat(acc) && c && Number.isFinite(c)) acc = makeFloat(acc.v + c);', to: '', test: 'tests/oracle.test.js' },
  { name: "書式：'%g' を format() と違う規則で書く（'%g' % 1234567.0 が 1234570 になった）", file: 'src/engine/builtins.js',
    from: "${flags.includes('#') ? '#' : ''}.${prec ?? 6}${type}", to: "${flags.includes('#') ? '#' : ''}.${prec ?? 6}${type === 'g' ? 'f' : type}", test: 'tests/oracle.test.js' },
  { name: "float()：'inf'・'nan' を受け付けない", file: 'src/engine/builtins.js',
    from: '      if (special) return makeFloat(', to: '      if (false) return makeFloat(', test: 'tests/oracle.test.js' },

  // 組み込み・モジュール（Phase 5 の報告書 3 節、ADR-013）
  { name: 'max：CPython と違う比べ方をする（> でなく >=。同じ値なら後ろを返す）', file: 'src/engine/builtins.js',
    from: "richCompare(k, bestK, sign > 0 ? '>' : '<', ctx.loc)", to: "richCompare(k, bestK, sign > 0 ? '>=' : '<=', ctx.loc)", test: 'tests/oracle.test.js' },
  { name: 'random：メルセンヌ・ツイスターの初期化を CPython と変える（ADR-013 例 1）', file: 'src/engine/lib/random.js',
    from: 'mt[i] = (Math.imul(1812433253, prev) + i) >>> 0;', to: 'mt[i] = (Math.imul(1812433253, prev) + i + 1) >>> 0;', test: 'tests/oracle.test.js' },
  { name: 'エラーの英語：math domain error の訳を落とす（ADR-010）', file: 'src/engine/messages-en.js',
    from: "  [null, /^数学の関数の定義域の外の値です（math domain error）$/, () => 'math domain error'],\n", to: '', test: 'tests/messages-en.test.js' },
  { name: 'コード表示：文にも式の終わりの位置を付ける（ブロック全体がオレンジになる。ADR-008）', file: 'src/engine/parse.js',
    from: 'end: STATEMENT_TYPES.has(type) ? null : pm.end(to)', to: 'end: pm.end(to)', test: 'tests/adr-examples.test.js' },

  // ハーネス（写した hook。Cpp-HAR-005・007・010・016・020）
  { name: 'hook：運用中のリポジトリの Edit を止めない', file: '.claude/hooks/protect-production.py',
    from: '        if name:\n            deny(REASON.format(name=name))\n        return', to: '        return', test: 'tests/harness.test.js' },
  { name: 'hook：heredoc の中身をコマンドと読む（HAR-005）', file: '.claude/hooks/protect-production.py',
    from: 'for seg in split_segments(strip_heredocs(command)):', to: 'for seg in split_segments(command):', test: 'tests/harness.test.js' },
  { name: 'hook：引用符の中の文字をリダイレクト・区切りと読む（HAR-014、Cpp-HAR-035。台帳 XR-023）', file: '.claude/hooks/protect-production.py',
    from: '            else:\n                out.append("_")', to: '            else:\n                out.append(ch)', test: 'tests/harness.test.js' },
  { name: 'hook：引用符の中の ; ・ | で区切る（HAR-014、Cpp-HAR-035。台帳 XR-023）', file: '.claude/hooks/protect-production.py',
    from: 'for m in re.finditer(r"&&|\\|\\||;|\\||\\n", masked):', to: 'for m in re.finditer(r"&&|\\|\\||;|\\||\\n", command):', test: 'tests/harness.test.js' },
  { name: 'hook：兄弟のタグの一覧を止める（HAR-005）', file: '.claude/hooks/protect-production.py',
    from: 'if sub == "tag" and (not rest', to: 'if False and (not rest', test: 'tests/harness.test.js' },
  { name: 'hook：共有のリポジトリの git add -A を止めない（HAR-007、台帳 XR-013）', file: '.claude/hooks/command-guard.py',
    from: '    bulk = bulk_stage_in_other_repo(command, cwd)\n', to: '    bulk = []\n', test: 'tests/harness.test.js' },
  { name: 'CI：マニュアルの push でも走らせない（HAR-008）', file: '.github/workflows/deploy.yml',
    from: "      - '*.md'\n", to: "      - '*.md'\n      - 'manual/**'\n", test: 'tests/harness.test.js' },
  { name: 'CI：push の実行が公開の実行を取り消す（HAR-008）', file: '.github/workflows/deploy.yml',
    from: '-${{ github.ref }}-${{ github.event_name }}', to: '-${{ github.ref }}', test: 'tests/harness.test.js' },
  { name: 'hook：pkill -f を止めない', file: '.claude/hooks/command-guard.py', from: '           for w in commands_of(command)):', to: '           for w in []):', test: 'tests/harness.test.js' },
  { name: 'hook：同じコマンドの中の書き換え＋コミットを止めない', file: '.claude/hooks/commit-gate.py',
    from: 'def writes_before_commit(command):\n', to: 'def writes_before_commit(command):\n    return False\n', test: 'tests/harness.test.js' },
  { name: 'hook：コミットの前に coverage の印を照らし合わせない', file: '.claude/hooks/commit-gate.py',
    from: '                r = check("coverage")\n                if not r.get("ok"):', to: '                r = check("coverage")\n                if False:', test: 'tests/harness.test.js' },
  { name: 'hook：画面の入口（src/app.js）の変更に test:dom を求めない', file: '.claude/hooks/commit-gate.py',
    from: 'TEST_DOM_PATHS = ("src/", "samples/", "scripts/build.mjs")', to: 'TEST_DOM_PATHS = ("src/engine/", "src/lang/", "samples/")', test: 'tests/harness.test.js' },
  { name: 'hook：heredoc のコミットのメッセージの test:dom を読まない', file: '.claude/hooks/commit-gate.py',
    from: 'if n and "test:dom" not in raw:', to: 'if n and "test:dom" not in command:', test: 'tests/harness.test.js' },
  { name: 'hook：台帳の済みの項目も見せる', file: '.claude/hooks/cross-repo-ledger.py',
    from: 'if not meta or meta.get("status") != "open":', to: 'if not meta:', test: 'tests/harness.test.js' },
  { name: 'hook：引継ぎより新しい作業中のファイルを見ない', file: '.claude/hooks/handoff-gate.py',
    from: 'if os.path.isfile(full) and os.path.getmtime(full) > handoff_time:', to: 'if False:', test: 'tests/harness.test.js' },
  { name: 'hook：引継ぎに触れないコミットを見ない', file: '.claude/hooks/handoff-gate.py',
    from: 'if HANDOFF not in touched.split("\\n") and int(ct) > handoff_time:', to: 'if False:', test: 'tests/harness.test.js' },
  { name: 'hook：セッションの始まりに、引継ぎの古い節まで見せる（Java-HAR-007）', file: '.claude/hooks/handoff-show.py',
    from: 'if lines[i].startswith("## ")), len(lines))', to: 'if False), len(lines))', test: 'tests/harness.test.js' },
  { name: 'hook：文書を変えたコミットの前に、文書のテストを流さない（Cpp-HAR-022）', file: '.claude/hooks/commit-gate.py',
    from: 'if any(f.startswith(DOCS_PATHS) for f in files):', to: 'if False:', test: 'tests/harness.test.js' },
  // 画面の作業ブランチのタグの前の印は、タグを作るときだけ求める（一覧を見るだけの形を止めない。HAR-019、Cpp-HAR-041、台帳 XR-042）
  { name: 'hook：タグの一覧の形（--sort・--contains など）も、タグを作る形とみなす', file: '.claude/hooks/commit-gate.py',
    from: '    if any(a.split("=")[0] in TAG_LIST_OPTS or (a.startswith("-n") and a[2:].isdigit()) for a in args):\n        return False\n', to: '', test: 'tests/harness.test.js' },
  { name: 'hook：タグの選択肢の値（-m のメッセージ）を、タグの名前とみなさない', file: '.claude/hooks/commit-gate.py',
    from: '        if a in TAG_VALUE_OPTS:\n            skip = True\n            continue\n', to: '', test: 'tests/harness.test.js' },
  { name: 'test:dom：比べる相手の古いタグの依存に向けない（--base-core・--base-visualizer が効かない）', file: 'scripts/lib/dom-capture.mjs',
    from: '  return Object.hasOwn(overrides, name) ? overrides[name] : join(modulesDir, name);', to: '  return join(modulesDir, name);', test: 'tests/harness.test.js' },
  { name: 'test:dom：抜ける前に配信のサーバーを止めない（Cpp-HAR-017）', file: 'scripts/capture-dom.mjs',
    from: 'for (const ctx of servers) await ctx.dispose();\n', to: '', test: 'tests/harness.test.js' },
  { name: '道具：ポートがふさがっていても次のポートを試さない（Cpp-HAR-023・台帳 XR-010）', file: 'scripts/lib/serve-free.mjs',
    from: "if (!/address already in use/.test(e.message) || i === tries - 1) throw e;", to: 'throw e;', test: 'tests/harness.test.js' },
  { name: 'test:dom：?code= のサンプルの読み込みを待たずに実行する（Java-HAR-002）', file: 'scripts/lib/dom-capture.mjs',
    from: "  if (new URL(url).searchParams.has('code')) await page.waitForFunction(", to: "  if (false) await page.waitForFunction(", test: 'tests/harness.test.js' },

  // 文書の約束（tests/docs.test.js・tests/manual.test.js）
  { name: 'マニュアル：日本語版だけ使える範囲の表を直し忘れる（Cpp-HAR-019）', file: 'manual/manual.html',
    from: '<code>True</code>／<code>False</code>、<code>None</code>、', to: '<code>True</code>／<code>False</code>、', test: 'tests/manual.test.js' },
  { name: '文書：例のテストのない ADR', file: 'docs/adr/ADR-099-probe.md', from: null, to: '# ADR-099\n\n## 利用者に見える例\n', test: 'tests/docs.test.js' },
  { name: '文書：索引にない HAR', file: 'docs/harness/HAR-099-probe.md', from: null, to: '# HAR-099\n', test: 'tests/docs.test.js' },
  { name: '文書：台帳の番号のない、他のリポジトリに回した課題（Cpp-HAR-016）', file: 'docs/adr/ADR-098-probe.md', from: null,
    to: '# ADR-098\n\n## 影響\n\n- 画面の変更になるので、使ってみてから決める\n', test: 'tests/docs.test.js' },
  { name: '文書：ADR を足しても、写しの反映済みの印を上げない（Cpp-HAR-021）', file: 'docs/adr/ADR-097-probe.md', from: null, to: '# ADR-097\n', test: 'tests/docs.test.js' },
  // 兄弟のリポジトリを使う文書のテストが、一時的な作業ツリーでも飛ばされない（HAR-009、Cpp-HAR-030、台帳 XR-014）
  { name: '文書：台帳にない番号（XR-NNN）を引継ぎに書く（HAR-009）', file: 'docs/handoff.md', from: '\n### 今の状態\n', to: '\n### 今の状態\n\n- 台帳 XR-999 の probe\n', test: 'tests/docs.test.js' },
  { name: '文書：CppVisualizer の HAR を読んだ印を古くする（HAR-009）', file: 'docs/harness/README.md', from: '<!-- 反映済み: Cpp-HAR-0', to: '<!-- 反映済み: Cpp-HAR-001 --><!-- 0', test: 'tests/docs.test.js' },
  { name: '文書：引継ぎに古い「0.」の節を残す（Cpp-HAR-021）', file: 'docs/handoff.md', from: '\n## 0. 最新', to: "\n## 0'. 前のセッション\n\n## 0. 最新", test: 'tests/docs.test.js' },

  // わざと壊す確認そのものの選び方（HAR-015、Cpp-HAR-036。台帳 XR-034）。壊す場所の文字列は、この表の中に同じ並びで書かない
  // （表もこのファイルにあるので 2 か所になる。' + ' で分ける）
  ...[
    ['テストのファイルが変わっても流し直さない', 'scripts/mutation-check.mjs', 'for (const f of [m.file, ' + 'm.test]) if', 'for (const f of [m.file]) if'],
    ['コミットするテストのファイルに関わる通りを選ばない', 'scripts/mutation-check.mjs', '(f === m.file || ' + 'f === m.test ||', '(f === m.file ||'],
    ['前に通った鍵と比べず、新しい通りだけを流す', 'scripts/mutation-check.mjs', '&& keys[m.name] ' + '!== mutationKey(m, root));', '&& !(m.name in keys));'],
    ['見逃した通りの鍵を印に残す', 'scripts/mutation-check.mjs', ' && !drop.' + 'includes(n)));', '));'],
    ['コミットの前に通りの印を照らし合わせない', '.claude/hooks/commit-gate.py', 'r = mutation_status(files)\n            if not r.get("ok"):', 'r = mutation_status(files)\n            if False:'],
    ['全部を流してから 1 日たっても知らせない', '.claude/hooks/handoff-show.py', 'timedelta(days=1)', 'timedelta(days=7)'],
    // 一時的な作業ツリーを残さない（HAR-017、Cpp-HAR-037。台帳 XR-035）
    ['前の回が残した作業ツリーを片付けない', 'scripts/mutation-check.mjs', 'return m && !(m[1] && ' + 'alive(Number(m[1])));', 'return false;'],
    ['テストを止めるとき、node --test の親だけを止める', 'scripts/mutation-check.mjs', "try { process.kill(-p.pid, " + "'SIGKILL'); }", "try { process.kill(p.pid, 'SIGKILL'); }"],
  ].map(([name, file, from, to]) => ({ name: `わざと壊す確認：${name}`, file, from, to, test: 'tests/harness.test.js' })),
  // 画面が JS のエンジンから読み込む名前を集める（HAR-016、Cpp-HAR-038。台帳 XR-036）
  ...[
    ['as の別名を名前と読む', 'const name = part.trim().split(' + '/\\s+as\\s+/)[0];', 'const name = part.trim().split(/\\s+/).pop();'],
    ['入れ子のディレクトリを見ない', 'if (e.isDirectory()) ' + 'walk(join(d, e.name));', 'if (e.isDirectory()) continue;'],
  ].map(([name, from, to]) => ({ name: `ビルド：JS のエンジンの代わりで、${name}`, file: 'scripts/build.mjs', from, to, test: 'tests/harness.test.js' })),

  // エラーの文面（ADR-010 の追記。ADR-019 の調べで見つけた抜け）
  { name: 'エラーの文面：0 で割ったときに演算と型を書き分けない（7 // 0 が division by zero になる。ADR-010 例6）', file: 'src/engine/interpreter.js',
    from: "if (isZero(b)) throw zeroDiv(loc, '//', !ints);", to: "if (isZero(b)) throw zeroDiv(loc, '/', false);", test: 'tests/adr-examples.test.js' },
  { name: 'エラーの文面：except* を構文エラーにしない（内部の名前の出る文面になる。ADR-010 例7）', file: 'src/engine/parse.js',
    from: "if (c[i + 1] && isTok(c[i + 1], '*')) unsupported('except*', k);", to: '', test: 'tests/adr-examples.test.js' },

  // インタープリター単体（ADR-019）：約束した API と配布物
  { name: 'ライブラリ：エラーメッセージの既定の言語を日本語にする（ADR-019 決定 4）', file: 'src/lib/py-interpreter.js',
    from: "lang = 'en' } = {}) {", to: "lang = 'ja' } = {}) {", test: 'tests/library.test.js' },
  { name: 'ライブラリ：上限で止まったのを step-limit にしない（runtime-error などになる）', file: 'src/lib/py-interpreter.js',
    from: 'if (cause instanceof RangeError && MAX_STEPS_MESSAGE.test(cause.message)) {', to: 'if (false) {', test: 'tests/library.test.js' },
  { name: 'ライブラリ：大きな整数を JSON の数にする（桁が丸められる）', file: 'src/lib/to-json.js',
    from: "const intJSON = (v) => (typeof v === 'bigint' ? { type: 'int', value: String(v) } : v);", to: 'const intJSON = (v) => Number(v);', test: 'tests/library.test.js' },
  { name: 'ライブラリ：2 か所から指される入れ物に id を付けない（ref の行き先が分からない）', file: 'src/lib/to-json.js',
    from: 'if (seen.get(v) > 1) { ids.set(v, ids.size + 1); out.id = ids.get(v); }', to: 'if (seen.get(v) > 1) { ids.set(v, ids.size + 1); }', test: 'tests/library.test.js' },
  { name: 'ライブラリ：repr で利用者の __repr__ を実行の記録器の上で呼ぶ（トレースにイベントが足される）', file: 'src/lib/to-json.js',
    from: '  installInvoker({ recorder: createRecorder(DETACHED_MAX_STEPS), stdin: [] });\n', to: '', test: 'tests/library.test.js' },
  { name: 'ライブラリ：配布物の先頭に、中に含めたパッケージのライセンスを書かない', file: 'scripts/build-lib.mjs',
    from: "    ...packages.map(p => ` *   ${p.name} (${p.license}) ${p.copyright}`),\n", to: '', test: 'tests/library.test.js' },
  { name: 'ライブラリ：Release の前に、変更の記録に今の版の行があるかを確かめない', file: 'scripts/build-lib.mjs',
    from: "return !!m && m[2].split('\\n').some(l => l.startsWith(`| ${version} |`));", to: 'return true;', test: 'tests/library.test.js' },
  { name: 'ライブラリ：共通コアのタグが変わっても、Release に出していない変更として知らせない', file: 'scripts/lib/unreleased.mjs',
    from: "const coreChanged = coreAt(last) !== coreAt('HEAD');", to: 'const coreChanged = false;', test: 'tests/library.test.js' },

  // 組み込み関数の引数（ADR-049）
  { name: '引数の決まりを確かめない（多すぎる引数・知らない名前の引数を黙って捨てる）', file: 'src/engine/interpreter.js',
    from: '  if (callee?.pySig) [args, kwargs]', to: '  if (false) [args, kwargs]', test: 'tests/adr-examples.test.js' },
  { name: '引数の決まり：まだ使わない引数を「まだ対応していません」にせず捨てる', file: 'src/engine/signatures.js',
    from: '    if (!p.notYet) continue;', to: '    continue;', test: 'tests/adr-examples.test.js' },
  { name: 'split：分ける回数を捨てる（台帳 XR-068）', file: 'src/engine/text.js',
    from: 'for (let j; out.length < max && (j', to: 'for (let j; (j', test: 'tests/adr-examples.test.js' },
  { name: 'rsplit：空白で分けるとき、残りの後ろの空白を落とさない', file: 'src/engine/text.js',
    from: '    while (end > 0 && isSpace(s[end - 1])) end--;', to: '    while (end > 0 && out.length < max && isSpace(s[end - 1])) end--;', test: 'tests/oracle.test.js' },
  { name: 'pow：3 引数の整数を小数に直してから計算する（台帳 XR-068）', file: 'src/engine/builtins.js',
    from: 'args.map(a => BigInt(asInt(a)));', to: 'args.map(a => BigInt(num(a)));', test: 'tests/adr-examples.test.js' },
  { name: '比較：大きな整数と小数を、小数に直して比べる（2**53 + 1 == 2.0**53 が True になる）', file: 'src/engine/values.js',
    from: "(typeof v === 'bigint' ? v : num(v)));   // JS", to: '(num(v)));   // JS', test: 'tests/oracle.test.js' },

  // 字下げと小数（台帳 XR-068）
  { name: '字下げ：タブと空白の 2 通りの数え方の食い違いを見ない（TabError にならない）', file: 'src/engine/parse.js',
    from: '      if (col === top.col ? alt !== top.alt : col > top.col && alt <= top.alt) throw', to: '      if (false) throw', test: 'tests/parse.test.js' },

  // __call__（ADR-050）
  { name: '__call__：インスタンスの属性の __call__ も呼ぶ（CPython はクラスだけを見る）', file: 'src/engine/interpreter.js',
    from: "    const m = classLookup(callee.cls, '__call__');", to: "    const m = callee.attrs.__call__ ?? classLookup(callee.cls, '__call__');", test: 'tests/oracle.test.js' },
  { name: '__call__：callable() が、クラスの __call__ を見ない', file: 'src/engine/objects.js',
    from: "  || (isInstance(v) && classLookup(v.cls, '__call__') !== undefined);", to: '  || false;', test: 'tests/adr-examples.test.js' },
  // まだ対応していない名前と書き間違い（ADR-051）
  { name: 'まだ対応していない名前（ADR-051）：Python にある名前も、書き間違いとして知らせる', file: 'src/engine/unsupported.js',
    from: '  if (owner !== null) return known(', to: '  if (false) return known(', test: 'tests/adr-examples.test.js' },
  { name: 'まだ対応していない名前：標準ライブラリのモジュールを、見つからないモジュールとして知らせる', file: 'src/engine/unsupported.js',
    from: 'STDLIB_MODULES.has(name.split(\'.\')[0])', to: 'false', test: 'tests/adr-examples.test.js' },
  { name: 'まだ対応していない名前：どちらか分からないときの補足を付けない', file: 'src/engine/unsupported.js',
    from: '    if (!names) unsure = true;', to: '', test: 'tests/adr-examples.test.js' },
  { name: 'まだ対応していない名前：まだ呼ばない特殊メソッド（__del__）を黙って無視する', file: 'src/engine/unsupported.js',
    from: '  for (const n of names) if', to: '  for (const n of []) if', test: 'tests/adr-examples.test.js' },
  { name: 'まだ対応していない名前：hasattr() が、まだ対応していない名前で止まる', file: 'src/engine/builtins.js',
    from: '      if (e.existsInPython) return true;', to: '      if (false) return true;', test: 'tests/adr-examples.test.js' },
  { name: 'まだ対応していない構文を「構文エラー」と表示する', file: 'src/engine/parse.js',
    from: '    this.message = `NotImplemented: ${this.body}（${line}行目）`;\n', to: '', test: 'tests/adr-examples.test.js' },
  { name: '行継続：文字列の中の # をコメントと見て、続きの行を「予期しないインデント」と言う', file: 'src/engine/parse.js',
    from: '/\\\\\\s*$/.test(code);', to: '/\\\\\\s*$/.test(line.replace(/#.*$/, \'\'));', test: 'tests/adr-examples.test.js' },
  { name: '複合代入（|=・*=）を、その場で書き換えずに代入し直す', file: 'src/engine/interpreter.js',
    from: '  return updateInPlace(op, cur, rhs, loc) ? cur : binop(op, cur, rhs, loc, `${op}=`);', to: '  return binop(op, cur, rhs, loc, `${op}=`);', test: 'tests/oracle.test.js' },
  // 書式の 0 埋め・title・sum・from __future__（ADR-053、台帳 XR-081）
  { name: '書式（ADR-053）：そろえ方を書くと、幅の前の 0 で埋めない', file: 'src/engine/builtins.js',
    from: "  const fill = fill0 ?? (zero ? '0' : ' ');", to: "  const fill = fill0 ?? (zero && !align0 ? '0' : ' ');", test: 'tests/adr-examples.test.js' },
  { name: '書式（ADR-053）：埋めた 0 に桁区切りを入れない', file: 'src/engine/builtins.js',
    from: "      if (fill === '0' && align === '=') {", to: '      if (false) {', test: 'tests/adr-examples.test.js' },
  { name: 'f 文字列（ADR-053）：= で始まる書式指定を読ませ直さない', file: 'src/engine/parse.js',
    from: "src[n.to + 1] === '=') fixes.push([n.to + 1, ' ']);", to: "src[n.to + 1] === '=') void 0;", test: 'tests/adr-examples.test.js' },
  { name: 'title（ADR-053）：大文字・小文字のない文字（’）の後も、小文字にする', file: 'src/engine/text.js',
    from: '    prevCased = CASED.test(c);', to: "    prevCased = CASED.test(c) || c === '’';", test: 'tests/adr-examples.test.js' },
  { name: 'title（ADR-053）：単語の先頭の形の表を使わない（ǆ を Ǆ にする）', file: 'src/engine/text.js',
    from: 'const titleChar = (c) => TITLE_TABLE.get(c) ?? c.toUpperCase();', to: 'const titleChar = (c) => c.toUpperCase();', test: 'tests/adr-examples.test.js' },
  { name: 'swapcase（ADR-053）：語の終わりの Σ を σ にする', file: 'src/engine/text.js',
    from: "  return j === cs.length || !CASED.test(cs[j]) ? 'ς' : 'σ';", to: "  return 'σ';", test: 'tests/oracle.test.js' },
  { name: 'sum（ADR-053）：初めの値が数でないとき、足さずに捨てる', file: 'src/engine/builtins.js',
    from: "      if (!isNum(v) || !isNum(acc)) { acc = ctx.binop('+', acc, v0); continue; }", to: "      if (!isNum(v) || !isNum(acc)) { continue; }", test: 'tests/adr-examples.test.js' },
  { name: 'sum（ADR-053）：初めの値の文字列を受け付ける', file: 'src/engine/builtins.js',
    from: "    if (isStr(acc)) throw new PyError('TypeError', \"sum() では文字列を足せません", to: "    if (false) throw new PyError('TypeError', \"sum() では文字列を足せません", test: 'tests/adr-examples.test.js' },
  { name: '__future__（ADR-053）：division を載せない', file: 'src/engine/lib/typing.js',
    from: "  division: \"(2, 2, 0, 'alpha', 2), (3, 0, 0, 'alpha', 0), 131072\",\n", to: '', test: 'tests/adr-examples.test.js' },
  // 自作のクラスの特殊メソッド（ADR-052）
  { name: '特殊メソッド（ADR-052）：+= で __iadd__ を呼ばない', file: 'src/engine/interpreter.js',
    from: '  const r = callSpecial(cur, `__i${OP_METHODS[op]}__`, [rhs]);', to: '  const r = undefined;', test: 'tests/adr-examples.test.js' },
  { name: '特殊メソッド：派生クラスの __r…__ を先に呼ばない', file: 'src/engine/interpreter.js',
    from: 'tries[first ? \'unshift\' : \'push\']', to: 'tries[\'push\']', test: 'tests/oracle.test.js' },
  { name: '特殊メソッド：__new__ が別の物を返しても __init__ を呼ぶ', file: 'src/engine/interpreter.js',
    from: '  if (own !== undefined && !(isInstance(inst) && inst.cls.mro.includes(cls))) return inst;\n', to: '  if (own !== undefined && !isInstance(inst)) return inst;\n', test: 'tests/oracle.test.js' },
  { name: '特殊メソッド：__getattr__ を、property の中の AttributeError では呼ばない（見つからない属性でも）', file: 'src/engine/builtins.js',
    from: '    if (hasSpecial(obj, \'__getattr__\') && isAttributeError(e))', to: '    if (false)', test: 'tests/adr-examples.test.js' },
  { name: '特殊メソッド：__set__ のあるディスクリプターより、インスタンスの属性を先に見る', file: 'src/engine/builtins.js',
    from: '    if (hasSpecial(cv, \'__get__\') && (hasSpecial(cv, \'__set__\') || hasSpecial(cv, \'__delete__\')))', to: '    if (false)', test: 'tests/oracle.test.js' },
  { name: '特殊メソッド：__deepcopy__ の結果を覚えない（同じ物を 2 回コピーする）', file: 'src/engine/lib/collections.js',
    from: '[memo.dict]); memo.set(v, c); return c; }', to: '[memo.dict]); return c; }', test: 'tests/oracle.test.js' },
];

// 表はテストからも読む（壊す場所がソースにあるかを、全体を流す前に確かめる。tests/harness.test.js。HAR-010、Cpp-HAR-031）
export { MUTATIONS };

// ── 通りごとの印（HAR-015、Cpp-HAR-036。台帳 XR-034） ──

const STAMP = () => join(stampDir(), 'mutation.json');
const contents = (root, f) => existsSync(join(root, f)) ? readFileSync(join(root, f)) : Buffer.from('\0absent\0');

/**
 * 文書（引継ぎ・マニュアル・ADR）は、文書のテストに読ませる材料として壊すだけなので、中身は鍵に入れない
 * （引継ぎはセッションごとに変わり、文書だけのコミットのたびに流すことになる。文書のテストは commit-gate.py がその場で流す。
 * 壊す場所が残っているかは tests/harness.test.js の HAR-010 のテストが見る）
 */
export const isDoc = (f) => /^(docs\/|manual\/|CLAUDE\.md$|README(\.en)?\.md$)/.test(f);

/** 通りの鍵：壊し方（ファイル・壊す前後・テスト）と、壊すファイル・テストのファイルの中身のハッシュ */
export function mutationKey(m, root = ROOT) {
  const h = createHash('sha256').update(JSON.stringify([m.file, m.from, m.to, m.test])).update('\0');
  for (const f of [m.file, m.test]) if (!isDoc(f)) h.update(f).update('\0').update(contents(root, f)).update('\0');
  return h.digest('hex');
}

/** 通りが、変えたファイルに関わるか（壊すファイル・テストのファイル。表そのものを変えたら、どれも関わる。文書は見ない） */
export function touches(m, files) {
  return files.some(f => !isDoc(f) && (f === m.file || f === m.test || f === 'scripts/mutation-check.mjs'));
}

/** まだ流していない（前に通ってから鍵が変わった）通り。files があれば、それに関わる通りだけ */
export function selectStale(list, keys, { files = null, root = ROOT } = {}) {
  return list.filter(m => (!files || touches(m, files)) && keys[m.name] !== mutationKey(m, root));
}

export function readMutationStamp() {
  try { return JSON.parse(readFileSync(STAMP(), 'utf8')); } catch { return { keys: {} }; }
}

/** 通った通りの鍵を印に足し、見逃した通り（drop）と表にない名前は消す。full なら、全部を流して見逃しがなかった日時も書く */
export function writeMutationStamp(passed, { full = false, drop = [], list = MUTATIONS } = {}) {
  const old = readMutationStamp();
  const names = new Set(list.map(m => m.name));
  const keys = Object.fromEntries(Object.entries({ ...old.keys, ...passed }).filter(([n]) => names.has(n) && !drop.includes(n)));
  const stamp = { name: 'mutation', at: new Date().toISOString(), fullAt: full ? new Date().toISOString() : old.fullAt ?? null, keys };
  mkdirSync(stampDir(), { recursive: true });
  writeFileSync(STAMP(), JSON.stringify(stamp, null, 2));
  return stamp;
}

// ── 一時的な作業ツリーの片付け（HAR-017、Cpp-HAR-037。台帳 XR-035） ──

/**
 * 前の回が残した一時的な作業ツリー・ディレクトリ。名前に作ったプロセスの番号を入れ、その番号のプロセスがもういない
 * （または番号のない古い名前の）ものを返す。SIGKILL で止められると exit の片付けが動かず残る
 * @param {string[]} dirs 候補（/tmp の pyv-mutation-* と、git worktree list の作業ツリー）
 * @param {(pid: number) => boolean} alive
 */
export function staleMutationDirs(dirs, alive) {
  return [...new Set(dirs)].filter(dir => {
    const m = basename(dir).match(/^pyv-mutation-(?:(\d+)-)?/);
    return m && !(m[1] && alive(Number(m[1])));
  });
}
const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** テストを自分のプロセスグループで動かす（止めるときに、node --test の子のテストのプロセスまで止めるため） */
export function spawnGroup(cmd, args, opts) {
  return spawn(cmd, args, { ...opts, detached: true });
}
/**
 * プロセスグループごと止める。node --test の親だけを止めると、子のテストのプロセスが動き続け、
 * 消した後の作業ツリーに書き込んでディレクトリを作り直す（CppVisualizer で /tmp に 4 つ残っていた。Cpp-HAR-037）
 */
export function killGroup(p) {
  try { process.kill(-p.pid, 'SIGKILL'); } catch { try { p.kill('SIGKILL'); } catch { /* もう終わった */ } }
}

if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) main();

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--status') {
    // commit-gate.py が使う：変えたファイル（引数）に関わる通りのうち、まだ流していないもの
    const stale = selectStale(MUTATIONS, readMutationStamp().keys ?? {}, { files: args.slice(1) });
    console.log(JSON.stringify({ ok: !stale.length, stale: stale.map(m => m.name) }));
    process.exit(stale.length ? 1 : 0);
  }
  const all = args.includes('--all');
  const deferAlone = args.includes('--defer-alone'), aloneOnly = args.includes('--alone');
  const only = args.filter(a => !['--all', '--defer-alone', '--alone'].includes(a));
  const isAlone = (m) => ALONE_TESTS.includes(m.test);
  const keysAtStart = new Map(MUTATIONS.map(m => [m.name, mutationKey(m)]));   // 確かめる中身（途中で変わった通りは印に書かない。Cpp-HAR-004）
  const selected = all ? MUTATIONS
    : only.length ? MUTATIONS.filter(m => only.some(o => m.name.includes(o)))
    : selectStale(MUTATIONS, readMutationStamp().keys ?? {});
  const targets = selected.filter(m => deferAlone ? !isAlone(m) : aloneOnly ? isAlone(m) : true);
  if (deferAlone && targets.length < selected.length) console.log(`単独で流すテストを使う ${selected.length - targets.length} 通りは後回し（ほかの確認が終わったら npm run test:alone）`);
  if (!targets.length) {
    console.log(only.length ? '名前に合う通りがない' : `前に通ってから変わった通りはない（${MUTATIONS.length} 通り。全部を流すときは --all）`);
    process.exit(only.length ? 1 : 0);
  }
  if (!all && !only.length) console.log(`前に通ってから変わった ${targets.length} 通り（${MUTATIONS.length} 通りのうち）を流す（全部は --all）`);
  // 並べる数（HAR-013。Cpp-HAR-034・GoVisualizer の HAR-009 の写し。台帳 XR-022）：作業ツリーを 1 つずつ作り、それぞれで 1 通りずつ流す。
  // 1 つずつ順に流すと時間がかかり、1 回分の作業の待ちのいちばん長い所だった。画面のテストは空いたポートを探し（serve-free）、一時的なファイルは実行ごとに作るので、並べてもぶつからない
  const jobs = Math.max(1, Math.min(Number(process.env.PYV_MUTATION_JOBS) || Math.min(4, cpus().length), targets.length));

  // 一時的な作業ツリー：HEAD に、今の作業中の変更（追跡中・未追跡）を重ねる
  const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
  const overlay = overlayFiles(ROOT);
  const dirs = [];
  // 前の回が SIGKILL で止められて残した作業ツリー・ディレクトリを片付ける（HAR-017）
  const listed = [...git('worktree', 'list', '--porcelain').matchAll(/^worktree (.+)$/gm)].map(m => m[1]);
  const inTmp = readdirSync(tmpdir()).filter(n => n.startsWith('pyv-mutation-')).map(n => join(tmpdir(), n));
  for (const dir of staleMutationDirs([...listed, ...inTmp], isAlive)) {
    console.log(`前の回が残した作業ツリーを片付けます：${dir}`);
    try { git('worktree', 'remove', '--force', dir); } catch { rmSync(dir, { recursive: true, force: true }); }
  }
  git('worktree', 'prune');
  process.on('exit', () => {
    for (const p of running) killGroup(p);
    for (const dir of dirs) { try { git('worktree', 'remove', '--force', dir); } catch { rmSync(dir, { recursive: true, force: true }); } }
  });
  // 止められたときも片付ける（止めた後に一時的な作業ツリーが残った。GoVisualizer の HAR-009。Cpp-HAR-034）
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(130));
  const running = new Set();
  for (let w = 0; w < jobs; w++) {
    const dir = mkdtempSync(join(tmpdir(), `pyv-mutation-${process.pid}-`));
    git('worktree', 'add', '--detach', dir, 'HEAD');
    dirs.push(dir);
    for (const f of overlay.copy) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      cpSync(join(ROOT, f), join(dir, f));
    }
    for (const f of overlay.remove) rmSync(join(dir, f), { force: true });
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  }

  /**
   * テストを流し、通ったか。時間切れは 'timeout'（見つけたことにしない。GoVisualizer の HAR-002）。
   * node --test は SIGTERM を自分で受け止めるので、忙しいと止まらない（40 分以上止まらなかった）。SIGKILL で止める
   */
  function passes(dir, test) {
    return new Promise((res) => {
      const p = spawnGroup('node', ['--test', test], { cwd: dir, stdio: 'ignore' });
      running.add(p);
      const timer = setTimeout(() => killGroup(p), 600_000);
      p.on('close', (code, signal) => { clearTimeout(timer); running.delete(p); res(signal === 'SIGKILL' ? 'timeout' : code === 0); });
    });
  }
  /** 仕事の列を、作業ツリーの数だけ並べて片付ける（作業ツリーごとに 1 つずつ）。単独で流すテストの仕事は、ほかが終わってから 1 つずつ（HAR-020） */
  async function pool(items, testOf, work) {
    const queue = items.filter(x => !ALONE_TESTS.includes(testOf(x)));
    await Promise.all(dirs.map(async (dir) => { while (queue.length) await work(dir, queue.shift()); }));
    for (const x of items.filter(x => ALONE_TESTS.includes(testOf(x)))) await work(dirs[0], x);
  }

  // 壊す前に、使うテストがすべて通ることを確かめる（もともと失敗していたら、見つけたことにならない）
  const broken = [];
  await pool([...new Set(targets.map(m => m.test))], t => t, async (dir, t) => { if (await passes(dir, t) !== true) broken.push(t); });
  if (broken.length) { console.log(`✗ 壊す前から ${broken.join('・')} が失敗している（先に直す）`); process.exit(1); }

  let missed = 0;
  const passed = {}, failed = [];
  await pool(targets, m => m.test, async (dir, m) => {
    const p = join(dir, m.file);
    const orig = m.from === null ? null : readFileSync(p, 'utf8');
    if (orig !== null && orig.split(m.from).length !== 2) {
      console.log(`? ${m.name}：壊す場所が見つからない（${m.file}。ソースが変わったら、ここを直す）`);
      missed++;
      failed.push(m.name);
      return;
    }
    writeFileSync(p, orig === null ? m.to : orig.replace(m.from, m.to));
    const r = await passes(dir, m.test);
    const caught = r === false;
    if (orig === null) rmSync(p); else writeFileSync(p, orig);
    console.log(`${caught ? '✓' : '✗'} ${m.name}${caught ? '' : r === 'timeout' ? `：${m.test} が 10 分で終わらない（時間切れ。テストの書き方を直す）` : `：${m.test} が見逃した`}`);
    if (!caught) { missed++; failed.push(m.name); }
    else if (mutationKey(m) === keysAtStart.get(m.name)) passed[m.name] = keysAtStart.get(m.name);
  });
  console.log(missed ? `\n${targets.length} 通りのうち ${missed} 通りを見逃した（テストを直す）` : `\n${targets.length} 通りすべてを、テストが見つけた（${jobs} つ並べて流した）`);
  // 見つけた通りの鍵を印に書く（コミットの前に、hook がコミットするファイルに関わる通りを照らし合わせる）
  const full = all && targets.length === MUTATIONS.length;   // 後回しにした通りがあれば、全部を流したことにしない
  const changed = targets.filter(m => keysAtStart.get(m.name) !== mutationKey(m)).length;
  writeMutationStamp(passed, { full: full && !missed && !changed, drop: failed });
  console.log(`印を書いた（.harness/mutation.json。${Object.keys(passed).length} 通り${full && !missed && !changed ? '。全部の通りを流した日時も' : ''}）`);
  if (changed) console.log(`確かめている途中で ${changed} 通りのファイルが変わったので、その通りは印に書かない（もう一度流す）`);
  process.exit(missed ? 1 : 0);
}
