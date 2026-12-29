# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-29。JS のエンジンのタグ multilang-lezer-2026.12.29。その前は ADR-052）

### 今の状態

- **画面のテスト・撮影の一時ファイル `web/samples/_shot-<pid>-<n>.json` が残るのを直した（8e57363。push 済み。公開はしていない）**（12-29、田中さん「_shot の一時ファイルが残るのを直してください」）
  - 直したもの：`scripts/lib/py-page.mjs`（`close()` とプロセスの終わりに消す）、`scripts/build.mjs`（置いたプロセスがもう動いていない分を、ビルドの始めに消す。強制終了で残った分が公開の成果物に載らないように）、`tests/ui-deep-recursion.test.js` にテスト 1 つ
  - 確かめたこと：足したテストは、直す前のスクリプトで失敗し、直した後は通る。手元の `web/samples` に残っていた 251 個は消えた
  - 重い確認（田中さん「重い確認を流してコミットしてください」）：coverage:check 理由のない行 0（15421/15431）、test:dom 31 本・2201 件同じ、わざと壊す確認（mutation）変わった 2 通り検出、test:alone 通過。流した後の `_shot-*.json` は 0 個
  - 同じコミットで、CppVisualizer に増えた HAR-044 を読んで印を上げた（`coverage:check` の「理由のない行」の読み方の決まりだけを docs/harness/README.md に写した）
  - 兄弟も調べて、台帳 XR-077 に載せた（12-30、田中さん「push して、兄弟も確かめて台帳に載せてください」）：4 つとも手元に残る。公開の成果物に載っていたのは Python と Java（1 個ずつ）。Python の公開中の 1 個は次の公開で消える
  - 台帳も push 済み（agentic-coding-notes 14ef55c）。このリポジトリの分は終わり。コミットしていない変更はない（引継ぎだけのコミットは、次の作業のコミットと一緒に push する。HAR-008）。JavaVisualizer・CppVisualizer・GoVisualizer のセッションに直しを依頼した（12-30、田中さんの指示。返事待ち。RsVisualizer は動いているセッションがなく、まだ依頼していない。台帳の行はそちらが書く）

- **JS のエンジンのタグを `multilang-lezer-2026.12.29`（d7512db）に上げてコミットした（951a5ad。push 済み、CI 52545217255 成功（依頼元のセッションが田中さんの許可で push した）。公開はしていない）**（12-29、JSInterpreter の feature/js-lezer のセッションの依頼。CLAUDE.md の「タグを上げる依頼」の範囲。台帳 XR-037・XR-073）
  - 変えたもの：`deploy.yml` の `INTERP_LEZER_REF`（`.12.27` → `.12.29`）と CLAUDE.md のタグの一覧。共通コア `.12.15`・画面 `multilang-2026.12.12` は変えていない
  - 確かめたこと：4 つのタグだけのきれいな環境で CI と同じ手順（エンジンの `npm ci` → 画面の `npm ci`・`build:interp` → `coverage:check`（理由のない行 0。15421/15431）→ ビルド）が通る。エンジンの新旧（8e60ac0・d7512db）で Python のサイトの 75 ファイルがすべて同じ（Python のサイトは JS のエンジンの代わりを使うので、画面は変わらない。test:dom は流し直していない）。手元は `tests/harness.test.js` 40 件・`npm run doctor`・わざと壊す確認（mutation。変わった 2 通りを検出）
  - 依頼に書かれた JS の振る舞いの変化を、新旧のタグのエンジン（`scripts/run.mjs`）で比べた：`{ }` のアロー関数の次の行の `[`・`(`・テンプレートは、旧は TypeError、新は文を分けて動く（本物の Node と同じ出力）。同じ行の `x => { }(1)`・`x => { }[0]` は、旧は黙って通り、新は `Unexpected token '('`・`'['`。`**`・`&&` の文面は字句の全体になった。function の式・名前・`x => y` の次の行の `(` は新旧とも続けて読む
  - **依頼と違った所（依頼元に返した）**：`...` の Unexpected token は、値の後に続く形（`[1 ...b]`・`[x ...b]`・`1 ...b`）では新しいタグでも `'.'` のままで、印も Node より 1 字右。`const a = ...b`・`1 + ...b` は `'...'` に直っている（初めの報告で「5 つの形とも `'.'` のまま」と書いたのは誤り。12-30 に新旧のタグで実行し直して確かめ、依頼元に訂正を送った）。JS のエンジンの側のことで、Python には関係しない
  - 台帳 XR-037 に 1 行（agentic-coding-notes 1364c8b）
  - 台帳 1364c8b も push 済み。この件は終わり

- **自作のクラスの特殊メソッド（`__del__`・`__getattribute__` 以外）と `str.translate` などに対応した（版 0.1.26）**（12-29、田中さん「特殊メソッドと str.translate などの対応を進めてください」）
  - 作ったもの：`src/engine/special.js`、`super().__init__()`、`str.upper` のように型から取り出したメソッド、`tests/messages/`（例外の文面をまとめて CPython と比べる）、ADR-052 例1〜7、わざと壊す確認（mutation）の表
  - 確かめたこと：軽いテストは全種類通過（題材 4 本の出力と `tests/messages/` の文面は CPython と同じ）。ADR-052 の例は直す前の 7aa0a7f で 7 つとも失敗。書き込みの追跡のあり・なしは関係する題材 5 本で同じ
  - 重い確認（12-29、田中さん「重い確認を流してください」）：coverage:check 理由のない行 0（15421/15431）、test:dom 31 本・2201 件同じ。わざと壊す確認（mutation）は 115 通り中 2 通りを見逃した（`__new__` が別のクラスの物を返す・`__set__` のあるディスクリプター。題材が足りなかった）ので、`semantics_special_attributes.py` に例を足した
  - 流し直し：わざと壊す確認（mutation）は残りの 2 通りも検出、coverage:check 理由のない行 0（15421/15431）、test:alone 通過（コミットの印は 3 つとも今のソースと合う）
  - compare-lib-release（0.1.25 と 528 件）：違いは 12 件で、すべて意図どおり（新しい題材 4 本と、`dir(math)` に増えた名前、`|=` のエラーの文面。どれも日英で 2 件ずつ）
  - compare-tracking：264 本・237154 イベントがすべて同じ（約 20 分かかった）
  - 済み（12-29、田中さんの許可）：62578c0 を push（CI 52407155108 成功）、台帳 XR-074 に追加の対応（agentic-coding-notes ee80428、push 済み。Java・C++ がまだなので open のまま）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.26 、公開 run 52407443665 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.26.js は手元の配布物と同じ sha256）
  - **次にやること**：頼まれている作業はない。候補は下の「直していないもの」と、compare-tracking を分けて同時に流して速くすること（今は 1 本で約 20 分）
  - 見つけたが直していないもの：`raise` した例外の自作の `__str__` が CPython より 1 回多く呼ばれる。`math.prod()` の引数なしの文面（at least／exactly）。関数の属性（`f.count = 0`）・`f.__doc__` はまだ対応していない

- **台帳 XR-074 の Python の分を作ってコミットした（版 0.1.25）**（12-29、田中さんの依頼）
  - 作ったもの：`src/engine/unsupported.js`・`known-names.js`（`tests/tools/known_names.py` が作る）、まだ対応していない構文を `NotImplemented` に、まだ呼ばない特殊メソッドを知らせる。ADR-051 例1〜8、`tests/cases/semantics_inplace_ops.py`・`semantics_percent_int.py`、わざと壊す確認（mutation）の表に 8 通り、文書
  - 依頼にない直し（調べていて見つけた、エラーなしで違う答え）：複合代入がその場で書き換わらない、辞書の `|`・`Counter` の `&`・`|`、`%#x`・`%.3d`、文字列の中の `#` と行継続、`s = 'abc` を見逃す
  - 確かめたこと：ADR-051 の例は直す前の 329a280 で 8 つとも失敗。標準ライブラリ 498 ファイルで、正しいコードを書き間違いと言うものは 6 → 0 件
  - 重い確認（田中さん「重い確認を流してください」）：test:dom 31 本・2201 件同じ、わざと壊す確認（mutation）92 通りすべて検出。coverage:check 理由のない行 0（15085/15095。1 回目の 2 行はテストを足して埋めた）、test:alone 通過
  - compare-lib-release（0.1.24 と 520 件）：違いは 8 件で、すべて意図どおり（import できないモジュールの文面、`functools.cached_property` の属性の誤りに付いた補足、新しい題材 2 本）
  - 済み（12-29、田中さんの許可）：7aa0a7f を push（CI 52396040897 成功）、台帳 XR-074 に Python の済み（agentic-coding-notes 702560c、push 済み。Java・C++ がまだなので open のまま）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.25 、公開 run 52396347157 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.25.js は手元の配布物と同じ sha256）
  - コミットしていない変更：この引継ぎだけ（HAR-008。次の作業のコミットと一緒に出す）。このリポジトリの分は終わり
  - 次に対応する候補（田中さんに聞く）：`__getattr__`・`__iadd__`・`__int__`・`__index__`・`__new__`・`__setattr__`・`__reversed__`、`str.translate`・`dict.fromkeys`・`math.prod` など、開発で使うもの

- **台帳 XR-068 の全部と XR-075 の PyVisualizer の分を直してコミットした（版 0.1.24）**（12-28、田中さんの依頼）。push・Release・公開まで済み
  - 直したもの：引数の決まりの表 `src/engine/signatures.js` と、呼ぶ 1 か所での照合（ADR-049）、`src/engine/text.js`（split・rsplit・find など）、大きな整数の `pow`・`round`・`range`・`enumerate`・`math.log`・小数との比較・辞書のキー、`90.` の小数、関数ごとに違う字下げ、`__call__`（ADR-050）
  - 依頼にない直し：大きな整数の `round`・`range`・比較などは、`pow` と同じ「エラーなしで違う答え」を探して見つけたもの。小数にできない大きな整数の計算は `inf` から `OverflowError` に
  - 確かめたこと：引数の探査 1,380 通りで、黙って捨てる所はない（残りは同じ種類のエラーの文面の違い）。大きな整数の式 110 個が CPython と同じ。テストは種類ごとに分けて流してすべて通過。ADR の例は `e161c82` のコードで失敗することを確かめた（ADR-050 例3・4 は守り）
  - 重い確認（すべて通過）：coverage:check 理由のない行 0（14762/14772。1 回目の 14 行は題材の追加で埋めた）、test:dom 31 本・2201 件同じ、わざと壊す確認（mutation）変わった 119 通り検出（見逃した「インスタンスの属性の `__call__` も呼ぶ」は題材を強めて検出）、test:alone 通過
  - 済み（12-29）：329a280 を push（CI 52321477291 成功）、台帳 XR-068 を done・XR-075 の PyVisualizer の行にチェック（agentic-coding-notes 3be91d0、push 済み）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.24 、公開 run 52323111728 成功（Pages の lib/py-interpreter.js と py-interpreter-0.1.24.js は手元の配布物と同じ sha256）
  - compare-lib-release（0.1.23 と 516 件）：前からある題材の違いは、引数の数の誤りの文面だけ（日本語 3 件と、`abs()` の英語が CPython と同じ「exactly one argument」に）
  - 呼び出しの木の件を台帳 XR-076 に足した（田中さんの依頼、12-29。agentic-coding-notes ecd5b60、push 済み）
  - ADR-050 に台帳の番号を書き足した 1 行は、XR-074 のコミットと一緒に出す
  - 見つけたが直していないもの：呼び出しの木で、`sorted` の key など組み込み関数から続けて呼ばれた呼び出しが 1 つの箱にまとまり、戻り値に `sorted` の結果が出る（普通の関数でも前から同じ。画面は JSVisualizer と共有。台帳 XR-076 に載せた）。`re` の引数の誤りの文面が CPython と違う。`math.prod`・`lcm`・`dist` がない
- **深い再帰の画面のテストを単独で流す形にした（HAR-020。Cpp-HAR-043 の写し、台帳 XR-066。e161c82。push 済み、CI 52248744166 成功。公開はしていない）**（12-28、田中さん「xrをお願い」）：`scripts/lib/alone-tests.mjs`・`scripts/test.mjs`、`--defer-alone`、`npm run test:alone`、途中の印 `coverage-part`、ハーネスのテスト、わざと壊す確認（mutation）の表に 3 通り、CLAUDE.md・ハーネスの README
  - 確かめたこと（新しい形で同時に流した）：coverage:check 理由のない行 0、test:dom 31 本・2201 件同じ、わざと壊す確認（mutation）変わった 43 通り検出、続けて test:alone 通過。npm test 1185 本＋単独 1 本
  - 台帳 XR-066 の PyVisualizer の行は「済み」（agentic-coding-notes 66349a2 と、CI の結果を書いたコミット）。JavaVisualizer がまだなので open のまま。このリポジトリの分は終わり。この引継ぎの更新は文書だけ（HAR-008。次の作業のコミットと一緒に出す）
- **JS のエンジンのタグを `multilang-lezer-2026.12.27`（8e60ac0）に上げた（dc2db72。push 済み、CI 52124250993 成功。公開はしていない）**（12-27、JSInterpreter の feature/js-lezer のセッションの依頼。CLAUDE.md の「タグを上げる依頼」の範囲。台帳 XR-037・XR-063）：共通コア `.12.15`・画面 `multilang-2026.12.12` は変えていない（依頼の画面 `.12.15` は依頼文の誤り。そのままでよい）。台帳 XR-037 に 1 行（agentic-coding-notes 89923e1、push 済み）。この件は終わり
  - 確かめたこと：4 つのタグだけの環境で CI と同じ手順でビルドし、エンジンの新旧で Python のサイト（75 ファイル）が 1 バイトも違わない（なので test:dom は流し直していない）。JS の then・catch の this は、旧は反応の記録、新は Node と同じ（globalThis、strict は undefined）。タグだけの環境の coverage:check は理由のない行 0（14146/14156）

### 次にやること

1. 頼まれている作業はない（JS のエンジンのタグ上げと、`_shot-*.json` の直しは終わり）
2. 次の候補：学期後に XR-001（作業ブランチのマージ）・XR-009（ハーネスの共有の置き場）・Phase 6。わざと壊す確認（mutation）の全部の通りは最後が 2026-12-07（流すかは田中さんに聞く）

### 利用者とのやり取りで決まっていること

- 使う場面が限られるもの（複素数・@ 演算子・bytes・except*・型引数・type 文・ABCMeta 以外の metaclass・Flag・eval/exec・ascii など）は、今は実装しない。ファイルの読み書き（open）は、ほかの言語と一緒に検討する（2026-12-14、田中さん）
- 開発でよく・ときどき使うものの残り（`import os.path`・`os`、async ジェネレーター・async の内包表記・aiter／anext、dataclass の kw_only・slots と field の kw_only・metadata、functools.partialmethod、vars() のクラス・モジュール、dir() の関数）は今は扱わず「まだ対応していません」の扱い（2026-12-14、田中さん。ADR-044）。decimal・fractions・textwrap も今は扱わない
- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
