# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-05。台帳 XR-030：駆動役・書き込みの追跡を共通コアのものにした。HAR-013・014 を写した）

### 今の状態

- **台帳 XR-030（利用者「XR030を進めてください」）**：`src/engine/` の `trampoline.js`・`write-tracking.js` を消し、`drive`・`TrackingRecorder`・`TrackedMap`・`noteHeapWrite` を共通コア（`multilang-core-2026.12.04`、JSInterpreter の ADR-019）から取る。Python の足し分はない
  - 移す前と後で 75 本 × 日英の 150 件のトレース（同一性の形まで）・出力・エラーが同じ（新しい `scripts/compare-traces.mjs`。CppVisualizer の写し）。`compare-tracking` も 75 本同じ
  - 駆動役そのもののテスト 3 つと、わざと壊す確認（mutation）の 3 通り（駆動役 2・`TrackedMap` 1）は共通コアのテストへ移ったので外した。画面が直った（XR-021）ので「上限を 3,000 段にする」の壊し方も外した（もう壊れない。Java と同じ）
  - **深さの上限は 1,000 段のまま**（利用者の判断 2026-12-05）：CPython と同じ（ADR-015 例 1）。画面の最大ステップ数 50,000 のため、止まらない再帰のよくある 8 つの形のうち `RecursionError` で止まるのは 1,000 段で 7 つ・2,000 段で 6 つ・3,000 段で 1 つ。ADR-015・016 に追記
  - CI の参照を `multilang-core-2026.12.04`・`multilang-2026.12.05` に上げた（CLAUDE.md も）。`capture-dom --base-visualizer multilang-2026.11.30.2 --base-core multilang-core-2026.12.01` で 27 本・1,917 件の表示が同じ
- **HAR-013（Cpp-HAR-034、台帳 XR-022）・HAR-014（Cpp-HAR-035、台帳 XR-023）を写した**（文書のテストが止めた）：`command-guard.py` が `while`・`until` の条件の `pgrep -f` と kill に渡す形を止める（Monitor にも）、`mutation-check.mjs` を作業ツリー 4 つで並べる（`PYV_MUTATION_JOBS`）、`protect-production.py` が引用符の中を伏せて区切る。テストに Cpp と同じ例、わざと壊す確認に 5 通り。印を Cpp-HAR-035 に。CLAUDE.md に「3 つの確認を同時に」を 1 行
- 確認：`npm test`（491 件）・`coverage:check`・`test:dom`（変わらない）・わざと壊す確認（mutation、64 通りすべて。4 つ並べた）は通った。3 つ同時で約 5 分
- **push 済み**：`fb04ab8`（`a8bb4fd` の XR-030・HAR-013・014 と引継ぎのコミット）まで。CI 47491406827 は新しいタグで成功。**公開はしていない**（画面の表示は変わらないので急がない。するときは利用者の確認を取る）。この引継ぎの更新（文書だけ）は push していない（HAR-008）
- **台帳**：XR-030・XR-022・XR-023 を済みにした（agentic-coding-notes `4deb88e`。push 済み）

### 次のセッションの最初にやること

1. `git status -sb` と `git -C ../agentic-coding-notes status -sb` で、push していないものを確かめる（上の「コミット」「台帳」）
2. 決まった次の作業はない。利用者に聞く。候補：台帳 XR-028（Python のジェネレーター。GoVisualizer の ADR-008 の流れとして）、内包表記の `for x, *rest in …`（HAR-003）、累乗の glibc との食い違いの残り（ADR-014。止める判断）。Phase 6 とマージ（XR-001）は学期後
3. 公開（`gh workflow run`）は、そのたびに利用者の確認を取ってから。ADR-017 まで公開済み
4. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる
5. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写し 6 つを読み、印を上げる

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
