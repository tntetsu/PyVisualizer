# HAR-016: 画面の作業ブランチが変わると、ビルドと test:dom の比べる相手のビルドが落ちる（Cpp-HAR-038 の写し。台帳 XR-036）

- 日付: 2026-12-07
- 状態: 済み（このリポジトリ）
- 正: CppVisualizer の HAR-038 とその追記（コミット 8bf254a・aae21af）

## 起きたこと

画面の作業ブランチ（`../JSVisualizer-multilang`）で、JSInterpreter の Phase 5 の 5-2（JS の画面を新しいエンジンに置き換える。JSVisualizer の `a88ca48`）がコミットされた。JS の言語プロファイル `src/lang/javascript.js` が、エンジンのバンドルから `JSDebugger`・`ExecutionError` に加えて `describeValue`・`flowOf` も読み込むようになった。

このリポジトリの手元のビルドは、画面を作業ツリーのまま読む（`file:` の参照）。JS のエンジンは Python の画面に要らないので、`scripts/build.mjs` は代わりに何もしないもの（stub）を入れていて、そこが出す名前は `JSDebugger`・`ExecutionError` の 2 つだけだった。そのため `node scripts/build.mjs` が esbuild のエラーで落ちていた（2026-12-07 に確かめた）。stub に名前を足しても、`test:dom` は比べる相手（HEAD）を HEAD の `scripts/build.mjs` でビルドするので、比べる相手のビルドが同じ理由で落ちる。

CI は画面をタグで取るので、まだ起きていない。画面のタグを上げたときに同じことが起きる。

## 変えた仕組み

CppVisualizer の初めの直し方（stub に名前を手で足す）ではなく、追記の形（名前を集める）で写した。JSInterpreter の Phase 5 の 5-3 で、JS の言語プロファイルがエンジンから読む名前がまた増えても落ちないように。

- `scripts/build.mjs`：`engineStub(dir)` が、画面のソース（`node_modules/js-visualizer/src` の下の `.js`。入れ子のディレクトリも）が `interpreter.bundle.js` から import する名前を集め（`as` の別名は元の名前に）、すべて何もしない形で出す。大文字で始まる名前はクラス（`…Error` は `instanceof` で使うので `Error` を継ぐ）、ほかは `undefined` を返す関数。Python の画面は JS の言語プロファイルを使わないので、表示は変わらない
- `scripts/capture-dom.mjs`（`test:dom`）：比べる相手を比べる相手の `scripts/build.mjs` でビルドできないときだけ、今の `scripts/build.mjs` を写してビルドし直し、そのことを表示する。エンジン・言語プロファイル・サンプルは比べる相手のまま。ほかの撮影の道具（`capture-spike.mjs`・`capture-manual-screenshots.mjs`・`shot.mjs`）は今の `build.mjs` でビルドするので、直すところはない
- `tests/harness.test.js`：入れ子・`as`・ほかの import・`.js` でないファイルを置いた一時的なディレクトリで、出す名前がそろい、読み込めること
- わざと壊す確認（mutation）に 2 通り（`as` の別名を名前と読む・入れ子のディレクトリを見ない）

## 確かめ方

- `node scripts/build.mjs` が通る
- `npm run test:dom`：「比べる相手の scripts/build.mjs ではビルドできないので、今の scripts/build.mjs でビルドします」と出て、全サンプルの表示が同じ
