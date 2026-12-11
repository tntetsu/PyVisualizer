# ADR-019: インタープリター単体の配布（py-interpreter）

- ステータス: 採用（2026-12-11、田中さん「6 項目とも案のとおりで進めてください」。計画は [library-plan.md](../library-plan.md)）
- 日付: 2026-12-11
- 関係：使い方の説明は [library.md](../library.md)（英語は [library.en.md](../library.en.md)）。言語に依存しない手順は [multilang-plan.md](../multilang-plan.md) の 8 節

## 背景

PyVisualizer のエンジン（`src/engine/`）を、画面とは別に「Python のインタープリター単体」として配る。プログラミング教育の研究者や教材の作り手が、実行の過程（トレース）を、ブラウザだけで、式の評価の単位で受け取り、自分の可視化・自動採点・学習ログの分析に使えるようにする。JSInterpreter が JSVisualizer の部品であり、単体のライブラリでもあるのと同じ位置づけ。Pyodide・Skulpt はブラウザで Python を動かすが実行の過程を出さず、Python Tutor はサーバーの CPython が要り、記録は行ごとで、ライブラリとして組み込めない。

相談して決めたこと：置き場所は PyVisualizer のリポジトリの中（配布物を 1 つ足す）。共通コア（`js-interpreter/core`）は JSInterpreter の作業ブランチにあり main へのマージは学期後なので、npm には出さず、esbuild で共通コアと `@lezer/python` を中に含めた 1 つの ES モジュールにして GitHub Pages に置き、版の付いたものは GitHub Release にも付ける。JSInterpreter・JSVisualizer には触らない。Node の CLI は `scripts/run.mjs` を土台にする。最初の版は 0.x で、トレースの形式は変わりうると明記する。

今のエンジンをそのまま約束できない理由（[library-plan.md](../library-plan.md) 2 節）：

- `runPython` は Python のエラーで例外を投げ、途中までのトレースは例外の `partialTrace` にしかない。`PyDebugger` はエラーで終わるプログラムからは作れない
- トレースの値は内部の表現（float は `PyFloat`、dict は `{__type__: 'PyDict', …}`、関数はクロージャーのスコープまで。[ADR-002](ADR-002-python-value-representation.md)）で、JSON にできない。これを約束すると中を直せなくなる
- `lang: 'en'` で英語になるのは `except` で捕まえた `str(e)` だけで、投げるエラーの文面は日本語のまま（画面が英語に直している。[ADR-010](ADR-010-localized-error-messages.md)）
- 実行のあとで値の `repr` を求めると、利用者の `__repr__` が実行の記録器の上で動き、トレースの末尾にイベントが足される

## 決定

### 1. 公開する API

配布用の入口 `src/lib/py-interpreter.js`（薄い表の層）を作り、そこから export するものだけを約束する。エンジンの内部は直接は公開しない。画面は今までどおりエンジンを直接使う。

| export | 約束 |
|---|---|
| `run(source, { maxSteps, stdin, lang })` | **Python のエラーで投げない**。`{ status, source, trace, output, consoleLogs, error }` を返す。`status` は `'ok'`・`'syntax-error'`・`'runtime-error'`・`'step-limit'`・`'internal-error'`。エラーのときも途中までの `trace`・`output` を返す。`error` は `{ type, message, line, column }`（`type` は Python の例外の名前。上限・エンジンの誤りでは `null`） |
| `createDebugger(result)` | `run` の結果からステップ実行の道具を作る（エラーで止まったトレースでも）。`stepIn`・`stepOver`・`stepOut`・`stepBack`・`humanStep`・`humanStepBack`・`continue(breakpoints)`・`getCurrentEvent`・`getVariables`・`getCallStack`・`getConsoleOutput`・`isDone`、読むだけの `cursor`・`trace`。`humanStep` の止まる所は版で変わりうる |
| `toJSON(value)` | トレースの値を、JSON にできる決まった形にする（[library.md](../library.md) の「値の JSON の形」。`type` で種類を表し、2 か所から指す所・循環は `id` と `ref`）。利用者のコードを呼ばない |
| `repr(value)`・`typeName(value)` | Python の `repr()`・`type(x).__name__` と同じ文字列。`repr` は利用者の `__repr__` を使い捨ての記録器（10,000 ステップまで）の上で呼び、実行の記録を変えない。例外・終わらないときは既定の表示 |
| `traceToJSON(trace, { env })` | トレース全体を JSON にできる形にする（約束した欄だけ。`env: false` で変数を省く） |
| `VERSION`・`BUILD` | 版と、作ったときの共通コアのタグ・コミット、PyVisualizer のコミット |

約束しないもの：トレースの値の内部の表現、AST の中身、`_` で始まるもの、ノードの分類表。export の名前の一覧はテストで固定する（黙って変えない）。

### 2. トレースの形式の説明の範囲

[library.md](../library.md) に「0.x では変わりうる」と書いて説明する：イベントの欄 `phase`・`nodeType`・`loc`・`end`・`depth`・`callDepth`・`callStack`（`name`・`loc`・`args`・`callId`）・`env`・`value`・`matchIdx`・`flow`、`nodeType` の一覧と Python の構文との対応（ESTree の名前を流用したものと、Python に足した `LoopBinding`・`ExceptBinding`・`CaseTest`・`CaseBinding`・`WithBinding`）、小さな例（`x = 1 + 2 * 3` の 16 個のイベント）。画面の都合の `frameEnvs`・`globalBlockVars` は説明せず、`traceToJSON` も書かない。

### 3. 配布物の名前と置き場所

| もの | 名前 | 置き場所 |
|---|---|---|
| ライブラリ | `py-interpreter.js`（ES モジュール 1 つ。ブラウザでも Node でも動く。先頭に、中に含めたパッケージのライセンスの表示） | Pages の `lib/py-interpreter-X.Y.Z.js`（版で固定）と `lib/py-interpreter.js`（出した最新の版の写し）。Release の添付 |
| CLI | `py-interpreter-cli.mjs`（ライブラリを中に含めた 1 ファイル。元は `scripts/run.mjs`） | Release の添付 |
| 利用例 | `lib/example.html`（HTML 1 枚。実行してトレースを表にする） | Pages の `lib/example.html` |

**Pages の `lib/` には Release に出した版だけを置く**。公開のワークフローが、サイトのビルドが置いた今のソースの配布物を消し、Release の添付を取ってくる（`scripts/lib-releases.mjs`）。main の作りかけのエンジンは配らない。版を固定した URL は、次の版を出しても消えない。Release の配布物は手元で作る（`node scripts/build-lib.mjs --release` が、作業ツリーにコミットしていない変更がない・共通コアの作業ツリーが CI のタグと同じ・その版のタグがまだない・変更の記録にその版がある、を確かめる）。Release の作成は、毎回田中さんの確認を取る。

### 4. エラーメッセージの既定の言語

ライブラリの既定は **`'en'`**（CPython と同じ文面。ADR-010 で英語の文面は CPython と比べてある）。`lang: 'ja'` で初学者向けの日本語の説明になる。英語にするのは、投げるエラーの文面・`except` で捕まえた `str(e)`・最大ステップ数の文面のすべて。画面の既定は今までどおり。

### 5. 版の付け方

- `0.MINOR.PATCH`。エンジンの版で、画面の公開とは別に数える（`src/lib/version.js` の 1 か所）。タグは `py-interpreter-vX.Y.Z`
- **MINOR**：約束した API・トレースの欄・`toJSON` の形を、前と合わない形に変えたとき
- **PATCH**：形は同じで、同じプログラムのトレースの中身が変わるとき（止まる所・エラーの文面・新しく扱える構文・共通コアのタグの更新を含む）
- 版ごとに [library.md](../library.md) の「変更の記録」に書く。前の版との違いは `scripts/compare-lib-release.mjs` で出す（約束した形 `traceToJSON` で比べる）
- 古い版は直さない（新しい PATCH を出す）。前の Release の後に出していない変更があれば `npm run doctor` が知らせる

## 結果

- 研究者は `import { run } from 'https://tntetsu.github.io/PyVisualizer/lib/py-interpreter-0.1.0.js'` だけで使える。Node でも同じファイルを import でき、CLI はトレースを JSON で書ける
- 表の層を挟むので、エンジンの内部（値の表現など）は今までどおり直せる。共通コアの API の変更も表の層が吸収する
- 配布物は Release に出すまで利用者に届かない。そのため、画面とライブラリでエンジンが食い違う期間ができる（[library-plan.md](../library-plan.md) 7 節）
- テストは `tests/library.test.js`：配布物そのものを Node とブラウザ（Chromium）で import し、export の一覧・結果の形・ステップ実行・値の JSON の形・CLI・利用例・説明の Known Limitations の例が本当に扱えないことを確かめる
- 共通コアが学期後に npm に出たら、npm の配布を足せる。API と版の数え方はそのまま続ける
- 調べる中で見つけたエンジンの前からの抜け（`b"..."` の文面が英語にならない・`except*` の文面・`def f[T]` を黙って受け付ける・整数の `//`・`%` を 0 でしたときの英語の文面が CPython と違う）は、0.1.0 では [library.md](../library.md) の Known Limitations に書き、0.1.1 で直した（[ADR-010](ADR-010-localized-error-messages.md) の追記。2026-12-11、田中さん「4 つとも直して 0.1.1 にしてください」）
- `input()` で読んだ行は出力に入る（画面の入力欄と同じ。[ADR-007](ADR-007-import-math-and-input.md)）。CPython に標準入力をパイプで渡したときとは違うので、[library.md](../library.md) に書いた
