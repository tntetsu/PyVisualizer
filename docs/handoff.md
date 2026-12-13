# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-13。enum・dataclasses・abc（ADR-021）を実装した。コミット 5ca2103 を push した。CI 49064317255 成功）

### 今の状態

- 調べたこと（利用者「他の言語と比較して足りない機能は？」）：Py に残っているのは XR-048（`__iter__`/`__next__`）・XR-049（`heapq`）・XR-052（`enum`・`dataclasses`・`abc`）・XR-053（`threading`。扱うかは未定）。表にないが開発でよく使う `itertools`・`functools`・`bisect`・`typing`・`re`・`json`・`sys` も import できない
- **利用者「enum・dataclasses・abc から進めてください」で実装し、田中さん「はい、コミットしてください」でコミット 5ca2103、田中さん「はい、push してください」で名指しの形で push した（4f02104..5ca2103。CI 49064317255 成功。公開はしていない）**。決定は ADR-021（範囲・見せ方はこちらで決めて ADR に書いた。IntEnum・StrEnum・Flag は別の段にした）
  - 作ったもの：`src/engine/lib/classlib.js`（新規）。parse.js（型注釈の名前を残す・`metaclass=`・`...`）、interpreter.js（finishClass・列挙型の引き当て・抽象クラスの検査・`bindArgs` を export・「2〜4 個」の文面）、values.js（列挙型の for・in・repr、`ELLIPSIS`、NotImplemented と Ellipsis を写しても同じ物に）、builtins.js（frozen・列挙型の代入の検査・len・`__members__`・`_name_`）、modules.js、messages-en.js、lang/python.js（Ellipsis・NotImplemented を repr で表示）
  - テスト：tests/cases に 12 本（semantics_enum・semantics_dataclasses・semantics_abc・error_enum_* 5 本・error_dataclass_* 4 本・error_abstract_class）、ADR-021 例1〜7（4f02104 のコードで 7 件とも失敗を確かめた）、value-model に 3 件、trace_states.py と line-state.test.js が列挙型のメンバーを repr で比べる、わざと壊す確認（mutation）に 4 通り
  - 文書：ADR-021、写しの印を ADR-021 に（README 日英・manual 日英・development-plan・CLAUDE.md）、library.md／en の Known Limitations と違うところ
  - ついでに：CppVisualizer の HAR-042（check-siblings の残り）は PyVisualizer に道具がないので写さず、docs/harness/README.md の「写していない」の表に足して印を Cpp-HAR-042 にした
  - `npm test` 697 件通過。重い確認（田中さん「はい、3 つとも流してください」）：test:dom は 29 本・2059 件すべて同じ、わざと壊す確認（mutation）は 52 通りすべて見つけた、coverage:check は asdict の辞書の 3 行が抜けて落ちた → semantics_dataclasses.py に辞書のフィールドの asdict・astuple を足し、今は通るようになった古い登録 3 件を tests/coverage-allowlist.json から外して通った。3 つの印とも今のソースと合う

### 次のセッションの最初にやること

1. **0.1.4 の Release と公開を進めている**（田中さん「0.1.4 の Release を作って公開してください」）：compare-lib-release.mjs で 0.1.3 と比べ、違いは今回足した 13 本と error_import_unknown（モジュールの一覧）の 28 件だけ（全 238 件）。版を 0.1.4 に書き換えた（version.js・py-interpreter.js の注釈・library.md／en の URL と変更の記録・README 日英・example.html。コミットしていない）。library・docs・manual のテストは通過。coverage:check・test:dom を流し直して通った（test:dom は 29 本・2059 件すべて同じ）。版のコミット（この引継ぎも一緒に）を作った。このあと 名指しの push → CI → `build-lib.mjs --release` → `gh release create py-interpreter-v0.1.4` → 公開（workflow_dispatch）→ Pages の lib/ を確かめる
2. 台帳 XR-052（Python の分）と agentic-coding-notes の docs/feature-parity.md の 3 行（列挙型・レコード・インターフェース）を直すかを田中さんに尋ねる（ほかのリポジトリなので許可を取る）
3. 残りの候補：XR-049 の `heapq`、XR-048 の `__iter__`/`__next__`、`typing`・`itertools`・`functools`、`IntEnum`・`StrEnum`

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
