# 正の文書と写し

同じことを何か所にも書くと、どこかが古くなる（2026-11-30 に、JavaVisualizer で英語のマニュアルだけ `switch` 式が抜けていたのを見つけた。JavaVisualizer の Java-HAR-003）。事柄ごとに、どれを正とし、どれが写しかを決めておく。写しを直すときは正を見て直し、正を変えたら写しを追いつかせる。CppVisualizer の同じ名前の文書の写し（JavaVisualizer 経由。HAR-001）。

## 1. 事柄ごとの正と写し

| 事柄 | 正 | 写し | 古くならないようにする仕組み |
|---|---|---|---|
| 設計の決定（何をどう動かし、どう見せるか。扱う範囲） | `docs/adr/`（最新の決定は ADR とその追記） | 開発計画書・README（日本語・英語）・マニュアル（日本語・英語）・CLAUDE.md | 2 節の「反映済みの印」（`tests/docs.test.js`）。利用者に見える例は ADR と同じテスト（`tests/adr-examples.test.js`） |
| Phase・公開後の修正の内容・完了条件・済みかどうか | `docs/development-plan.md` の 3 節の表 | 報告書（`docs/phaseN-report.md`）・CLAUDE.md のステータス（表を指すだけ） | 済みの Phase に報告書がある（`tests/docs.test.js`）。CLAUDE.md のステータスは経緯を書き足さない（600 字まで。`tests/docs.test.js`） |
| 多言語化の全体の計画（Java・C／C++・Go・TypeScript・JS の Lezer 化） | `docs/multilang-plan.md`（このリポジトリにあるが、ほかの言語の計画の正でもある） | 各言語のリポジトリの計画書（`../JavaVisualizer/docs/development-plan.md` など） | 書き換えるときは、各言語のリポジトリへの影響を確かめる（機械では確かめない） |
| 今の作業の状態・次にやること | `docs/handoff.md` の「0. 最新」 | なし（過去の分は `docs/handoff-history.md` に移す） | Stop の hook `.claude/hooks/handoff-gate.py`。節は 1 つ・80 行まで（`tests/docs.test.js`） |
| ハーネスのルールと、それを強制する仕組み | `docs/harness/README.md` の表 | CLAUDE.md の「hook が強制する」などの書き添え | HAR が索引にある（`tests/docs.test.js`） |
| ハーネス（hooks・印・わざと壊す確認・文書のテスト） | CppVisualizer（`.claude/hooks/`・`scripts/`・`tests/harness.test.js`・`tests/docs.test.js`、記録は向こうの `docs/harness/`） | このリポジトリ（JavaVisualizer で Java 用に直したものを写した。HAR-001） | `docs/harness/README.md` の先頭の `<!-- 反映済み: Cpp-HAR-NNN -->`。CppVisualizer が手元にあれば、向こうの最新の HAR と同じことを `tests/docs.test.js` が確かめる（HAR が増えたら読み、要るものを写して印を上げる）。学期後に共有の置き場を agentic-coding-notes に作る（台帳 XR-009） |
| 兄弟リポジトリのタグ | CLAUDE.md の「いまの最新は」 | `.github/workflows/deploy.yml` の `env` | `tests/harness.test.js` |
| 他のリポジトリに回す課題 | 台帳 `../agentic-coding-notes/cross-repo/` | 報告書・ADR（番号で指すだけ） | `tests/docs.test.js` |
| マニュアルの日本語版と英語版 | 日本語版 | 英語版 | 節・画像の並び、使える範囲の表のコードの並び（`tests/manual.test.js`） |
| インタープリター単体の使い方（API・トレースの形式・値の JSON の形・Known Limitations・変更の記録） | `docs/library.md`（決定は ADR-019） | `docs/library.en.md`・README（日本語・英語）の「ライブラリとして使う」の節 | export の一覧と、Known Limitations の例が本当に扱えないこと・日英の例の並び・変更の記録の今の版（`tests/library.test.js`） |
| インタープリター単体の配布の言語に依存しない手順 | `docs/multilang-plan.md` の 8 節 | 各言語のリポジトリの計画・ADR | 写すときに読む（機械では確かめない） |
| Python の意味（出力・例外・変数の状態・エラーの文面） | CPython 3.12（`python3`） | エンジン | CPython と比べるテスト（`tests/oracle.test.js`・`tests/line-state.test.js`・`tests/format.test.js`・`tests/precedence.test.js`） |

## 2. ADR の写しの「反映済みの印」

次の写しには、どの ADR まで読んで追いついたかを、`<!-- 反映済み: ADR-NNN -->` の形で書く。`tests/docs.test.js` が、印が最新の ADR の番号と同じことを確かめる。ADR を足したら、テストが失敗するので、各写しを読み、直すことがあれば直してから印を上げる（直すことがなくても、読んだら上げる）。

- `docs/development-plan.md`
- `README.md`
- `README.en.md`
- `manual/manual.html`
- `manual/manual.en.html`
- `CLAUDE.md`

限界：印は ADR の番号だけを見るので、既にある ADR の「追記」では失敗しない。追記で利用者に見えることが変わったら、写しを手で確かめる（追記には ADR の例とテストを付ける決まりがあり、マニュアルの使える範囲の表の日英の並びはテストが比べる）。

## 3. このリポジトリの外の写し

agentic-coding-notes の 07 章（4 つの層の点検）の PyVisualizer の判定は、このリポジトリの写しになる。ハーネス・コンテキストの仕組みを大きく変えたら、07 章にも書き足す（向こうのリポジトリで直す。ここからはテストしない）。
