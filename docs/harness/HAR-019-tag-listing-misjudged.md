# HAR-019: タグの一覧を見るだけのコマンドを、タグを作る形と取り違えて止めた（Cpp-HAR-041 の写し。台帳 XR-042）

- 日付: 2026-12-08
- 状態: 済み（このリポジトリ）
- 正: CppVisualizer の HAR-041（コミット db78139）。元は GoVisualizer の HAR-023（コミット 7c1d26d）

## 起きたこと

GoVisualizer のセッションが、画面の作業ブランチのタグの一覧を見るだけのコマンド `git -C JSVisualizer-multilang tag --sort=-creatordate | head -3` を流したところ、hook `commit-gate.py` が「タグを付ける前に `check-siblings --all` を流してください」と止めた（Cpp-HAR-039 の印）。

hook は、`-l`・`--list`・`-d`・`--delete`・`-v`・`--verify` があるとき（と引数がないとき）だけを一覧の形とみなし、それ以外はすべてタグを作る形としていた。このリポジトリの `commit-gate.py` も同じ判定だった。

止めすぎの誤りで、止めるべきもの（タグを作る形）を通す誤りではない。ただ、止められたセッションが要らない `check-siblings --all`（約 10 分）を流すおそれがあった。

## 変えた仕組み

- `.claude/hooks/commit-gate.py`：`tag_creates(args)`。タグの名前（選択肢でない引数）があり、一覧の形の選択肢（`--sort`・`--contains`・`--no-contains`・`--points-at`・`--merged`・`--no-merged`・`--format`・`--column`・`-n<数>` など）がないときだけ、タグを作る形とみなす。値を次の引数に取る選択肢（`-m`・`-F`・`-u`・`--cleanup`・`--contains` など）の値は、タグの名前とみなさない（CppVisualizer の db78139 をそのまま写した）

## 確かめ方

- `tests/harness.test.js`：止めた形そのもの・`--contains HEAD`・`--points-at HEAD`・`-n5`・引数なしは通し、`-m "x y" <名前>`・`-a -m x <名前> HEAD`・`-f <名前>` は止める
- わざと壊す確認（mutation）に 2 通り（一覧の形の選択肢を見ない・選択肢の値を名前とみなす）
