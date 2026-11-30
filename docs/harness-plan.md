# ハーネス・コンテキストの計画（2026-11-30 初版。まだ始めていない）

[agentic-coding-notes の 07 章](../../agentic-coding-notes/docs/agentic-coding/07-engineering-layers.md) の要件のうち、プロンプト（P1〜P3）・コンテキスト（C1〜C4）・ハーネス（H1〜H4）を、PyVisualizer で満たすための計画。手本は **CppVisualizer**（2026-11-27 にハーネスを作り、2026-11-30 にコンテキストの層を仕組みにした。07 章 2.1 節・4.2 節）と、H2 の道具は **JavaVisualizer**。この計画は、CppVisualizer のセッションから書いた（2026-11-30。利用者の依頼）。

**順番**：JavaVisualizer の同じ計画（`../JavaVisualizer/docs/harness-plan.md`）を先に済ませ、そこで Java 用に直したものを写す。

| 要件 | 内容 |
|---|---|
| **C2** | 渡す情報を選ぶ（全部を貼らず、置き場所を指して読ませる） |
| **C3** | セッションの区切りを越えて状態を引き継ぐ |
| **C4** | 文書のどれを正とするかを決め、古くならないように保つ |
| **H1** | エージェントが道具で行動し、結果を見て次の手を決められる |
| **H2** | 正しさを機械で判定する仕組み（テスト・オラクル）を、エージェント自身が回せる |
| **H3** | 守らせたいルールを、文章ではなく仕組み（権限・hooks・CI）で強制する |
| **H4** | 失敗が起きたら、指示ではなくハーネスの側を直す |

範囲は PyVisualizer。授業で運用中のリポジトリ（JSInterpreter・JSVisualizer の main、BhvVisualizer）は、触らせない仕組みを置くだけで、変更しない。`docs/multilang-plan.md`（多言語化の全体の計画）は、このリポジトリにあるが、ほかの言語の正でもあるので、書き換えるときは各言語への影響を確かめる。

## 1. いまの状態（2026-11-30 の点検。CppVisualizer・JavaVisualizer との差）

| 要件 | 判定 | 根拠 |
|---|---|---|
| P1〜P3・C1 | 満たす | 自然言語の指示、CLAUDE.md |
| C2 | 部分的 | CLAUDE.md は 123 行。「現在のステータス」が経緯を書き足す形 |
| C3 | **満たさない** | 引継ぎの文書（`docs/handoff.md`）がない |
| C4 | **満たさない** | 正と写しの表も、写しがどこまで追いついたかの記録もない |
| H1 | 部分的 | `scripts/capture-spike.mjs`・`compare-js-core.mjs` はある。環境の点検・1 つの場面の撮影・エンジンだけで動かす `run.mjs` がない |
| H2 | 部分的 | CPython との比較（出力・settrace による変数の状態）、書式の比較、ADR の例のテストはある。**ない**：`coverage:check`（通っていない行に理由を求める）、`test:dom`（自分の画面の全サンプル × 全タブの回帰。いまは JS 版との比較 `capture-js-dom.mjs` だけで、それも台帳 **XR-004**（あとから描かれる図を取り込み、偽の違いを出しうる）が未解決）、演算子の優先順位の乱数比較、わざと壊す確認（mutation）、文書のテスト |
| H3 | 部分的 | CI は push・PR で `npm test`。**main への push で自動的に公開する**（Cpp・Java は手動の実行だけ）。hooks・権限がない。CI のタグ（`multilang-2026.11.25`）と CLAUDE.md の一致を調べていない |
| H4 | 部分的 | 記録がない |

## 2. 方針

- **H2 の道具を先に作る**（段階 0）。ハーネスの印（段階 B）は、印を書く確認（`coverage:check`・`test:dom`）がないと作れない
- それ以外は、JavaVisualizer で Java 用に直したもの（元は CppVisualizer）を写す。作り直さない
- 写したものは「写し」として扱う（C4）。ハーネスの正は CppVisualizer。`docs/harness/README.md` の先頭に `<!-- 反映済み: HAR-NNN -->` の印を書き、CppVisualizer に HAR が増えたら読んで印を上げる
- 作業は **PyVisualizer で起動したセッション**で行う

## 3. 作業項目

### 3.0 段階 0：H2 の道具（JavaVisualizer・CppVisualizer から写す）

| 項目 | 写す元 | Python 用に直すこと |
|---|---|---|
| `npm run coverage:check` | JavaVisualizer の `scripts/coverage-check.mjs`（CppVisualizer の HAR-003・008 の直しを含む） | 通っていない行を洗い、届く行はテストを足し、届かない守りの行は `tests/coverage-allowlist.json` に理由を書く |
| `npm run test:dom` | CppVisualizer の `scripts/capture-dom.mjs`・`scripts/lib/dom-capture.mjs`（表示が落ち着くまで待つ。HAR-013・015）・`site-dom-compare.mjs`・`worktree-overlay.mjs`（HAR-012） | HEAD と作業中のソースで、全サンプル × 全タブの表示を比べる。**同じ待ち方を `capture-js-dom.mjs` にも使い、XR-004 を直して台帳を `done` にする** |
| 演算子の優先順位の乱数比較 | JavaVisualizer・CppVisualizer の `tests/precedence.test.js` | Python の優先順位（`**` の右結合と単項の `-`、比較の連鎖、`not`・`and`・`or`、`if … else` の式）を CPython と比べる。テストを足したら、エンジンをわざと壊して失敗することを確かめる |
| `scripts/run.mjs` | JavaVisualizer | エンジンだけで動かす |

### 3.1〜3.4 段階 A〜D

JavaVisualizer の計画の 3.1〜3.4 と同じ（hooks 5 つ・権限・記録 → 印 → わざと壊す確認（mutation）・文書のテスト・`doctor`・`shot` → 引継ぎ・正の文書の表・反映済みの印（最新の ADR まで）・ステータスを短く）。Python 用に直すこと：

- `cross-repo-ledger.py` の `REPO = "PyVisualizer"`
- `doctor.mjs` は `python3`（CPython 3.12。比較の正解）・兄弟の worktree・Chromium
- わざと壊す確認（mutation）の壊し方は、Python の過去の失敗（Phase 0〜5 の報告書・コミット）から
- `docs/multilang-plan.md` は、ほかの言語の計画の正なので、`docs/sources-of-truth.md` に「多言語化の全体の計画の正」と書く

### 3.5 公開の仕方をそろえる（5 節の決定 1）

いまは main への push で自動的に公開する。Cpp・Java と同じに、push・PR ではテストだけ、公開は手動の実行（`workflow_dispatch`）だけにする。`deploy.yml` を CppVisualizer の `ci.yml` の形に直し、CI で `coverage:check` を流す。それまでは、push するとそのまま公開されることに注意する。

### 3.6 兄弟リポジトリのタグを上げる

CI の `VISUALIZER_REF` を `multilang-2026.11.25` から最新（2026-11-30 時点で `multilang-2026.11.30.2`）へ。段階 0 の `test:dom` で、表示が変わらないことを確かめる（Python の画面が変わらないことは CppVisualizer の `check-siblings --all` で確かめ済み）。

## 4. 進め方

1. 段階 0 で 1 セッション、段階 A〜D で 1 セッション（JavaVisualizer で直したものを写すので、Java より短い見込み）
2. 段階ごとに CI が通ることを確かめる。CI の失敗も HAR に記録する
3. 最後に、07 章の要件で点検し直し、結果をこの計画書の「6. 結果」と、agentic-coding-notes の 07 章 2 節の表に書く

## 5. 決めたこと（2026-11-30、田中さん）

| # | 事柄 | 決定 |
|---|---|---|
| 1 | 公開を手動の実行だけにするか（3.5） | **そろえる**（push・PR ではテストだけ、公開は手動の実行だけ。push で公開されると、確かめる前の変更が利用者の画面に出る） |
| 2 | ハーネスのファイルを写しにするか、共有の置き場を作るか | **学期中は写し**。共有の置き場は学期後に **agentic-coding-notes** に作る（台帳 XR-009） |

## 6. 結果

（まだ）
