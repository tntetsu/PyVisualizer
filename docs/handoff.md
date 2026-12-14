# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-14。0.1.9〜0.1.13 を Release・公開。ADR-029・ADR-030 をコミット（どちらも push していない））

### 今の状態

- **出したもの**（どれも push・CI 成功・Release・公開済み。経緯は handoff-history.md の 2026-12-13〜14）：IntEnum・StrEnum（ADR-024、0.1.9）、int・float のメソッド（ADR-025、0.1.10）、functools.cached_property（ADR-026、0.1.11）、vars() とインスタンスの __dict__（ADR-027、0.1.12）、itertools.tee と型の `__name__`（ADR-028、0.1.13。最後のコミット df07e82、公開 run 49180082503）
- **コミット fd11e90（push していない）**：class C(str, Enum)・class N(int, Enum)（ADR-029）。重い確認 3 つは通った
- **コミット 528d396（push していない）**：functools.singledispatch（ADR-030）。前からの不具合（resetObjectKeys が番号の表を作り直さず、2 回目以降の実行で辞書のキーが重なる）も直した。重い確認 3 つは通った（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）55 通りすべて検出）。npm test 866 件通過
  - coverage:check が「古い登録 1 件」（parse.js のサポート外のデコレーターの行）と言ったが、その書き方は Lezer が構文エラーにするので届かない。測り方のぶれとみて登録は残した
- **0.1.14 の作業中（田中さん「プッシュ，リリース，公開をお願いします」）**：版の書き換え（version.js・py-interpreter.js・README／en・library.md／en・lib/example.html）と変更の記録の 0.1.14 の行は済み、コミットしていない。compare-lib-release：0.1.13 との違いは新しいテストケース 5 本 × 日英の 10 件だけ（意図どおり）。重い確認 3 つを流している最中
- この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）

### 次にやること

1. 重い確認が通ったら版上げをコミット（「chore: py-interpreter を 0.1.14 に」）→ fd11e90・528d396・版上げのコミットの 3 つを、先頭を名指しして push（許可済み）→ CI 成功を見る → `node scripts/build-lib.mjs --release` で Release py-interpreter-v0.1.14 → 公開のワークフローの手動の実行（許可済み）→ Pages の lib の sha256 を確かめる
2. 残りの候補（田中さん「順に進めてください」）：`dict.update` のキーワード引数・組の並び（今は辞書だけ）、引数のない `vars()`・`locals()`・`dir()`、`singledispatchmethod`

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
