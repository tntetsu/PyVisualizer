# HAR-001: ハーネスを JavaVisualizer（元は CppVisualizer）から写した

- 日付: 2026-12-01
- 状態: 済み

## きっかけ

agentic-coding-notes の 07 章の要件で点検すると、PyVisualizer は C3（引継ぎ）・C4（正の文書）を満たさず、C2・H1〜H4 が部分的だった（[harness-plan.md](../harness-plan.md) 1 節）。CppVisualizer は同じ要件を 25 件の失敗（Cpp-HAR-001〜025）を経て仕組みにし、JavaVisualizer がそれを Java 用に直して写していた（Java-HAR-001〜007）。

## 変えた仕組み

JavaVisualizer のハーネスを写し、Python の構成に合わせて直した（計画書 2 節の方針により、作り直さない）。

- 段階 0（H2 の道具）：`coverage:check`（`scripts/coverage-check.mjs`・`tests/coverage-allowlist.json`）、`test:dom`（`scripts/capture-dom.mjs`・`scripts/lib/`）、演算子の優先順位の乱数比較（`tests/precedence.test.js`）、`scripts/run.mjs`
- hooks（`.claude/hooks/`）：`protect-production.py`・`command-guard.py`・`cross-repo-ledger.py`（`REPO = "PyVisualizer"`）・`handoff-gate.py`・`handoff-show.py`・`commit-gate.py`
- 権限（`.claude/settings.json`）：`git push`・`gh workflow run` などを人に確かめる。台帳 `../agentic-coding-notes/cross-repo` に書ける
- 印（`scripts/harness-stamp.mjs`）、わざと壊す確認（`scripts/mutation-check.mjs`）、文書のテスト（`tests/docs.test.js`・`tests/manual.test.js`）、`scripts/doctor.mjs`・`scripts/shot.mjs`
- 引継ぎ（`docs/handoff.md`）・正の文書（`docs/sources-of-truth.md`）・写しの反映済みの印（ADR-014）
- CI：push・PR ではテストだけ、公開は手動の実行だけ（計画書 5 節の決定 1）。`coverage:check` と Chromium、ubuntu-24.04、画面のタグを `multilang-2026.11.30.2` に

写したファイルの中の HAR の番号は、CppVisualizer のものを `Cpp-HAR-NNN`、JavaVisualizer のものを `Java-HAR-NNN` と書く。

## Python の構成に合わせて直したこと

- `doctor.mjs` は `java`・JDI の代わりに `python3` 3.12（比較の正解。`sum()` の足し方などが版で変わるので CI とそろえる）
- 本物の結果のキャッシュ（Java-HAR-004）は写さない。CPython は速く、全テストが約 10 秒
- わざと壊す確認の壊し方は、Python の過去の失敗（Phase 2・5 の報告書）と、このとき直した食い違い（ADR-014・HAR-002・003）から選び直した
- 開発計画書の表は Phase の列に「✅ 完了」と書く形なので、`docs.test.js` の「済みの Phase」の読み方を変えた
- 写したマニュアルのテストが、日英の「使える範囲」の表の書き方の違い（`random.seed(整数)` と `random.seed(integer)`、英語版の `set` の抜け）を見つけた。直し漏れではなく訳し方の違いだったので、両方の版で同じコードを書く形にそろえた

## 確かめ方

`tests/harness.test.js`（止める例・通す例）、`tests/docs.test.js`、`npm run mutation:check`。
