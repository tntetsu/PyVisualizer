# HAR-007: 共有のリポジトリでの git add -A を止める（Cpp-HAR-029 の写し）

- 日付: 2026-12-01
- 状態: 済み（台帳 XR-013）

## 起きたこと

2026-12-01、CppVisualizer のセッションが、台帳の項目を済みにするとき、共有の agentic-coding-notes で `git add -A && git commit` を実行した。作業ツリーには、agentic-coding-notes で起動したセッションが田中さんの返事を待って置いていた未コミットの変更（9 ファイル・約 170 行）があり、それが台帳の題のコミットに入って push された（agentic-coding-notes `9053279`。詳しくは CppVisualizer の HAR-029）。

このリポジトリのセッションも、台帳と 07 章を書き足すために agentic-coding-notes でコミットする。また作業ブランチの worktree（`../JSVisualizer-multilang`・`../JSInterpreter-core`）は、ほかの言語のセッションも同じ作業ツリーを使う。こちらの `command-guard.py` も、これを止めていなかった。

## 変えた仕組み

- `.claude/hooks/command-guard.py`：CppVisualizer の `bulk_stage_in_other_repo`・`strip_heredocs` と、`main` の呼び出しを写した。このリポジトリの外（`cd` の先・`git -C` の先）での `git add -A`・`--all`・`-u`・`.`・`:/`・`*`・ディレクトリと、`git commit -a`・`--all` を止める（deny）。名指しの `git add` と、このリポジトリの中の操作は通す
- CLAUDE.md「他のリポジトリの参照と更新」に 1 行（`git -C <リポジトリ> status --short` を見て、自分が変えたファイルだけを名指しする。hook を指す）

## 確かめ方

- `tests/harness.test.js`：CppVisualizer と同じ、止める 10 例・通す 7 例。直す前の hook で失敗することを確かめた
- わざと壊す確認（mutation）に 1 通り：共有のリポジトリの `git add -A` を止めない
