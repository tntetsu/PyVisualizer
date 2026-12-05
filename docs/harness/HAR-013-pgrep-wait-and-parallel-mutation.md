# HAR-013: 確認の終わりを待つ見張りが自分に当たって抜けない・わざと壊す確認を並べて流す（Cpp-HAR-034 の写し。台帳 XR-022）

- 日付: 2026-12-05
- 状態: 済み（このリポジトリ）

## 起きたこと

GoVisualizer で、長い確認（わざと壊す確認（mutation））の終わりを `while pgrep -f mutation-check.mjs …; do sleep 5; done` で待ったところ、`pgrep -f` が見張りのシェル自身（文面に同じ文字列を含む）に当たり、確認が終わっても抜けず、9〜18 分むだに待った（GoVisualizer の HAR-009）。`kill $(pgrep -f …)` も同じ理由で自分のシェルに当たる（GoVisualizer の HAR-003）。わざと壊す確認は壊し方を 1 つずつ順に流していて、1 回分の作業でいちばん長い待ちだった。CppVisualizer が正に戻した（Cpp-HAR-034）。

このリポジトリでは起きていないが、同じ hook・スクリプトの写しなので同じ穴があった。

## 変えた仕組み

- `.claude/hooks/command-guard.py`：`while`・`until` の条件の `pgrep -f`（パターンに `[ ]` を含む書き方は通す）と、`pgrep -f` の結果をそのまま `kill` に渡す形を止める。Monitor にも効かせる（`.claude/settings.json` の matcher を `Bash|Monitor`）
- `scripts/mutation-check.mjs`：作業ツリーを `PYV_MUTATION_JOBS`（既定は 4 と CPU の数の小さいほう）だけ作り、並べて流す。`SIGINT`・`SIGTERM`・`SIGHUP` で子のテストと作業ツリーを片付ける。時間切れは見つけたことにしない
- `tests/harness.test.js`：CppVisualizer と同じ例（止める例を Bash と Monitor の両方で・通す例・matcher に Monitor があること、kill に渡す形の止める例・通す例）
- わざと壊す確認に 3 通り（待ちの判定を外す・`[ ]` も止める・kill に渡す形の判定を外す）

## 確かめ方

- `node --test tests/harness.test.js`、`npm run mutation:check`（下の「わざと壊す確認」の結果は handoff に書く）
