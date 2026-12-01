# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-01。台帳 XR-013 のこちらの側を直し、Cpp-HAR-028 を写した）

### 今の状態

- 台帳 XR-013（共有の作業ツリーでの `git add -A`）：`command-guard.py` に CppVisualizer の `bulk_stage_in_other_repo` を写した（[HAR-007](harness/HAR-007-shared-repo-add-all.md)）。このリポジトリの外での `git add -A`・`.`・ディレクトリ・`git commit -a` を止め、名指しの `git add` は通す。テスト（止める 10・通す 7。直す前に失敗を確認）、わざと壊す確認（mutation）に 1 通り、CLAUDE.md に 1 行
- Cpp-HAR-028 を写した（[HAR-008](harness/HAR-008-ci-runs-on-docs.md)。利用者の依頼）：`deploy.yml` の push に `paths-ignore`（`docs/**`・`*.md`）、`concurrency` をイベントの種類で分けた。CLAUDE.md に 1 行。文書だけの push で CI が走らないことは、次の文書だけの push で Actions の一覧を見て確かめる
- 確認：`npm test`・`coverage:check`・`mutation:check`（48 通りすべて）は通った。画面に出るものは変えていないので `test:dom` は流していない
- 台帳 XR-013 は Cpp・Java・Py の 3 つが済んだので「済み」にした（agentic-coding-notes `8c041e5`。**push していない**：手元の main に、別のセッションの未 push のコミット `fda9056`（GoVisualizer の地図）が先にあり、push するとそれも出るため。利用者の判断で、push は GoVisualizer のセッションに任せる）
- CppVisualizer の HAR は Cpp-HAR-030 まで読み、028〜030 を写した。030 は [HAR-009](harness/HAR-009-sibling-tests-skipped-in-mutation.md)（台帳 XR-014 のこちらの側）：わざと壊す確認（mutation）の一時的な作業ツリーから台帳と CppVisualizer が見えず、文書のテストが飛ばされていた。`tests/docs.test.js` が兄弟を git の本体の隣で探す。壊し方を 2 通り足し、直す前に見逃すことを確かめた
- 台帳 XR-014 の項目に「PyVisualizer の側は済み」を書き、agentic-coding-notes に名指しでコミットした（push は XR-013 と同じく GoVisualizer のセッションに任せる）
- PyVisualizer は `2a25b9a` まで push 済み（CI 46573454673 は成功）。この引継ぎの更新のコミットは文書だけなので push していない（HAR-008：次の作業のコミットと一緒に出す）

### 次のセッションの最初にやること

1. `git status -sb` と `git -C ../agentic-coding-notes status -sb` で、push していないものを確かめる
2. 決まった次の作業はない。利用者に聞く。候補：
   - agentic-coding-notes の `8c041e5`（XR-013 を済み）が GoVisualizer のセッションの push で出たかを確かめる（こちらからは push しない。利用者の判断）
   - 内包表記の `for x, *rest in …` が `@lezer/python` で読めない（HAR-003。使われてから決める）
   - 累乗の glibc との食い違いの残り（ADR-014。今は止める判断）
   - BhvVisualizer 連携（Phase 6）と作業ブランチの main へのマージ（台帳 XR-001）は学期後（2027 年 2 月以降）
3. 公開（`gh workflow run`）は、そのたびに利用者の確認を取ってから
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる
5. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写し 6 つを読み、印を上げる

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
