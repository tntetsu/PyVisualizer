# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-13。heapq（0.1.5）・__iter__/__next__（0.1.6）を Release・公開。itertools・functools・typing（ADR-022）を 0.1.7 で Release・公開。名前付きタプル（ADR-023）をコミット 8aa6ea0・push）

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

- **itertools・functools・typing（ADR-022）**：コミット f4d14fe（push 済み、CI 49108587106 成功）。重い確認 3 つは通った（npm test 768 件、test:dom 29 本・2059 件同じ）
- **0.1.7**：コミット 4866178（push 済み、CI 49109411391 成功。0.1.6 との違いは新しい 9 本と error_import_unknown（モジュールの一覧）だけ）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.7 、公開 run 49110024288 成功（Pages の lib/py-interpreter.js は 0.1.7。手元の配布物と同じバイト列で、functools・itertools・typing が動くことを確かめた）

- **名前付きタプル（ADR-023。利用者「NamedTuple・collections.namedtuple を進めてください」）**：コミット 8aa6ea0（push 済み、CI 49113332471 成功）
  - エンジン：`src/engine/lib/namedtuple.js`（新規。値は tuple にクラスの印 `pyCls`、クラスは PyClass に印 `namedTuple`、mro は (P, tuple, object)）。values.js：型の名前・repr（クラスの `__repr__`・`__str__` も）・写しで pyCls を保つ。builtins.js：属性（フィールド → クラス → tuple のメソッド）・代入の誤り・isinstance・type()・hash・クラスの `__bases__`。interpreter.js：`instantiate`、`class P(NamedTuple):`（型注釈の名前がフィールド）。collections に namedtuple。python.js：メモリのビューはクラスの名前とフィールドの名前。to-json.js：`type: "tuple"` に `class`・`fields`（ライブラリの値の JSON に足す形。Release の版の上げ方を田中さんに尋ねる）。messages-en に訳
  - テスト：tests/cases に 5 本（semantics_namedtuple と error_ 4 本）、ADR-023 例1〜3（入れる前のエンジンで 3 件とも失敗）、英語の文面を CPython と比べるテスト、value-model 2 件、library の JSON、わざと壊す確認（mutation）3 通り。`npm test` 795 件通過、compare-tracking 144 本すべて同じ
  - 文書：ADR-023（新規）、写し 6 つを読んで印を ADR-023 に、library.md／en（扱えないものの行を外し、JSON の表に足す）、ADR-022 に「ADR-023 で入れた」
  - 重い確認 3 つは通った（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）62 通りすべて検出）。田中さん「コミットしてください」「push してください」

### 次にやること

1. Release 0.1.8 の途中（利用者「Release 0.1.8 を作って公開してください」）：compare-lib-release は 0.1.7 との違いが新しい 5 本だけ。版を 8 ファイルで 0.1.8 に、library.md/en に変更の記録（コミットしていない）。確認 4 つを流している → コミット・push・CI・build-lib --release・gh release create・公開の run・公開物の確かめ
2. 残りの候補：`IntEnum`・`StrEnum`、`itertools.tee`・`functools.cached_property`。agentic-coding-notes の 3 つのコミット（6df110e・b2ec94d・393fd16）の push は許可を取ってから

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
