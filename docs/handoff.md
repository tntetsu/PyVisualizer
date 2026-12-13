# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-13。XR-048 の __iter__/__next__ を 88d52f1 で push（CI 成功）。py-interpreter 0.1.6 の Release・公開の途中）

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

- **済み（利用者「Release 0.1.5 を作って公開してください」）**：版を上げるコミット 975ba21（push 済み、CI 49077288504 成功。compare-lib-release で 0.1.4 との違いは 8 本 × 日英の 16 件だけ。output_sort_objects は reverse=True の __lt__ の呼ばれ方で止まる所 54 → 57、出力は同じ）。**Release** https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.5（975ba21 から）、**公開** run 49077436019 成功（Pages の lib/ は 0.1.0〜0.1.5、py-interpreter.js は 0.1.5。公開の 0.1.5 で heapq と sorted の reverse=True が CPython と同じに動くことを確かめた）
- 台帳 XR-049 の Py の分を済みと書き足し、feature-parity の Py の行を ✓ に（利用者「台帳 XR-049 を済みにしてコミットしてください」。agentic-coding-notes b2ec94d、push していない。6df110e も未 push）。XR-049 は C++ の分（queue・stack・priority_queue・set）が残るので status は open のまま
- この引継ぎの更新は文書だけなので、コミット・push せず次の作業と一緒に出す（HAR-008）

- **済み（利用者「XR-048 の __iter__/__next__ を進めてください」→「コミットしてください」「push してください」でコミット 88d52f1・push 済み、CI 49079216624 成功）**：
  - エンジン：values.js の `iterate` に自作のクラスの道（`__iter__` は反復を始める時にすぐ呼ぶ。`__iter__` がなく `__getitem__` があれば添字 0 から IndexError まで）、`isIterator`・`checkIterResult`・`instanceNext`。builtins.js の `iter`・`next`（既定値つき）。messages-en.js に `iter() returned non-iterator of type` の文型
  - テスト：tests/cases に 5 本（semantics_iter_protocol・error_iter_returns_list・error_next_not_iterator・error_next_stopiteration・error_custom_not_iterable。出力・英語の文面・変数の状態まで CPython と同じ）、adr-examples に「ADR-006 例6・7（追記）」（足す前のコードで 2 件とも失敗することを確かめた）、わざと壊す確認（mutation）の表に 3 通り
  - 文書：ADR-006 に追記、README 日英・manual 日英のクラスの行に `__iter__`・`__next__`、development-plan の公開後の表
  - `npm test` 720 件通過、compare-tracking 130 本すべて同じ。重い確認 3 つ：coverage:check 通過、test:dom 29 本・2059 件すべて同じ、わざと壊す確認（mutation）36 通りすべて検出
  - 見つけたこと（前からある、今回とは関係ない）：`for v in xs:` の後に同じ名前の内包表記 `[v * 2 for v in ys]` があると、変数の状態の変化の列が CPython 3.12 と食い違う（CPython 3.12 は内包表記をその場に展開するので、その影響と思われる）。ADR-006 の追記に書いた
- 前の作業（このセッション）：heapq を 77551ad、0.1.5 を 975ba21（どちらも push 済み、CI 成功）、Release py-interpreter-v0.1.5、公開 run 49077436019 成功。台帳 XR-049 の Py の分を agentic-coding-notes b2ec94d（push していない。6df110e も未 push。XR-049 は C++ が残るので open）

### 次にやること

- **作業中（利用者「Release 0.1.6 を作って公開してください」）**：版を上げる変更（version.js・py-interpreter.js・example.html・README 日英・library.md／en の URL と変更の記録の 0.1.6 の行）をした。コミットしていない。compare-lib-release で 0.1.5 との違いは今回足した 3 本 × 日英の 6 件だけ（全 260 件）。npm test 720 件通過、coverage:check 通過、test:dom 29 本・2059 件すべて同じ、わざと壊す確認（mutation）の src/lib の 2 通りも検出
1. 通ったらコミット（chore: py-interpreter を 0.1.6 に）→ push → CI → `node scripts/build-lib.mjs --release` → `gh release create py-interpreter-v0.1.6`（0.1.5 と同じ形）→ 公開（deploy.yml の workflow_dispatch）→ 公開の lib/ に 0.1.6 があり `__iter__`/`__next__` が動くことを確かめる
2. 台帳 XR-048 の Py の分（feature-parity.md）は、確認を取ってから（XR-048 は C++ が残るので open のまま）
3. 残りの候補：`typing`・`itertools`・`functools`、`IntEnum`・`StrEnum`

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
