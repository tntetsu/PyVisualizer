# HAR-017: わざと壊す確認（mutation）を止めると、テストの子のプロセスが動き続け、一時的な作業ツリーが /tmp に残る（Cpp-HAR-037 の写し。台帳 XR-035）

- 日付: 2026-12-07
- 状態: 済み（このリポジトリ）
- 正: CppVisualizer の HAR-037（コミット 8bf254a）

## 起きたこと

JSInterpreter（feature/js-lezer）の HAR-004 で、SIGKILL で止められたわざと壊す確認の一時的な作業ツリーが 18 個残っていた。CppVisualizer では別の形で 4 つ残っていた：テストを止めるとき（シグナルの片付け・10 分の時間切れ）に `node --test` の親だけを `SIGKILL` で止めていたので、子のテストのプロセスが動き続け、消した後の作業ツリーに書き込んでディレクトリを作り直していた。

このリポジトリの `scripts/mutation-check.mjs` も同じ作り（親だけを止める・作業ツリーの名前に番号がない）だった。写す前に見ると、`/tmp/pyv-mutation-*` の残りも、`git worktree list` の残りもなかった（2026-12-07）。

## 変えた仕組み

- `scripts/mutation-check.mjs`：
  - テストを自分のプロセスグループで動かし（`spawnGroup`。`detached`）、止めるときはグループごと止める（`killGroup`。`process.kill(-pid)`）。時間切れ・シグナルの片付けの両方
  - 作業ツリーの名前に作ったプロセスの番号を入れ（`pyv-mutation-<pid>-…`）、起動のときに、番号のプロセスがもういない（または番号のない古い名前の）作業ツリー・ディレクトリを片付ける（`staleMutationDirs`。git の作業ツリーの一覧と `/tmp` の両方を見る。そのあと `git worktree prune`）
- `tests/harness.test.js`：片付ける・残すものの選び方と、孫のプロセスまで止まること
- わざと壊す確認に 2 通り（前の回の残りを片付けない・親だけを止める）。壊す場所の文字列は、表の中に同じ並びで書かない（表も同じファイルにあるので 2 か所になる。`' + '` で分ける）

本物を子プロセスで動かすときにカバレッジの設定（`NODE_V8_COVERAGE`）が渡って結果が変わらないか（JSInterpreter の呼びかけのもう 1 つ）は、このリポジトリには当たらない。CPython との比較は `python3` を動かすだけで、Node の出力の文面に頼らない。

## 確かめ方

- `node --test tests/harness.test.js`
- `npm run mutation:check` を流した後、`ls -d /tmp/pyv-mutation-*`・`git worktree list` に残りがないこと
