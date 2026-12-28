# HAR-020: 深い再帰の画面のテストを、単独で流す（Cpp-HAR-043 の写し。台帳 XR-066）

- 日付: 2026-12-28
- 状態: 済み（このリポジトリ）
- 正: CppVisualizer の HAR-043（コミット 8f1d78e）

## 起きたこと

CppVisualizer で、3 つの確認（`coverage:check`・`test:dom`・`mutation:check`）を同時に流すと、`tests/ui-deep-recursion.test.js`（呼び出しの深さの上限まで再帰した画面をブラウザで開く）が、3 回のうち 2 回時間切れになった（2026-12-27。空きメモリが少ないとき）。単独では通った。コードの誤りではないのに落ちるので、流し直しが増え、本当の失敗と見分けにくい。

このリポジトリにも同じテスト（HAR-012）と、3 つを同時に流す決まり（HAR-013）がある。ここで実際に時間切れになったかは確かめていない。

## 変えた仕組み

- [`scripts/lib/alone-tests.mjs`](../../scripts/lib/alone-tests.mjs)：単独で流すテストの一覧（今は 1 つ）。足すときはここだけを変える
- ふだん（`npm test`・`coverage:check`・`mutation:check`。CI も）：ほかのテストが終わってから、このテストを流す。使い方は前と同じ
- 3 つの確認を同時に流すとき：`coverage:check` と `mutation:check` に `-- --defer-alone` を付けて後回しにし、3 つとも終わってから `npm run test:alone` を流す（[`scripts/test.mjs`](../../scripts/test.mjs)）
- 流し忘れを止める：`--defer-alone` の `coverage:check` は、途中の印（`coverage-part`）だけを書く。`test:alone` が通り、ソースが変わっていなければ、コミットに要る印（`coverage`）になる。それまでは `commit-gate.py` がコミットを止める
- 後回しにした通りがあれば、`mutation:check -- --all` でも「全部を流した日時」は書かない

CppVisualizer との違い：わざと壊す確認（mutation）の表に、このテストを使う通りは今はない（足せば、`test:alone` が後回しにした分として流す）。

## 確かめ方

- `tests/harness.test.js`：並べて流すテストと単独で流すテストを合わせると `tests/` のテスト全部になる。後回しにしただけではコミットが止まり、`test:alone` のあとは通り、ソースが変わっていたら印を仕上げない
- わざと壊す確認（mutation）に 3 通り（ほかと並べて流す・後回しでも全部の印を書く・ソースが変わっても印を仕上げる）

## 結果（2026-12-28）

`--defer-alone` で 3 つを同時に流し、続けて `npm run test:alone` を流して、すべて通った（1 回）：

| 確認 | かかった時間 | 結果 |
|---|---|---|
| `coverage:check` | 60 秒 | 理由のない行 0（14146/14156） |
| `mutation:check` | 256 秒 | 変わった 43 通りをすべて見つけた |
| `test:dom` | 282 秒 | 31 本・2201 件同じ |
| `test:alone`（3 つの後） | 6 秒 | 通った |

3 つを同時に流している間の空きメモリ（MemAvailable）の最小は約 3.6 GB。
