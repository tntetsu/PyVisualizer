# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-14。0.1.9〜0.1.13 を Release・公開。ADR-029 をコミット（push していない）、ADR-030 は作業中）

### 今の状態

- **出したもの**（どれも push・CI 成功・Release・公開済み。経緯は handoff-history.md の 2026-12-13〜14）：IntEnum・StrEnum（ADR-024、0.1.9）、int・float のメソッド（ADR-025、0.1.10）、functools.cached_property（ADR-026、0.1.11）、vars() とインスタンスの __dict__（ADR-027、0.1.12）、itertools.tee と型の `__name__`（ADR-028、0.1.13。最後のコミット df07e82、公開 run 49180082503）
- **コミット fd11e90（push していない）**：class C(str, Enum)・class N(int, Enum)（ADR-029）。重い確認 3 つは通った（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）68 通りすべて検出）。push は田中さんに尋ねてから
- **コミットしていない作業：functools.singledispatch（ADR-030。田中さん「次の候補に挙がっているものを順に進めてください」）**
  - エンジン：functools.js に PySingleDispatch（lru_cache と同じ「呼べる物」。最初の引数の型の MRO の順に探す。組み込みの型は名前で数え、bool は int の派生、IntEnum は int も）。parse.js で引数の型注釈の文字列を見えない欄 annotationText に残し、interpreter.js の makeFunction で paramSpec に写し、resolveFirstAnnotation で register のときに名前を引く。messages-en に 7 つ
  - **見つけて直した前からの不具合**：values.js の resetObjectKeys が番号の数だけ戻し、番号の表（funcIds）を作り直していなかった。2 回目以降の実行で、組み込みのクラスと新しいクラスの番号がぶつかり、辞書のキーが重なっていた（`{ValueError: 1, MyErr: 2, object: 3}` が長さ 2）。tests/value-model.test.js にテスト（直す前のコードで失敗を確かめた）
  - テスト：tests/cases に 3 本（semantics_singledispatch・error_singledispatch_no_args・error_singledispatch_bad_register）、ADR-030 例1〜3（fd11e90 のエンジンで 3 件とも失敗）、わざと壊す確認（mutation）4 通り。tests/line-state.test.js で、型の名前が function の写しを関数として数えるようにした（CPython 側の道具は FunctionType を除く）
  - 文書：ADR-030（新規）、写し 6 つの印を ADR-030 に、README・manual の functools の一覧、ADR-022 の「まだ」、library.md／en の「ないもの」、開発計画書の表、CLAUDE.md
  - compare-tracking 166 本すべて同じ。npm test 866 件すべて通過
- この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）

### 次にやること

1. 重い確認 3 つ（coverage:check・test:dom・わざと壊す確認（mutation）。流す前に田中さんに声をかける）→ ADR-030 をコミット
2. fd11e90（ADR-029）と ADR-030 のコミットの push、0.1.14 の Release・公開は、田中さんに尋ねてから（版の書き換えは df07e82 と同じ手順：version.js・py-interpreter.js・README／en・library.md／en・lib/example.html、compare-lib-release、変更の記録に 0.1.14 の行）
3. 残りの候補（田中さん「順に進めてください」）：`dict.update` のキーワード引数・組の並び（今は辞書だけ）、引数のない `vars()`・`locals()`・`dir()`、`singledispatchmethod`

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
