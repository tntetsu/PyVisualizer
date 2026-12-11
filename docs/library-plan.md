# インタープリター単体の配布の計画（案）

- 状態：**採用**（2026-12-11、田中さん「6 項目とも案のとおりで進めてください」。6 節の 6 項目はすべて案のとおり）。決定は [ADR-019](adr/ADR-019-interpreter-library.md)、使い方は [library.md](library.md)、言語に依存しない手順は [multilang-plan.md](multilang-plan.md) の 8 節（5 節の中身を移した）

## 1. ねらいと前提

PyVisualizer のエンジン（`src/engine/`）を、画面とは別に「Python のインタープリター単体」として配る。プログラミング教育の研究者や教材の作り手が、実行の過程（トレース）を、**ブラウザだけで、式の評価の単位で**受け取り、自分の可視化・自動採点・学習ログの分析に使えるようにする。JSInterpreter が JSVisualizer の部品であり、単体のライブラリでもあるのと同じ位置づけ。

ほかとの違い：Pyodide・Skulpt はブラウザで Python を動かすが、実行の過程を出さない。Python Tutor はサーバーの CPython が要り、記録は行ごとで、ライブラリとして組み込めない。

相談して決めたこと：

- 置き場所は PyVisualizer のリポジトリの中。配布物を 1 つ足す
- npm には出さない（共通コア `js-interpreter/core` が JSInterpreter の作業ブランチにあり、main へのマージは学期後）。esbuild で、共通コアと `@lezer/python` を中に含めた 1 つの ES モジュールを作り、GitHub Pages に置いて URL から import できるようにする。版のついたものは GitHub Release にも付ける
- JSInterpreter・JSVisualizer の main と作業ブランチには触らない
- Node の CLI は `scripts/run.mjs` を土台にする
- 最初の版は 0.x。トレースの形式は変わりうると明記する

## 2. 調べて分かったこと（案の根拠）

| 事柄 | 今の状態 | 配布で困ること |
|---|---|---|
| 入口 | `runPython(source, {maxSteps, stdin, lang})` が `{ast, trace, consoleLogs}` を返す。構文エラーは `PySyntaxError`、実行時のエラーは共通コアの `ExecutionError`（途中までのトレースを `partialTrace` に持つ）を投げる | 投げる形だと、自動採点で「途中までのトレース」を取り落としやすい |
| ステップ操作 | `PyDebugger`（共通コアの `TraceDebugger` の派生）。コンストラクターの中で実行するので、エラーのプログラムでは作れない（画面は `partialTrace` を使って別に作っている） | エラーで終わるプログラムでもステップ実行したい |
| トレースの値 | 内部の表現のまま（float は `PyFloat`、dict は `{__type__:'PyDict', keys, values}`、関数はクロージャーのスコープまで含む。ADR-002） | そのままでは JSON にできず、表現を約束すると中を直せなくなる |
| トレースの欄 | `phase・nodeType・loc・end・depth・callDepth・callStack・env・value・matchIdx`、ジェネレーターでは `flow`。ほかに画面の都合の `frameEnvs`・`globalBlockVars` | どこまでを約束するかを決める |
| エラーの言語 | `lang` は `except` で捕まえた `str(e)` だけを変える。投げるエラーの文面は日本語で作り、画面が `messageToEnglish` で英語にしている。共通コアの「最大ステップ数を超えた」は JSVisualizer の英語化に任せている | ライブラリでは、投げる文面まで指定の言語にする必要がある |
| 決まらない値 | 種のない `random`、`datetime.now()`・`time.time()` は実行ごとに変わる | 研究で同じ結果を出したいとき |
| 大きさ | 試しに esbuild でまとめると 267 KB（gzip 91 KB）。DOM は使わない | 問題なし |
| 状態 | エンジンは実行のはじめにモジュールの変数（表示の言語・オブジェクトの番号）を設定する。実行は同期的に終わる | 同じページで続けて何度実行してもよいが、並行には呼べない（同期なので実際には起きない）ことを書く |

## 3. ADR

[ADR-019](adr/ADR-019-interpreter-library.md) に移した（ここにあった案から変えたこと：`traceToJSON` の選択肢は `env: false`（変数を省く）だけにした。変化した変数だけにする選択肢は、使う人の声を聞いてから。`status` に `internal-error` を足した。`repr` は利用者の `__repr__` を使い捨ての記録器の上で呼ぶことにした（実行のあとで呼ぶとトレースにイベントが足されるのを見つけたため））。

## 4. 作るもの（決まったあと）

| # | もの | 中身 |
|---|---|---|
| 1 | `src/lib/py-interpreter.js`・`src/lib/to-json.js`・`src/lib/version.js` | 表の層（決定 1）。エラーの英語化を通す |
| 2 | `scripts/build-lib.mjs` | 配布物（ライブラリ・CLI）を `web/lib/` に作る。`BUILD` に共通コアのタグとコミットを埋める。ライセンスの表示を先頭に付ける。`build.mjs` からも呼ぶ |
| 3 | `scripts/run.mjs` | 表の層の上に書き直す（`--trace`・`--lang`・`--max-steps` を足す）。CLI の配布物の元 |
| 4 | `tests/library.test.js` | **配布物そのもの**を import して動かす。Node：題材と `tests/cases/` を配布物とソースの両方で実行し、出力・トレースの長さ・エラーが同じこと。export の名前の一覧が約束どおりなこと（約束を黙って変えない）。`toJSON` の形・循環。`lang` の既定が英語なこと。ブラウザ（Playwright）：配布物を配信して import し、Node と同じ結果になること。利用例の HTML が表を出すこと |
| 5 | `lib/example.html` | 最小の利用例 |
| 6 | `docs/library.md`（日本語）・`docs/library.en.md`（英語） | 使い方・API・トレースの形式・Known Limitations・変更の記録 |
| 7 | README（日英）の 1 節 | 「ライブラリとして使う」：import の 1 行と短い例、`docs/library.md` へのリンク |
| 8 | `.github/workflows/deploy.yml` | 公開のとき、Release の添付を `web/lib/` に取ってくる。push のときの CI は `tests/library.test.js` も流れる（`npm test` に入る） |
| 9 | ハーネス | わざと壊す確認（mutation）の表に表の層の壊し方を足す。`coverage:check` の対象に `src/lib/` を入れる。写しの印を上げる |
| 10 | 言語に依存しない手順 | `docs/multilang-plan.md` に「インタープリター単体の配布」の節を足す（下の 5 節の中身）。Java・C/C++・Go のリポジトリはここを出発点に写す |

Known Limitations の一覧は、README の「使える Python の範囲」と、エンジンが出す「まだ対応していません」の一覧（`messages-en.js` の `UNSUPPORTED`）から作り、テストで両者の食い違いを見つける（日英の表のコードの並びも `tests/manual.test.js` と同じ形で比べる）。

確認：`npm test`・`coverage:check`・`mutation:check`（表の層とテストを足すので）。画面は変えないので `test:dom` の違いは 0 件のはず（ビルドの入口が変わるので流す）。重い確認は流す前に声をかける。

## 5. 言語に依存しない手順

[multilang-plan.md](multilang-plan.md) の 8 節に移した（7.5 の 9 も含む）。

## 6. 確かめたこと（2026-12-11、すべて案のとおり）

1. **API の形**：今の `runPython`（エラーを投げる）をそのまま約束するのでなく、投げない `run` と `createDebugger` の表の層を新しく作る案でよいか
2. **`toJSON`・`traceToJSON` を 0.1 に入れるか**（入れない場合、利用者は `repr` の文字列だけで値を読むことになる）
3. **既定の言語を `'en'`** にしてよいか
4. **Pages の `lib/` には Release に出した版だけを置く**案でよいか（main の今のエンジンを `lib/py-interpreter.js` として毎回出す案もあるが、研究で使う人には版の固定を勧めたい）
5. **Release の添付をどこで作るか**：手元で作る案（`npm run doctor` で兄弟の作業ツリーが CI のタグと同じことを確かめてから作り、`BUILD` にタグを埋める）を勧める。CI で作る案は、ワークフローを 1 つ足すことになる
6. **言語に依存しない手順の置き場所**：`docs/multilang-plan.md` に節を足す案でよいか

## 7. エンジン・共通コアが変わったとき

配布物は、作ったときの共通コアと `@lezer/python` を中に含めて固まる。そのため、エンジンや共通コアを変えても、**ライブラリの利用者には、新しい版を Release に出すまで届かない**。

| 変えたもの | 画面（PyVisualizer） | ライブラリ（版を固定した URL） | ライブラリ（`lib/py-interpreter.js`） |
|---|---|---|---|
| エンジン（`src/engine/`） | 次の公開で変わる | 変わらない | 次の Release で変わる |
| 共通コアのタグを上げる | 次の公開で変わる | 変わらない | 次の Release で変わる |
| 表の層（`src/lib/`） | 関係ない | 変わらない | 次の Release で変わる |

- よい点：研究で版を固定した人の結果は、こちらが何を直しても変わらない（2026-12-08 に共通コアを上げて「ラムダの中の呼び出しに止まる」ようになった変更も、固定した版のトレースには入らない）
- 欠点：画面とライブラリで、エンジンの中身が食い違う期間ができる（画面で直したバグが、ライブラリではまだ直っていない）

### 7.1 変えたときの手順

1. **Release が要るかを決める**：決定 5 に当てはめる。API・トレースの形を変えたら MINOR、同じプログラムのトレースの中身（止まる所・エラーの文面・扱える構文）が変わったら PATCH。共通コアのタグの上げは、たいてい PATCH
2. **何が変わったかを機械で出す**：`scripts/compare-traces.mjs` を、前に出した版の配布物（Release から取ってくる）と比べられるように広げる。全部の題材とテストのプログラムで、止まり方・出力・エラーを比べ、違いを `docs/library.md` の「変更の記録」に書く。共通コアのタグを上げる依頼（CLAUDE.md）では、古いタグと新しいタグの比べに加えて、前の Release とも比べ、依頼元への返事に「ライブラリ：PATCH の候補」かどうかを書く
3. **出していない変更を見えるようにする**：前の Release のタグ（`py-interpreter-v*`）の後で、`src/engine/`・`src/lib/`・共通コアのタグ（`deploy.yml` の `INTERP_CORE_REF`）が変わっていれば、`npm run doctor` が「Release に出していない変更がある」と知らせる。出し忘れて、画面とライブラリが黙って食い違い続けるのを防ぐ
4. **Release を作る**：毎回、田中さんの確認を取る。手元で作るときは、兄弟の作業ツリーが CI のタグと同じこと（`npm run doctor`）と、作業ツリーにコミットしていない変更がないことを確かめてから作る（`scripts/build-lib.mjs --release` が確かめ、そろっていなければ止まる）。`BUILD` に共通コアのタグと PyVisualizer のコミットを埋める

### 7.2 壊れ方への備え

- **共通コアの API が変わったとき**（`TraceDebugger` の名前など）：表の層が吸収するので、ライブラリの API は変わらない。吸収できないときは、`tests/library.test.js` がソースの段階（push の CI）で落ちる
- **約束した欄（`loc`・`callStack` など）が共通コアの変更で消えた・形が変わったとき**：欄の形を確かめるテスト（`tests/library.test.js`）が見つける
- **古い版にバグが見つかったとき**：古い版は直さず、新しい PATCH を出す。固定した URL の利用者は、自分で版を上げる（変更の記録にバグと直した版を書く）

### 7.3 学期後

共通コアが main にマージされて npm に出たら、配布物の作り方を npm の依存に替えられる。API と版の数え方はそのまま続ける。

### 7.4 別の案（6 節の 4）

公開のたびに、main の今のエンジンを `lib/py-interpreter.js` として出す案もある。画面とライブラリは常に同じになり、出し忘れも起きない。代わりに、利用者が気づかないうちにトレースが変わる。その場合も、版を固定した URL は Release の版だけに残す、という組み合わせにできる。

### 7.5 言語に依存しない手順（5 節に足す）

9. **変わったとき**：前の Release の配布物とトレースを比べる道具・Release に出していない変更を知らせる点検（doctor）・古い版は直さず PATCH を出す、の 3 つを各言語でもそろえる
