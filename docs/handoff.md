# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-13。heapq（0.1.5）・__iter__/__next__（0.1.6）を Release・公開。itertools・functools・typing（ADR-022）をコミット f4d14fe（push 済み））

### 今の状態

- **前のセッションまで**：ADR-021（enum・dataclasses・abc）を 5ca2103・1a5df1d、Release py-interpreter-v0.1.4・公開
- **heapq（ADR-013 の追記、台帳 XR-049）**：コミット 77551ad（push 済み、CI 49076604694 成功）。heappush など 8 個、sorted・list.sort の reverse=True を安定に。tests/cases に 6 本、ADR-013 例7・8、わざと壊す確認 3 通り。parse.js のデコレーターの守りの行を coverage-allowlist に登録し直した（5ca2103 で測り方のぶれのため外していた。どのテストも届かないことを確かめた）
- **0.1.5**：コミット 975ba21（push 済み、CI 49077288504 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.5 、公開 run 49077436019 成功
- **台帳 XR-049**：Py の分を済みと書き足し、feature-parity の Py の行を ✓ に（agentic-coding-notes b2ec94d。push していない。前のセッションの 6df110e も未 push）。C++ の分が残るので status は open
- **__iter__/__next__（ADR-006 の追記、台帳 XR-048）**：コミット 88d52f1（push 済み、CI 49079216624 成功）。values.js の `iterate` に自作のクラスの道（`__iter__` は反復を始める時にすぐ呼ぶ、`__getitem__` だけのクラスも）、builtins.js の `iter`・`next`。tests/cases に 5 本、ADR-006 例6・7、わざと壊す確認 3 通り
- **0.1.6**：コミット e627aaf（push 済み、CI 49079942972 成功。0.1.5 との違いは今回足した 3 本 × 日英の 6 件だけ）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.6 、公開 run 49080090539 成功（Pages の lib/ は 0.1.0〜0.1.6、py-interpreter.js は 0.1.6。公開の 0.1.6 で自作の反復が動くことを確かめた）
- 見つけたこと（前からある）：`for v in xs:` の後に同じ名前の内包表記 `[v * 2 for v in ys]` があると、変数の状態の変化の列が CPython 3.12 と食い違う（CPython 3.12 の内包表記の展開の影響と思われる）。ADR-006 の追記に書いた
- **台帳 XR-048**：Py の分を済みと書き足し、feature-parity の Py の行を ✓ に（利用者「台帳 XR-048 を済みにしてコミットしてください」。agentic-coding-notes 393fd16。push していない。b2ec94d・6df110e も未 push）。C++ の分が残るので status は open
- この引継ぎの更新は文書だけなので、コミット・push せず次の作業と一緒に出す（HAR-008）

- **itertools・functools・typing（ADR-022。利用者「typing・itertools・functools を進めてください」「コミットしてください」）**：
  - エンジン：`src/engine/lib/itertools.js`・`functools.js`・`typing.js`（新規）。interpreter.js：`callFunctionG` に呼べる物（`pyCallG`）の道、`getItem` に型の添字、`binop` に型の `|`、クラスの基底に `pyMroEntry`（Generic[T]）と NamedTuple の「まだ対応していません」、`instantiate` に TypedDict。builtins.js：関数の属性（`pyAttrs`）、`callable()`、`lru_cache` のメソッドの結び付け、`wraps` の名前、クラスの `__mro__`。values.js：写しの部品 `snapshotOf`、関数の repr に wraps の名前。modules.js：itertools・functools・typing・`__future__`（案内の一覧には `__future__` を出さない）。messages-en.js に 22 の訳
  - テスト：tests/cases に 9 本（semantics_itertools・semantics_functools・semantics_typing・output_functools_cmp_to_key・error_ の 5 本）、ADR-022 例1〜3（入れる前のエンジンで 3 件とも失敗することを確かめた）、value-model に 2 件、adr-examples のモジュールの一覧、line-state の道具で `typing.Any` を数えない、わざと壊す確認（mutation）3 通り
  - 文書：ADR-022（新規）、写し 6 つ（README 日英・manual 日英のモジュールの行、development-plan の表、CLAUDE.md の構成）を読んで印を ADR-022 に、library.md／en の扱えないもの（NamedTuple の行、16 個、型注釈を評価しないこと）
  - `npm test` 761 件通過、compare-tracking 139 本すべて同じ。lru_cache の再帰の深さの境目（998 で動き 999 で RecursionError）も CPython と同じ
  - **コミット f4d14fe（2026-12-13。push 済み、CI 49108587106 成功）**：重い確認 3 つは通った（1 回目の coverage:check の抜け 8 行は、typing の文面などを CPython に合わせ、テストを足して解消。test:dom 29 本・2059 件同じ、わざと壊す確認すべて検出、npm test 768 件）。push・Release 0.1.7・公開はそのたびに田中さんの確認を取る

### 次にやること

1. Release 0.1.7 の途中（利用者「Release 0.1.7 を作って公開してください」）：compare-lib-release は 0.1.6 との違いが新しい 9 本と error_import_unknown（モジュールの一覧）だけ。版を 8 ファイルで 0.1.7 に、library.md/en に変更の記録（コミットしていない）。確認 4 つを流している → コミット・push・CI・build-lib --release・gh release create・公開の run・公開物の確かめ
2. 残りの候補：`NamedTuple`・`collections.namedtuple`、`IntEnum`・`StrEnum`、`itertools.tee`・`functools.cached_property`。agentic-coding-notes の 3 つのコミット（6df110e・b2ec94d・393fd16）の push は許可を取ってから

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
