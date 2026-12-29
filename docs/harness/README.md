<!-- 反映済み: Cpp-HAR-044 -->
# ハーネス（エージェントが動く環境）の記録

PyVisualizer のハーネス（テスト・オラクル・hooks・権限・CI・スクリプト）と、その変更の記録。計画は [harness-plan.md](../harness-plan.md)。

**ハーネスの正は CppVisualizer**（[sources-of-truth.md](../sources-of-truth.md) の 1 節）。ここにあるものの多くはその写しで、JavaVisualizer で Java 用に直したものを写した（HAR-001）。写したファイルの中の `Cpp-HAR-NNN` は CppVisualizer の `docs/harness/` の記録を、`Java-HAR-NNN` は JavaVisualizer の `docs/harness/` の記録を指す。先頭の `<!-- 反映済み: Cpp-HAR-NNN -->` は、CppVisualizer のどの HAR まで読んで、こちらに要るかを決めたか（`tests/docs.test.js` が、CppVisualizer が手元にあるときに向こうの最新と比べる）。

## ルールと、それを強制している仕組み

CLAUDE.md のルールのうち、仕組みで強制しているもの。仕組みを足したら、ここと CLAUDE.md の該当の行を直す（CLAUDE.md の行は、仕組みを指す 1 行にする）。

| ルール | 仕組み | 確かめているテスト |
|---|---|---|
| JSInterpreter・JSVisualizer・BhvVisualizer（運用中）の main を書き換えない | PreToolUse の hook [`.claude/hooks/protect-production.py`](../../.claude/hooks/protect-production.py)：そのファイルの Edit・Write と、書き換えるコマンドを止める（Cpp-HAR-007）。タグの一覧・heredoc の中身は止めない（HAR-005） | `tests/harness.test.js` |
| push・タグの push・公開（ワークフローの手動の実行）につながる操作は、確認を取る | `.claude/settings.json` の `permissions.ask`（`git push`・`gh workflow run` など）と、hook [`.claude/hooks/command-guard.py`](../../.claude/hooks/command-guard.py)（`git -C x push` の形も拾う） | `tests/harness.test.js` |
| `pkill -f`・`killall` を使わない（自分のシェルに当たる） | hook `command-guard.py` が止める（Cpp-HAR-005）。`while`・`until` の条件の `pgrep -f` と、`pgrep -f` の結果をそのまま `kill` に渡す形も止める（HAR-013、Cpp-HAR-034。Monitor にも） | `tests/harness.test.js` |
| 共有の作業ツリー（agentic-coding-notes・作業ブランチの worktree）で、自分が変えたファイルだけをコミットする | hook `command-guard.py` が、このリポジトリの外での `git add -A`・`.`・ディレクトリ・`git commit -a` を止める（HAR-007、Cpp-HAR-029。台帳 XR-013） | `tests/harness.test.js` |
| 共有のリポジトリの push は、出ていくコミットが自分のものだけかを確かめてから | hook `command-guard.py` が、このリポジトリの外での `git push` をほかのコマンドとつなぐと止め、push だけなら出ていくコミットの一覧を見せて確かめる（HAR-011、Cpp-HAR-032）。ブランチの push は確かめたコミットを名指しした形 `push origin <コミット>:main` だけを通す（タグは通す。HAR-018、Cpp-HAR-040） | `tests/harness.test.js` |
| リポジトリと一時ディレクトリの外を `rm -r` で消さない | hook `command-guard.py` が人に確かめる | `tests/harness.test.js` |
| リポジトリの直下に、決まったもの以外を置かない | テスト（Cpp-HAR-006） | `tests/harness.test.js` |
| テストが通り、通っていない行に理由がある状態で main に入れる。公開は手動の実行だけ | CI（[`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml)。push・プルリクエストで `npm run coverage:check`、CPython との比較を含む。harness-plan.md 5 節の決定 1） | `tests/harness.test.js`（CI の参照するタグと CLAUDE.md の一致、公開のジョブが手動の実行だけ） |
| CI を無駄に走らせない。push の実行で公開の実行を取り消さない | `deploy.yml` の push の `paths-ignore`（`docs/**`・`*.md`。文書のテストはコミットの前に hook が流す）と、`concurrency` の `group` に `github.event_name`（HAR-008、Cpp-HAR-028） | `tests/harness.test.js` |
| `src/`・`tests/`・`samples/` を変えたら、コミットの前に `npm run coverage:check` を通す | `coverage:check` が通ると印（`.harness/coverage.json`、確かめたファイルの中身のハッシュ）を書き、hook [`.claude/hooks/commit-gate.py`](../../.claude/hooks/commit-gate.py) が `git commit` の前に照らし合わせる。「理由のない行」が一度でも出たら、流し直して通っても測り方のぶれで済ませず、その行に届くテストがあるかを確かめる（文章だけのルール。Cpp-HAR-044） | `tests/harness.test.js` |
| 画面に出るもの（エンジン・言語プロファイル・画面の入口・サンプル）を変えたら、コミットの前に `npm run test:dom` を流し、違いを読む | `test:dom` が全サンプルを比べ終わると印（`.harness/test-dom.json`、表示が変わったサンプルの数も）を書き、`commit-gate.py` が照らし合わせる。表示が変わったときは、コミットのメッセージに「test:dom」と意図した違いを書かないと通さない | `tests/harness.test.js` |
| テスト・hook・ソースを変えたら、わざと壊したコードをテストが見つけることを確かめる（テストを弱めない） | [`scripts/mutation-check.mjs`](../../scripts/mutation-check.mjs)（`npm run mutation:check`）が、表の壊し方（2026-12-11 時点で 96 通り）のうち、前に通ってから壊し方・壊すファイル・テストのファイルが変わった通りだけを流し、見つけた通りの鍵を印（`.harness/mutation.json`）に書く。`commit-gate.py` がコミットするファイルに関わる通りの印を照らし合わせる。全部の通り（`--all`）は高々 1 日 1 回、人の手で流し、1 日以上たったら SessionStart の hook が知らせる。テストはプロセスグループごと止め、前の回が残した作業ツリーは起動のときに片付ける（HAR-017）。壊す場所がソースにあるかは `npm test` が先に確かめる（HAR-010・HAR-015・HAR-017、Cpp-HAR-031・036・037） | `tests/harness.test.js` |
| 画面（JSVisualizer の作業ブランチ）にタグを付ける前に、6 つの言語（JS・Python・Java・C・C++・Go）の画面の違いが、認めた違いの一覧に載ったものだけであることを確かめる（Cpp-HAR-039、台帳 XR-038） | `commit-gate.py` が `../JSVisualizer-multilang` での `git tag` の前に、CppVisualizer の印（`../CppVisualizer/.harness/siblings.json`。CppVisualizer の `node scripts/check-siblings.mjs --all` が書く。対象に JS のエンジンと認めた違いの一覧も入る）を照らし合わせる | `tests/harness.test.js` |
| ほかのリポジトリのセッションと同時に道具を動かせる（ポートを決め打ちにしない） | 配信のサーバーは [`scripts/lib/serve-free.mjs`](../../scripts/lib/serve-free.mjs) で立て、ふさがっていたら次のポートを使う（Cpp-HAR-023。台帳 XR-010）。マニュアルの撮影は OS に空いているポートを選ばせる | `tests/harness.test.js`（`scripts/` が esbuild の `serve` を直接呼ばないことも） |
| 画面の取り込みは、表示が落ち着いてから・`?code=` のサンプルを読み終えてから行う | [`scripts/lib/dom-capture.mjs`](../../scripts/lib/dom-capture.mjs)（Cpp-HAR-013・015・025、Java-HAR-002）。`test:dom` と JS 版の比較（`scripts/capture-js-dom.mjs`。HAR-004・台帳 XR-004）が使う | `tests/harness.test.js` |
| 確認の途中でソースが変わったら、確かめたことにしない | `coverage:check`・`test:dom` は、始まりと終わりのハッシュが違えば印を書かない。`mutation:check` は、途中でファイルが変わった通りを印に書かない（Cpp-HAR-004） | — |
| 利用者に見える例のある ADR には、例のテストを付ける。済みの Phase には報告書。文書が指すファイルは実在する | テスト | [`tests/docs.test.js`](../../tests/docs.test.js) |
| エラーの日本語と英語（CPython の文面）を対にする | テスト（ADR-010） | `tests/messages-en.test.js` |
| 文書（CLAUDE.md・`docs/`・README・`manual/`）を変えたら、コミットの前に文書のテストを通す | `commit-gate.py` が、その場で `tests/docs.test.js`・`tests/manual.test.js`（数秒）を流し、失敗したら止める（印は使わない。Cpp-HAR-022） | `tests/harness.test.js` |
| 他のリポジトリに回した課題を、報告書に書くだけで終わらせない | 台帳 `../agentic-coding-notes/cross-repo/`（1 件 1 ファイル）。SessionStart の hook [`.claude/hooks/cross-repo-ledger.py`](../../.claude/hooks/cross-repo-ledger.py) が、関係する「まだ」の項目を見せる。報告書・ADR の「残ったこと」「影響」で他のリポジトリに触れる行は台帳の番号を書く（Cpp-HAR-016） | `tests/docs.test.js`・`tests/harness.test.js` |
| 利用者が「次のセッションで続きができるようにして」と言わずにセッションを終えても、次のセッションで続きができる | Stop の hook [`.claude/hooks/handoff-gate.py`](../../.claude/hooks/handoff-gate.py)：応答を終える所で、引継ぎ（`docs/handoff.md`）が最後の変更より古ければ、終わらせずに引継ぎを書かせる（Cpp-HAR-020） | `tests/harness.test.js` |
| 次のセッションが、頼まなくても引継ぎを読んで始める | SessionStart の hook [`.claude/hooks/handoff-show.py`](../../.claude/hooks/handoff-show.py)：セッションの始まりに引継ぎの「0. 最新」の節を表示する（Java-HAR-007。CppVisualizer も同じものを入れた。Cpp-HAR-027） | `tests/harness.test.js` |
| 同じことを書いた文書のうち、どれが正かを決め、写しを古くしない。引継ぎ・CLAUDE.md を、毎回読むべき今のことだけに保つ | [`docs/sources-of-truth.md`](../sources-of-truth.md)。ADR の写し（README・マニュアル・開発計画書・CLAUDE.md）に「反映済みの印」を書き、最新の ADR と違えば失敗する。引継ぎは「0.」の節 1 つ・80 行まで、CLAUDE.md のステータスは 600 字まで（Cpp-HAR-021） | `tests/docs.test.js` |
| マニュアルの画像・ページの中のリンクが切れていない。日本語版と英語版の節・画像・使える範囲の表のコードがそろっている。サンプルの数が合っている | テスト（Cpp-HAR-019） | [`tests/manual.test.js`](../../tests/manual.test.js) |
| CPython と同じに動く | テスト（`python3` と比べる。出力・例外・英語のメッセージ、変数の状態の変化、書式、演算子の優先順位。HAR-002） | `tests/oracle.test.js`・`tests/line-state.test.js`・`tests/format.test.js`・`tests/precedence.test.js` |

**わざと壊す確認（mutation）について**：ミューテーションテスト（mutation testing）の考え方で、テストされる側のコードをわざと壊し、テストが失敗する（誤りを見つける）ことを確かめる。一般のミューテーションテストの道具（Stryker・PIT など）は、決まった規則でコード全体から壊し方を機械的に大量に作るが、このリポジトリのものは、過去の不具合・ADR の決定・写した hook と文書の約束から、見張り続けたい誤りを人が 1 つずつ選んで表（`scripts/mutation-check.mjs` の `MUTATIONS`）に書き、壊し方ごとに見つけるはずのテストを決めておき、1 つでも見逃したら失敗にする。網羅的なものではない（2026-12-11 時点で 96 通り）。文書では「わざと壊す確認（mutation）」のように両方を書く。

**まだ文章だけのルール**：ドキュメントを日本語の平易な文で書く、ADR の例のテストは「直す前のコードで失敗することを確かめてから足す」、テストケースの 1 行に複数の文を書かない（変数の状態の比較が合わなくなる）、`docs/multilang-plan.md` を変えるときはほかの言語への影響を確かめる（機械で確かめにくいもの）。

**写していない CppVisualizer の HAR**（読んで、今は写さないと決めたもの）：

| Cpp の HAR | 内容 | 写さない理由 |
|---|---|---|
| Cpp-HAR-024 | `test:dom` の比べる相手の記録を、リポジトリの外（`~/.cache/`）にキャッシュする | Python の `test:dom` は約 3 分半（Cpp は約 8 分）で効き目が小さい（JavaVisualizer と同じ判断） |
| Cpp-HAR-025 の `page-ready.mjs` | `?code=` の読み込み待ちを部品にし、読めないときは 15 秒で止める | 待つこと自体は写した（`dom-capture.mjs`・`py-page.mjs`・`capture-spike.mjs`）。部品にはしていない |
| Cpp-HAR-042 | 兄弟のリポジトリの画面の比べ（`check-siblings.mjs`）が止められたときに残る一時的な作業ツリーを、起動のときに片付ける | PyVisualizer には兄弟の画面を比べる道具がない（2026-12-13 に読んだ） |
| Cpp-HAR-044 の題材とエンジンの直し | `thread`・`async` に関数へのポインタを渡すとエンジンの誤りで落ちる（どのテストも届かない行を、カバレッジがふだん「通っている」と数えていた） | C++ のエンジンの誤りで、Python にはない。読み方の決まりだけを上の表に写した（2026-12-30 に読んだ） |

## ハーネスの変更の記録（HAR）

失敗が起きたら、指示を足すだけで済ませず、ハーネス（テスト・スクリプト・hooks・CI）の側を直し、ここに記録する。形は ADR と同じ：起きた失敗、変えた仕組み、その仕組みが失敗を止めることの確かめ方。

| HAR | 失敗・きっかけ | 仕組み | 状態 |
|---|---|---|---|
| [001](HAR-001-copied-from-javavisualizer.md) | 07 章の点検で、C3・C4 を満たさず、H1〜H4 が部分的だった | JavaVisualizer で Java 用に直したハーネス（元は CppVisualizer）を写し、Python の構成に合わせた | 済み |
| [002](HAR-002-precedence-found-mismatches.md) | 演算子の優先順位の乱数比較を足すと、それまでのテストが見ていなかった CPython との食い違いが 4 種類見つかった（`not` の優先順位・小数の `//` と `%`・`-0.0`・小数の累乗） | `tests/precedence.test.js`、エンジンを直した（ADR-014） | 済み |
| [003](HAR-003-coverage-found-untested.md) | カバレッジの抜けを調べると、201 行がどのテストも通っておらず、その中に CPython と違う動き（`'%g'` の書式・`float('inf')`・`sum` の足し方など）があった | `npm run coverage:check`、`tests/cases/semantics_coverage.py`・`tests/value-model.test.js` | 済み |
| [004](HAR-004-js-dom-capture-wait.md) | JS 版の画面の比較（`capture-js-dom.mjs`）が、タブを切り替えて決まった時間だけ待って取り込み、あとから描かれる図で偽の違いを出しえた（台帳 XR-004） | 取り込みを `dom-capture.mjs`（表示が落ち着くまで待つ）に替えた | 済み |
| [005](HAR-005-protect-hook-false-positives.md) | 写した hook が、読むだけの操作（兄弟のタグの一覧）と、heredoc の中の文字列を、運用中のリポジトリの書き換えと読んで止めた | `protect-production.py` がタグの一覧を通し、heredoc の中身を調べない | 済み |
| [006](HAR-006-mutation-first-run.md) | わざと壊す確認の初回で、41 通りのうち 1 通りを見逃した（壊し方の誤り：外しても動きの変わらない守りを外していた） | 壊し方を替えた | 済み |
| [007](HAR-007-shared-repo-add-all.md) | CppVisualizer のセッションが共有の agentic-coding-notes で `git add -A` をし、別のセッションの未コミットの変更まで自分のコミットに入れた（台帳 XR-013） | `command-guard.py` が、このリポジトリの外での名指ししない `git add`・`git commit -a` を止める（Cpp-HAR-029 の写し） | 済み |
| [008](HAR-008-ci-runs-on-docs.md) | 文書だけの push のたびに CI が走り、公開の手動の実行の直後の push が公開の実行を取り消しうる（Cpp-HAR-028。利用者の依頼で写した） | `deploy.yml` の push に `paths-ignore`（`docs/**`・`*.md`）、`concurrency` をイベントの種類で分ける | 済み |
| [009](HAR-009-sibling-tests-skipped-in-mutation.md) | わざと壊す確認（mutation）の一時的な作業ツリーから台帳と CppVisualizer が見えず、それを使う文書のテストが毎回飛ばされていた（Cpp-HAR-030、台帳 XR-014） | `tests/docs.test.js` が兄弟を git の本体の作業ツリーの隣で探す。見張る壊し方を 2 通り足した | 済み |
| [010](HAR-010-stale-mutation-targets.md) | 評価器の書き換え（ADR-015）で、わざと壊す確認の壊す場所の文字列が古くなったのが、全体を流すまで分からなかった（Cpp-HAR-031） | `mutation-check.mjs` が表を export し、`tests/harness.test.js` が壊す場所がちょうど 1 か所あるかを確かめる | 済み |
| [011](HAR-011-shared-repo-push-others-commits.md) | agentic-coding-notes の push で、ほかのセッションのまだ push していないコミットも出した（Cpp-HAR-032） | hook `command-guard.py` が、共有のリポジトリの push をほかのコマンドとつなぐと止め、push だけなら出ていくコミットを見せる | 済み |
| [012](HAR-012-ui-deep-recursion.md) | 呼び出しの深さの上限で画面が動くかを確かめるテストがなかった（Cpp-HAR-033。CppVisualizer で上限を 3,000 段にして画面が止まった。台帳 XR-021） | `tests/ui-deep-recursion.test.js`（上限の深さの止まらない再帰をブラウザで最後まで進め、全タブを開く）。わざと壊す確認に 1 通り | 済み |
| [013](HAR-013-pgrep-wait-and-parallel-mutation.md) | 確認の終わりを `while pgrep -f …` で待つと自分に当たって抜けない。わざと壊す確認が順に流れて長い（Cpp-HAR-034。台帳 XR-022） | hook `command-guard.py` が待ちの `pgrep -f`・kill に渡す形を止める（Monitor にも）。`mutation-check.mjs` を作業ツリー 4 つで並べる。わざと壊す確認に 3 通り | 済み |
| [014](HAR-014-quoted-redirect-misread.md) | 運用中のリポジトリを守る hook が、引用符の中の `>`・`;`・`|` をリダイレクト・区切りと読む（Cpp-HAR-035。台帳 XR-023） | `protect-production.py` が引用符の中を伏せてから区切りとリダイレクトを探す。わざと壊す確認に 2 通り | 済み |
| [015](HAR-015-mutation-changed-only.md) | わざと壊す確認（mutation）を、テスト・hook を変えるたびに全部の通り流していたが、テストの穴はほぼすべて壊し方を足したときに見つかっていた（Cpp-HAR-036。台帳 XR-034） | `mutation-check.mjs`（通りごとの印・変わった通りだけ・`--all`・`--status`）・`commit-gate.py`（関わる通りの印だけ）・`handoff-show.py`（全部を流してから 1 日たったら知らせる）。わざと壊す確認に 6 通り | 済み |
| [016](HAR-016-sibling-change-breaks-base-build.md) | 画面の作業ブランチ（JSVisualizer の `a88ca48`）で JS の言語プロファイルが `describeValue`・`flowOf` も読むようになり、JS のエンジンの代わり（stub）に名前が足りず、手元のビルドと `test:dom` の比べる相手のビルドが落ちた（Cpp-HAR-038 とその追記。台帳 XR-036） | `build.mjs` の `engineStub` が、画面が読み込む名前を集めて出す。`capture-dom.mjs` は比べる相手をその `build.mjs` でビルドできないときだけ今の `build.mjs` でビルドする。わざと壊す確認に 2 通り | 済み |
| [017](HAR-017-mutation-leftover-dirs.md) | わざと壊す確認（mutation）を止めると、`node --test` の子のプロセスが動き続け、一時的な作業ツリーが `/tmp` に残る（Cpp-HAR-037。台帳 XR-035） | `mutation-check.mjs` がテストをプロセスグループごと止め（`spawnGroup`・`killGroup`）、作業ツリーの名前に番号を入れて前の回の残りを起動のときに片付ける（`staleMutationDirs`）。わざと壊す確認に 2 通り | 済み |
| [018](HAR-018-pinned-push.md) | CppVisualizer で、agentic-coding-notes の push の許可を取ったあと、push までの間に別のセッションが足したコミット（`37c160b`）も出ていった（Cpp-HAR-040） | hook `command-guard.py` が、共有のリポジトリのブランチの push を、確かめたコミットを名指しした形 `push origin <コミット>:main` だけ通す（タグは通す）。わざと壊す確認に 2 通り | 済み |
| [019](HAR-019-tag-listing-misjudged.md) | GoVisualizer で、画面の作業ブランチのタグの一覧を見るだけのコマンド（`tag --sort=-creatordate`）を、タグを作る形と取り違えて止めた（Cpp-HAR-041、台帳 XR-042。止めすぎ） | hook `commit-gate.py` の `tag_creates`：タグの名前があり、一覧の形の選択肢（`--sort`・`--contains`・`--points-at`・`-n5` など）がないときだけタグを作る形とみなす。選択肢の値（`-m` のメッセージなど）は名前とみなさない。わざと壊す確認に 2 通り | 済み |
| [020](HAR-020-deep-recursion-alone.md) | CppVisualizer で、3 つの確認を同時に流すと、深い再帰の画面のテストがメモリ不足で時間切れになった（3 回のうち 2 回。単独では通る。Cpp-HAR-043、台帳 XR-066） | `scripts/lib/alone-tests.mjs`（単独で流すテストの一覧）・`scripts/test.mjs`・`--defer-alone`（後回し。`npm run test:alone` を流すまでコミットの印が付かない）。わざと壊す確認に 3 通り | 済み |

## エージェントが使う道具

| 道具 | 使い方 |
|---|---|
| 全テスト | `npm test`（CPython との比較を含む。約 10 秒） |
| カバレッジの抜け | `npm run coverage:check`（通ると印を書く） |
| 単独で流すテスト（深い再帰の画面） | `npm run test:alone`（`coverage:check`・`mutation:check` を `-- --defer-alone` で流したあとに。HAR-020） |
| 画面の回帰 | `npm run test:dom`（HEAD と作業中のソース。全サンプルを比べると印を書く）、`--base-visualizer <画面のタグ>`（比べる相手だけ古い画面で。画面のタグを上げるとき）。比べる相手をその `build.mjs` でビルドできないときは、今の `build.mjs` でビルドし直す（HAR-016） |
| JS 版の画面の比較 | `node scripts/capture-js-dom.mjs <JSVisualizer> <出力.json>` を 2 つのビルドで流し、`--compare A.json B.json` |
| わざと壊す確認（mutation） | `npm run mutation:check`（前に通ってから変わった通りだけ）・`-- --all`（全部。約 3 分。高々 1 日 1 回、人の手で）・`-- 名前の一部`（見つけた通りを印に足す） |
| 印の確認 | `node scripts/harness-stamp.mjs check coverage｜test-dom`・`node scripts/mutation-check.mjs --status [ファイル…]`（わざと壊す確認は通りごと） |
| 環境の点検 | `npm run doctor`（python3・兄弟の worktree のタグ・CI と同じ作ったファイル・Chromium・hooks） |
| 全サンプル × 全タブの撮影 | `node scripts/capture-spike.mjs <出力先>` |
| 1 つの場面の撮影 | `node scripts/shot.mjs <サンプル｜ファイル.py> --human 6 --tab memory -o 出力.png`（同じ名前の `.stdin` を入力欄に入れる） |
| エンジンだけで実行 | `node scripts/run.mjs program.py [--en]` |
