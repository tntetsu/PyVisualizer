# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-01。ハーネス・コンテキストの層を JavaVisualizer から写し、コミット・push した）

### 今の状態

- [harness-plan.md](harness-plan.md) の段階 0〜D と 3.5・3.6 節を行った。結果は計画書の 6 節、記録は [harness/README.md](harness/README.md)（HAR-001〜006）
- 利用者の確認を取ってコミット・push した（2026-12-01、`e6cc6bb`）。CI は通った（run 46541579662。公開のジョブは手動の実行でないので飛ばされた）。**公開（手動の実行）はまだ**
- 写したテストが、CPython との食い違い 9 種類を見つけ、エンジンを直した（[ADR-014](adr/ADR-014-float-arithmetic-and-not-precedence.md)・HAR-002・003）。サンプルの表示は変わっていない（`test:dom` で 27 本・1917 件が同じ）
- 画面のタグを `multilang-2026.11.30.2` に上げた（CI と CLAUDE.md。Python の表示が変わらないことを確かめた）
- agentic-coding-notes の台帳：XR-004・XR-010 を済みに、XR-012（JavaVisualizer・CppVisualizer の hook の誤り）を足した。**向こうのコミットはまだ**（利用者の確認待ち）

### 次のセッションの最初にやること

1. `git status -sb` で、push していないものを確かめる
2. `git -C ../agentic-coding-notes status --short` の台帳の変更を、利用者の確認を取ってコミットする
3. 公開（`gh workflow run`）は、利用者の確認を取ってから
4. agentic-coding-notes の 07 章 2 節の表に、PyVisualizer の再点検（計画書 6.3 節）を書く（利用者の確認を取ってから）
5. CppVisualizer に HAR が増えたら、読んで要るものを写し、[harness/README.md](harness/README.md) の印を上げる（`tests/docs.test.js` が知らせる）
6. ADR を足したら、[sources-of-truth.md](sources-of-truth.md) の 2 節の写しを読み、印を上げる

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
