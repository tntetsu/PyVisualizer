# HAR-011: 共有のリポジトリで、出ていくコミットを確かめずに push し、ほかのセッションのコミットまで push した（Cpp-HAR-032 の写し）

- 日付: 2026-12-02
- 状態: 済み

## 起きたこと

2026-12-01、利用者に「両方 push してください」と頼まれ、agentic-coding-notes を `git push origin main 2>&1 | tail -1` で push した。出ていったのは自分の台帳のコミット（XR-018 への追記・XR-019）のほかに、CppVisualizer のセッションがコミットしてまだ push していなかった 2 つ（`9ba31f9`・`d8c97b1`）だった。push の前の報告で利用者には伝えていたが、出ていくコミットを確かめる仕組みはなかった。CppVisualizer でも同じ日に、ほかのセッションのコミットを push した（Cpp-HAR-032。こちらは、出ていくコミットの一覧と push を 1 つのコマンドにしていて、見たときにはもう push が済んでいた）。

共有のリポジトリ（agentic-coding-notes・作業ブランチの worktree）には、ほかのセッションのコミットもある（HAR-007 は add の側を止めたが、push の側はなかった）。

## 変えた仕組み

- `.claude/hooks/command-guard.py`：このリポジトリの外での `git push` を、ほかのコマンド（`cd` を除く）とつなぐと止める。push だけのコマンドなら、確かめるときの理由に、出ていくコミット（`git log --oneline @{u}..HEAD`）の一覧を出す
- `tests/harness.test.js` に、上のコマンドを含む例。わざと壊す確認（mutation）に 1 通り
- CLAUDE.md の「他のリポジトリの参照と更新」に 1 文

## 確かめ方

`npm run mutation:check -- 共有のリポジトリの push` が見つける（直す前の hook ではテストが失敗する）。
