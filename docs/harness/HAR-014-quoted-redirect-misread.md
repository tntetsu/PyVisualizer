# HAR-014: 運用中のリポジトリを守る hook が、引用符の中の > ・ ; ・ | をリダイレクト・区切りと読む（Cpp-HAR-035 の写し。台帳 XR-023）

- 日付: 2026-12-05
- 状態: 済み（このリポジトリ）

## 起きたこと

GoVisualizer のループの回で、`node -e "…filter(c=>/^(maybe|run|runN):/.test(c))…"` を、`protect-production.py` が「このリポジトリの外（`/^(maybe`）への書き込み」と読んで止めた（GoVisualizer の HAR-010）。引用符の中でも `&&`・`||`・`;`・`|`・改行で区切り、引用符の中の `>`（アロー関数の `=>`）をリダイレクトと読んでいた。このリポジトリの hook も同じ書き方の写しだった（起きてはいない）。CppVisualizer が正に戻した（Cpp-HAR-035）。

## 変えた仕組み

- `.claude/hooks/protect-production.py`：`mask_quotes(s)`（引用符の中の文字を `_` にした同じ長さの文字列）と `split_segments(command)`（伏せた文字列で区切りの位置を探し、元の文字列を切る）。リダイレクトは伏せた文字列で探し、書き込み先は元の文字列から取って引用符を外す（`> "../x/a b.txt"` も止める）
- `tests/harness.test.js`：引用符の中の `>`・`;`・`|` を通す 5 例と、引用符で囲んだ書き込み先を止める 2 例
- わざと壊す確認に 2 通り（引用符の中を伏せない・区切りを元の文字列で探す）。heredoc の壊し方の壊す場所を `split_segments(strip_heredocs(command))` に直した

## 確かめ方

- `node --test tests/harness.test.js`、`npm run mutation:check -- 引用符`
