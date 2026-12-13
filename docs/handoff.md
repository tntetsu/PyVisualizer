# 引継ぎ

この文書には**今の状態だけ**を書く（次のセッションが、これだけを読んで始められるように）。応答を終える前に「0. 最新」を書き直す（Stop の hook `.claude/hooks/handoff-gate.py` が強制する）。セッションが変わったら、古い「0. 最新」は [handoff-history.md](handoff-history.md) の先頭へ移す。この文書に `## 0` の節は 1 つだけ、全体で 80 行まで（`tests/docs.test.js` が強制する）。

## 0. 最新（2026-12-13。heapq（0.1.5）・__iter__/__next__（0.1.6）・itertools・functools・typing（0.1.7）・名前付きタプル（0.1.8）を Release・公開。IntEnum・StrEnum（ADR-024）をコミット 97cd3de・push）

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

- **名前付きタプル（ADR-023）**：コミット 8aa6ea0（push 済み、CI 49113332471 成功）。**0.1.8**：コミット d70a227（CI 49114230699 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.8 、公開 run 49114409880 成功（Pages の lib/py-interpreter.js は手元の 0.1.8 と同じ。名前付きタプルと値の JSON の class・fields を確かめた）
- **比較表**（agentic-coding-notes の docs/feature-parity.md）の Python の 2 行を書き換えた（f6e5633。push していない。6df110e・b2ec94d・393fd16 も未 push）
- **IntEnum・StrEnum（ADR-024。利用者「IntEnum・StrEnum を進めてください」）**：コミット 97cd3de（push 済み、CI 49116120491 成功）
  - エンジン：classlib.js に IntEnum・StrEnum の基底（印 enumMixinBase、`__str__`・`__format__` は値）、値の検査（IntEnum は int() と同じ、StrEnum は文字列だけ）、StrEnum の auto() は名前の小文字。values.js の `mixinValue` で、truthy・pyEq・richCompare・pyCmp・iterate・contains・辞書のキーの入口で値に読み替え。interpreter.js：binop・単項・getItem・setItem。builtins.js：isinstance・数を受け取る組み込み関数（int・len・range など 13 個）・sum・hash・join・% 書式・format・属性（値の属性を引く）。messages-en に 1 つ
  - テスト：tests/cases に 3 本、ADR-024 例1〜3（入れる前のエンジンで 3 件とも失敗）、ADR-021 例7 を Flag に、わざと壊す確認（mutation）3 通り。`npm test` 803 件通過、compare-tracking 147 本すべて同じ
  - 文書：ADR-024（新規）、写し 6 つの印を ADR-024 に（README・manual の enum の行と「まだ使えないもの」）、library.md／en の扱えないものの例を Flag に、ADR-021 に「ADR-024 で入れた」
  - 重い確認 3 つは通った（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）57 通りすべて検出）。田中さん「コミットしてください」「push してください」

### 次にやること

1. **0.1.9**：コミット cdc2147（push 済み、CI 49117135304 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.9 （手元の配布物と同じ sha256。CLI で IntEnum・StrEnum が CPython と同じ出力）。compare-lib-release：0.1.8 との違いは新しい 3 本 × 日英の 6 件だけ。公開 run 49117410508 成功（Pages の lib/py-interpreter.js は手元の 0.1.9 と同じ sha256、IntEnum が動く）。この引継ぎの更新は文書だけなのでコミットしていない（HAR-008）。メモ：`class C(int, Enum)` は「まだ対応していません」ではなく `TypeError: bases must be classes`、`(5).bit_length()` は AttributeError（Release の本文にそう書いた）
2. **int・float のメソッド（ADR-025。田中さん「int のメソッドを進めてください」）**：builtins.js に INT_METHODS・FLOAT_METHODS（bit_length・bit_count・as_integer_ratio・is_integer・conjugate）と INT_PROPS・FLOAT_PROPS（real・imag・numerator・denominator）。引数を渡すと CPython と同じ TypeError。messages-en に 4 つ。tests/cases に 6 本、ADR-025 例1〜3（cdc2147 のエンジンで 3 件とも失敗）、わざと壊す確認（mutation）3 通り。写し 6 つの印を ADR-025 に、ADR-024 に「ADR-025 で入れた」。npm test 817 件通過。重い確認 3 つは通った（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、わざと壊す確認（mutation）35 通りすべて検出）。田中さん「流してコミットしてください」「push してください」でコミット 104c36b・push（CI 49123423858 成功）。**0.1.10**：コミット 4e054d6（push 済み、CI 49124264270 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.10 （手元の配布物と同じ sha256）、公開 run 49125904779 成功（Pages の lib/py-interpreter.js は 0.1.10 と同じ。int のメソッドが動く）
3. **functools.cached_property（ADR-026。田中さん「公開が済んだら functools.cached_property を進めてください」）**：functools.js に PyCachedProperty、builtins.js の getAttr でインスタンスの属性の後に見て、初めて引いたときだけ呼んで attrs に入れる（noteHeapWrite）。tests/cases に 3 本、ADR-026 例1・2（4e054d6 のエンジンで 2 件とも失敗）、わざと壊す確認（mutation）2 通り。写し 6 つの印を ADR-026 に、ADR-022・library.md／en の「ない」から外した。npm test 823 件通過、compare-tracking 156 本同じ。重い確認は通った（coverage:check 理由のない行 0。初めに知らせた functools.js の 2 行は、__doc__ の行を消し、属性がないときのテストを足した。test:dom 29 本・2059 件同じ、mutation 37 通り＋流し直しの 1 通り検出）。田中さん「流してコミットしてください」「push してください」でコミット・push。コミット ebf2fa1・push（CI 49162615126 成功）。**0.1.11**：コミット 5513f75（push 済み、CI 49163127093 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.11 （手元と同じ sha256）、公開 run 49163427212 成功（Pages の lib/py-interpreter.js は 0.1.11 と同じ）。気づいたこと（前から）：type(partial(f)).__name__ が functools.partial（CPython は partial）
4. **vars() とインスタンスの __dict__（ADR-027。田中さん「公開が済んだら vars() を進めてください」）**：values.js に instanceDict（インスタンスごとに 1 つの辞書。書き換えは dictSet・dictDelete・clearKeys の viewOf で attrs に書き戻す）と refreshInstanceDict（setAttr・delAttr・cached_property・dataclass の __init__ で呼ぶ）。前は obj.__dict__ が写しで、self.__dict__.update(...) が黙って何もしなかった。builtins.js に vars（引数なし・クラス・モジュール・列挙型のメンバーは「まだ対応していません」）。messages-en に 4 つ。tests/cases に 2 本、ADR-027 例1〜3（5513f75 のエンジンで 3 件とも失敗）、わざと壊す確認（mutation）2 通り足し、古くなった 2 通り（属性への代入の知らせ・cached_property）の壊す場所を直した。写し 6 つの印を ADR-027 に、library.md／en の扱えないものの行を直した。npm test 835 件通過、compare-tracking 158 本同じ。重い確認は通った（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、mutation 50 通りすべて検出）。田中さん「流してコミットしてください」「push してください」でコミット 6a96107・push（CI 49169174728 成功）。**0.1.12**：コミット aa2b9e4（push 済み、CI 49170880411 成功）、Release https://github.com/tntetsu/PyVisualizer/releases/tag/py-interpreter-v0.1.12 （手元と同じ sha256）、公開 run 49171067423 成功（Pages の lib/py-interpreter.js は 0.1.12 と同じ sha256）
5. **itertools.tee（ADR-028。田中さん「公開が済んだら itertools.tee を進めてください」）**：itertools.js に tee（共有の控え、いちばん遅いものより前を捨てる）。ついでに、組み込みの型の __name__ がモジュールの名前を付けたままだった（itertools.chain・functools.partial）のを、builtins.js の getAttr で最後の . より後にした（repr・エラーの文面は付けたまま）。cached_property の型の名前を functools.cached_property に戻した。messages-en に 1 つ。tests/cases に 3 本、ADR-028 例1〜3（aa2b9e4 のエンジンで 3 件とも失敗）、わざと壊す確認（mutation）3 通り。写し 6 つの印を ADR-028 に、ADR-022・ADR-026・library.md／en を直した。npm test 844 件通過、compare-tracking 161 本同じ。重い確認は通った（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、mutation 42 通りすべて検出）。田中さん「流してコミットしてください」でコミット 2f82085、「お願いします」で push 済み（CI 49174131712 成功）。**0.1.13**（田中さん「おねがいします」：版の書き換え・重い確認・コミット・push・CI の後に Release・公開まで）：版を 0.1.13 に、変更の記録に 0.1.13 の行。compare-lib-release：0.1.12 との違いは新しい 3 本 × 日英の 6 件と、cached_property の 3 本 × 日英の 6 件（型の名前が functools.cached_property に。値の JSON の type とエラーの文面。意図どおり）。重い確認は通った（coverage:check 理由のない行 0、test:dom 29 本・2059 件同じ、mutation 2 通り検出）。版の書き換えをコミット → push → CI → Release → 公開へ進める（結果は次の引継ぎの更新で書く）
6. 残りの候補：`class C(int, Enum)` を「まだ対応していません」にそろえる（今は TypeError: bases must be classes）。agentic-coding-notes の 4 つのコミット（6df110e・b2ec94d・393fd16・f6e5633）の push は許可を取ってから

### 利用者とのやり取りで決まっていること

- push・タグの push・公開（ワークフローの手動の実行）は、その回ごとに利用者の確認を取る
- 説明では `mutation:check` を「わざと壊す確認（mutation）」と両方書く
- ハーネスは学期中は CppVisualizer の写し。共有の置き場は学期後に agentic-coding-notes に作る（台帳 XR-009）
- agentic-coding-notes でコミットするときは、自分が変えたファイルだけを名指しする（hook が強制する）
- 重い確認（mutation:check・coverage:check・test:dom）は、ほかのリポジトリと並べないよう、流す前に利用者に声をかける（2026-12-07）
