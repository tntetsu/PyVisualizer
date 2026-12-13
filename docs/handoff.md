# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-13。heapq（ADR-013 の追記）を 77551ad で push（CI 49076604694 成功）。py-interpreter 0.1.5 の Release・公開の途中）

### 今の状態

- **前のセッションまで**：ADR-021（enum・dataclasses・abc）をコミット 5ca2103・版 1a5df1d（push 済み）、Release py-interpreter-v0.1.4・公開 run 49074541367 成功。台帳 XR-052 を済みに（agentic-coding-notes 6df110e。push していない）
- **済み（利用者「heapq を進めてください」→「コミットしてください」でコミット 77551ad。利用者「push してください」で push 済み、CI 49076604694 成功）**：
  - エンジン：`src/engine/lib/heapq.js`（新規。heappush・heappop・heapify・heapreplace・heappushpop・nlargest・nsmallest・merge）、modules.js・messages-en.js。builtins.js の sortItems で `reverse=True` を安定に（同じ値は元の順）。このセッションで merge の `reverse` を真偽の判定に（`reverse=1` も効く。CPython と同じ）
  - テスト：tests/cases の 4 本（semantics_heapq・semantics_sort_reverse_stable・error_heapq_empty・error_heapq_not_list）、adr-examples に「ADR-013 例7・8（追記）」（直す前のコードで 2 件とも失敗することを確かめた）とモジュールの一覧
  - 文書：ADR-013 に追記（例7・8、決定、結果）、README 日英・manual 日英のモジュールの行に heapq、library.md／en を「13 個」に、development-plan の公開後の表に追記。docs・manual のテストは通過
  - わざと壊す確認（mutation）の表に 3 通り（siftup の子の選び方・heappushpop の比べる向き・sortItems の reverse）
  - `npm test` 709 件通過、`compare-tracking` 123 本すべて同じ
  - 重い確認 3 つ（利用者「3つとも流してください」）：test:dom は 29 本・2059 件すべて同じ、わざと壊す確認（mutation）は 31 通りすべて検出、coverage:check は heapq の引数の数の誤りの 2 行が抜けていたので tests/cases に 2 本（error_heapq_pop_no_args・error_heapq_push_arity。英語の文面まで CPython と同じ）を足して通過（印は 3 つとも今のソースに合う）
  - parse.js のデコレーターの守りの行（`else unsupported(…デコレーター…)`）を tests/coverage-allowlist.json に登録し直した。5ca2103 で「古い登録」と出て外したが、測り方のぶれ（回によって通った・通っていないが入れ替わる）で、どのテストも届かないことを確かめた
  - ADR-013 の追記の「結果」の例外で終わるテストケースを 4 本に直した。push・Release・公開はしていない

### 次にやること

- **作業中（利用者「Release 0.1.5 を作って公開してください」）**：版を上げる変更（version.js・py-interpreter.js・example.html・README 日英・library.md／en の URL と変更の記録の 0.1.5 の行）をした。コミットしていない。compare-lib-release で 0.1.4 との違いは 8 本 × 日英の 16 件（heapq の 6 本・error_import_unknown の一覧・output_sort_objects（reverse=True の __lt__ の呼ばれ方で止まる所 54 → 57、出力は同じ）・semantics_sort_reverse_stable）。npm test 711 件通過、coverage:check 通過、test:dom 29 本・2059 件すべて同じ
1. 通ったらコミット（chore: py-interpreter を 0.1.5 に）→ push → CI → `node scripts/build-lib.mjs --release` → Release py-interpreter-v0.1.5（gh release create。0.1.4 と同じ形）→ 公開（deploy.yml の workflow_dispatch）→ 公開の lib/ に 0.1.5 があり heapq が動くことを確かめる
2. 台帳 XR-049 の Py の分（feature-parity.md）は、確認を取ってから
3. 残りの候補：XR-048 の `__iter__`/`__next__`、`typing`・`itertools`・`functools`、`IntEnum`・`StrEnum`

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
