# HAR-009: わざと壊す確認の一時的な作業ツリーから兄弟が見えず、文書のテストが飛ばされていた（Cpp-HAR-030 の写し）

- 日付: 2026-12-01
- 状態: 済み（台帳 XR-014）

## 起きたこと

`tests/docs.test.js` は、台帳（`ROOT/../agentic-coding-notes/cross-repo`）と CppVisualizer の `docs/harness/`（`ROOT/../CppVisualizer`）を探し、なければテストを飛ばす（CI・ほかの PC のため）。わざと壊す確認（mutation）は `/tmp` の下に一時的な作業ツリーを作ってテストを流すので、`/tmp/../` には兄弟がなく、台帳とハーネスの写しの印を見る 3 つのテストが毎回飛ばされて「通った」ことになっていた。GoVisualizer の段階 S で見つかった（GoVisualizer の HAR-001、CppVisualizer の HAR-030）。

直す前に、次の 2 通りの壊し方を足して流し、2 通りとも見逃すことを確かめた。

## 変えた仕組み

- `tests/docs.test.js`：兄弟を `git rev-parse --path-format=absolute --git-common-dir`（git の本体の作業ツリー）の隣で探す。一時的な作業ツリーからも本物の台帳と CppVisualizer が見える
- `scripts/mutation-check.mjs` に 2 通り：台帳にない番号（XR-999）を引継ぎに書く・CppVisualizer の HAR を読んだ印を古くする

## 確かめ方

直す前は上の 2 通りを見逃し、直した後は見つける（`node scripts/mutation-check.mjs HAR-009`）。全部の `npm run mutation:check` も通る。
