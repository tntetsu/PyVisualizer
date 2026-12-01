# 引継ぎの履歴

[handoff.md](handoff.md) の古い「0. 最新」を、新しいものから順に置く（今の状態は handoff.md だけを見る）。

## 2026-12-01（台帳 XR-013 のこちらの側を直し、Cpp-HAR-028 を写した）

#### 今の状態

- 台帳 XR-013（共有の作業ツリーでの `git add -A`）：`command-guard.py` に CppVisualizer の `bulk_stage_in_other_repo` を写した（[HAR-007](harness/HAR-007-shared-repo-add-all.md)）。このリポジトリの外での `git add -A`・`.`・ディレクトリ・`git commit -a` を止め、名指しの `git add` は通す。テスト（止める 10・通す 7。直す前に失敗を確認）、わざと壊す確認（mutation）に 1 通り、CLAUDE.md に 1 行
- Cpp-HAR-028 を写した（[HAR-008](harness/HAR-008-ci-runs-on-docs.md)。利用者の依頼）：`deploy.yml` の push に `paths-ignore`（`docs/**`・`*.md`）、`concurrency` をイベントの種類で分けた。CLAUDE.md に 1 行。文書だけの push（`82fa285`）で CI が走らないことを、Actions の一覧で確かめた
- 確認：`npm test`・`coverage:check`・`mutation:check`（48 通りすべて）は通った。画面に出るものは変えていないので `test:dom` は流していない
- 台帳 XR-013 は Cpp・Java・Py の 3 つが済んだので「済み」にした（agentic-coding-notes `8c041e5`。GoVisualizer のセッションの push で出た）
- CppVisualizer の HAR は Cpp-HAR-030 まで読み、028〜030 を写した。030 は [HAR-009](harness/HAR-009-sibling-tests-skipped-in-mutation.md)（台帳 XR-014 のこちらの側）：わざと壊す確認（mutation）の一時的な作業ツリーから台帳と CppVisualizer が見えず、文書のテストが飛ばされていた。`tests/docs.test.js` が兄弟を git の本体の隣で探す。壊し方を 2 通り足し、直す前に見逃すことを確かめた
- 台帳 XR-014 の項目に「PyVisualizer の側は済み」を書き、agentic-coding-notes に名指しでコミットした（`bc6a3af`。別のプロジェクトのセッションの push で出た）。Cpp・Java・Go の側も済んだので、XR-014 を「済み」にした（agentic-coding-notes `220d362`。push 済み）
- PyVisualizer は `82fa285` まで push 済み（最後の CI は 46575290408 で成功）。この引継ぎの更新のコミットは文書だけなので push していない（HAR-008：次の作業のコミットと一緒に出す）

#### 次のセッションの最初にやること

1. `git status -sb` と `git -C ../agentic-coding-notes status -sb` で、push していないものを確かめる
2. 決まった次の作業はない。利用者に聞く。候補：
   - 内包表記の `for x, *rest in …` が `@lezer/python` で読めない（HAR-003。使われてから決める）
   - 累乗の glibc との食い違いの残り（ADR-014。今は止める判断）
   - BhvVisualizer 連携（Phase 6）と作業ブランチの main へのマージ（台帳 XR-001）は学期後（2027 年 2 月以降）
3. 公開（`gh workflow run`）は、そのたびに利用者の確認を取ってから
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる
5. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写し 6 つを読み、印を上げる

## 2026-12-01（ハーネスの計画は済み。すべてコミット・push・公開した）

#### 今の状態

- [harness-plan.md](harness-plan.md) は**済み**（段階 0〜D、3.5・3.6 節。結果は 6 節、記録は [harness/README.md](harness/README.md) の HAR-001〜006）。07 章の要件（C2〜C4・H1〜H4）をすべて満たす
- push していないもの・コミットしていないものはない（最後は `3ea7cc8`。CI は通った）。公開も済み（run 46541992975。公開したサイトで 01・15・27 のサンプルを最後まで実行し、ブラウザのエラー 0 件）
- 印（`.harness/`）は手元にだけある。`src/`・`tests/`・`samples/`・hooks などを変えたら、コミットの前に hook が `coverage:check`・`test:dom`・`mutation:check` を求める（どれも最後に流したときは通った：行 99.7%・27 本 1917 件が同じ・43 通りすべて）
- エンジンの直し（[ADR-014](adr/ADR-014-float-arithmetic-and-not-precedence.md)）：`not` の優先順位、小数の `//`・`%`・`-0.0`・累乗、`'%g'`、`float('inf')`、`sum`・`fsum`、`delattr`、ドット付きのクラスのパターン。公開済み
- 画面のタグは `multilang-2026.11.30.2`（CI と CLAUDE.md）
- CppVisualizer の HAR は Cpp-HAR-027 まで読んだ（026・027 はこちらにすでにあるものを向こうが入れたもの）
- agentic-coding-notes：07 章 2.3 節（`c848130`）、台帳 XR-004・XR-010 を済み、XR-012 を追加（`b5ff85d`）。どれも push 済み

#### 次のセッションの最初にやること

1. `git status -sb` で、push していないものを確かめる
2. 決まった次の作業はない。利用者に聞く。候補：
   - 台帳 XR-012 の残り（JavaVisualizer の hook の誤り）は **JavaVisualizer のセッションで**直す（ここからは直さない）
   - 内包表記の `for x, *rest in …` が `@lezer/python` で読めない（HAR-003。使われてから決める）
   - 累乗の glibc との食い違いの残り（ADR-014 の結果。0 にするには glibc の実装を写すしかない。今は止める判断）
   - BhvVisualizer 連携（Phase 6）と多言語化の作業ブランチの main へのマージ（台帳 XR-001）は学期後（2027 年 2 月以降）
3. 公開（`gh workflow run`）は、そのたびに利用者の確認を取ってから
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる（`tests/docs.test.js` が知らせ、文書を変えるコミットも hook が止める）
5. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写し 6 つを読み、印を上げる

#### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）

（2026-12-01 に引継ぎの文書を作った。それより前の経緯は、報告書・開発計画書の 3 節の表・コミットの履歴を見る）
