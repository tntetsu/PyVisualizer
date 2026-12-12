# 多言語化の計画（各リポジトリの計画書の出発点）（初版 2026-11-25）

PyVisualizer（Python 版）を作った経験をもとに、Java・C・C++・Go・TypeScript への展開と、JS 版のパーサーの Lezer 化を計画する。この文書は、各リポジトリの開発計画書（`docs/development-plan.md`）を書くときの出発点にする。各リポジトリの計画書を作ったら、この文書からはその計画書へリンクする。

## 1. 結論（2026-11-25 の方針）

| 対象 | 置き場所 | 進め方 |
|---|---|---|
| Java | 新しいリポジトリ **JavaVisualizer** | 評価器を新しく書く。PyVisualizer と同じ構成 |
| C と C++ | 新しいリポジトリ **CppVisualizer**（C 版も含む） | 評価器を 1 つ書き、言語プロファイルを C と C++ の 2 つにする。**C を先に作り、C++ はその上に足す**。C 版のサイトは `…/CppVisualizer/c/`、C++ 版は `…/CppVisualizer/`（ツールの名前は CVisualizer・CppVisualizer） |
| Go | 新しいリポジトリ **GoVisualizer**（2026-11-26 追加） | 評価器を新しく書く。PyVisualizer と同じ構成。ポインタ・構造体の見せ方は CppVisualizer の画面の作業を使う |
| TypeScript | **JSInterpreter**（JS の仲間） | JS の評価器を使い、型は読み飛ばす。JS の Lezer 化の上に足す |
| JS の Lezer 化 | **JSInterpreter** | 手書きのパーサーを Lezer（`@lezer/javascript`）に置き換える。授業で使っているので、作業ブランチで進めて学期後にマージ |
| 共通の土台（共通コア・画面） | 今は JSInterpreter・JSVisualizer の作業ブランチ | 各言語は**タグかコミットで固定して参照**する。学期後に独立させる（3 節） |

**名前の規則**（2026-11-25 決定）：ツールの名前は、その言語のファイルの拡張子にそろえる。JSVisualizer（`.js`）・PyVisualizer（`.py`）・TSVisualizer（`.ts`）・CVisualizer（`.c`）・CppVisualizer（`.cpp`）・JavaVisualizer（`.java`）・GoVisualizer（`.go`）。`Jv`・`Jav` のような広く使われていない略は使わない（言語が分かりにくく、つづりを推測しにくく、検索しにくい）。

C と C++ を 1 つにする理由：

- Lezer に C 専用の文法はなく、C++ の文法（`@lezer/cpp`）で C もほぼ読める（CodeMirror も C を C++ の文法で扱う）
- いちばん大きな部分であるメモリのモデル（アドレス・ポインタ・配列・構造体・`malloc`/`free`）と、その見せ方（ポインタの矢印・スタックとヒープ）が共通
- C++ で増えるもの（クラス・参照・`new`/`delete`・`std::string`・`std::vector`・`cout`/`cin`・多重定義）は、C の土台の上に足せる
- 違いは細部（C の `void *` の暗黙の変換、C では変数名にできる `new`・`class` など）なので、言語プロファイルで切り替える（`gcc` と `g++` の関係と同じ）

TypeScript を JS の仲間にする理由：実行時の意味は JS と同じで、型を取り除けば JS の評価器で動く。`@lezer/javascript` は TypeScript の dialect（`ts`）を持つので、JS を Lezer にすれば TypeScript は「型を読み飛ばす」小さな追加になる。

## 2. 今の構成（2026-11-25）

```
JSInterpreter（main）           JS のインタプリタ。授業の JS 版が使う
JSInterpreter-core              ↑ の作業ブランチ feature/interp-core（共通コア js-interpreter/core）
JSVisualizer（main）            JS 版のサイト。授業（BhvVisualizer の iframe）で使う
JSVisualizer-multilang          ↑ の作業ブランチ feature/multilang（言語プロファイル。画面を言語で共有）
PyVisualizer                    Python のエンジン＋言語プロファイル＋サイト
```

PyVisualizer は、土台を兄弟ディレクトリ（`file:../JSInterpreter-core`・`file:../JSVisualizer-multilang`）で参照し、CI では作業ブランチの最新を clone してビルドしている。

## 3. 共通の土台の扱い

### 3.1 今すぐ：参照を固定する

言語が増えると、作業ブランチに push しただけで、すべての言語のサイトが次のデプロイで変わる（あるいはビルドが壊れる）。また、各言語の CI が兄弟リポジトリを 3 つずつ clone することになる。そこで、

- 作業ブランチに、区切りのよいところでタグを付ける（例：`multilang-2026.11.25`）
- 各言語のリポジトリは、CI でそのタグ（またはコミット）を clone する。土台を変えたら、各言語が自分の都合で参照を上げる
- 手元の開発は、今までどおり worktree（`file:` 参照）でよい

PyVisualizer の CI（`.github/workflows/deploy.yml`）も、ブランチの最新からタグの参照に変える。

**済み（2026-11-25）**：JSInterpreter に `multilang-core-2026.11.25`（`feature/interp-core`）・`multilang-master-2026.11.25`（master。JS のエンジンの bundle を作る）、JSVisualizer に `multilang-2026.11.25`（`feature/multilang`）を付け、PyVisualizer の CI はワークフローの `env` でこれらを参照する。master にもタグを付けたのは、学期中に授業用の修正が master に入っても、各言語のビルドが変わらないようにするため。

**参照を上げた（2026-11-25）**：JSInterpreter の ADR-017（トレースのイベントの値を、その時点の値として記録する。式評価・置換のビューで、配列があとの状態で表示される不具合の修正）を、`multilang-core-2026.11.25.2`・`multilang-master-2026.11.25.2` として付け、PyVisualizer の CI の参照を上げた。

### 3.2 学期後：土台を独立させる

JSInterpreter・JSVisualizer の作業ブランチを main にマージするとき（2027 年 2 月以降）に、どちらかに決める。

- **案 A**：共通コアと画面を 1 つのリポジトリ（例：`ExecVisualizer`）にまとめ、パッケージ（GitHub Packages か npm）として公開する。JSVisualizer も含め、各言語はバージョンを指定して使う
- **案 B**：JSVisualizer を「画面と JS 版」の本拠地のまま残し、画面をパッケージとして公開する。共通コアは JSInterpreter から公開する

どちらでも、BhvVisualizer が埋め込んでいる JSVisualizer の公開 URL は変えない。

### 3.3 画面（JSVisualizer）に足すもの

言語ごとに必要になる画面の機能は、JSVisualizer の作業ブランチ `feature/multilang` に足す（JS 版の画面が変わらないことを `scripts/capture-js-dom.mjs` で確かめる）。

| 言語 | 画面に要るもの（見込み） |
|---|---|
| Java | 型の付いた変数の表示（`int x = 3`）、配列の既定値（`0`・`null`）、`null` の表示 |
| C・C++ | アドレスとポインタの値（`0x7ffd…` の代わりに、図の上の矢印と短い番号）、スタックのフレームとヒープの区別、未初期化の値の表示、構造体の表示 |
| Go | 型の付いた変数とゼロ値（Java と共通）、ポインタの矢印と構造体（C と共通。アドレスの演算はない）、スライスと、その元になる配列（`len`・`cap`・共有）の表示、ゴルーチンごとのスタックとチャネル（Phase 5。4.4 節） |
| TypeScript | なし（JS と同じ）。型注釈はコード表示の色分けだけ |

## 4. 各リポジトリの計画の出発点

各リポジトリは、PyVisualizer と同じ段階（Phase 0〜5）で進める。

| Phase | 内容（PyVisualizer での例） |
|---|---|
| 0. スパイク | Lezer → AST の変換と小さな評価器を作り、画面に載せて全ビューを確認する。共通の契約（TraceEvent・ESTree 名の AST・言語プロファイル）で進めてよいかを判断する |
| 1. 土台の調整 | 共通コア・画面に足りないものを作業ブランチに足す |
| 2. エンジンの MVP | 入門の範囲を実装し、正解の処理系との比較テスト（出力・例外・変数の状態の変化）を作る |
| 3. 言語プロファイル | 値の見せ方・色分け・実行トレースの行など |
| 4. アプリ | サンプル（JS 版の 21 本に対応）、マニュアル、デプロイ |
| 5. 対象の拡大 | 授業で使う範囲まで広げる |

どのリポジトリでも、次の約束を引き継ぐ。

- **正解の処理系と比べる**：同じプログラムを本物の処理系で実行し、出力・例外（実行時エラー）・変数の状態の変化の列を比べる（PyVisualizer の `tests/oracle.test.js`・`tests/line-state.test.js`。変数の状態は、デバッガーのインターフェースで取り出す）
- **利用者に見える ADR には、例とテストを付ける**（直す前のコードで失敗することを確かめてから足す）
- **エラーメッセージ**：日本語は初学者向けの説明、英語は正解の処理系と同じ文面（PyVisualizer の ADR-010）。訳し漏れを検出するテストを最初から作る
- **AST の型名**：意味が同じ構文は ESTree の名前を使い、言語に固有の構文には新しい型を足す（画面のビューがそのまま使える）

### 4.1 JS の Lezer 化と TypeScript（JSInterpreter）

**目的**：手書きのパーサーを `@lezer/javascript` に置き換え、その上に TypeScript を足す。エディタの色分けと実行が同じ文法になり、構文エラーの説明も PyVisualizer と同じ作りにできる。

- **置き場所**：JSInterpreter の作業ブランチ（`feature/interp-core` から分けるか、その続きにするかは計画書で決める）。main へのマージは学期後
- **いちばん大事なこと**：授業の学生に見える JS 版の動きを変えない。Phase 1 と同じく、master と作業ブランチのトレースを全プログラム（約 200 本・約 24 万イベント）で比べる（`scripts/compare-js-core.mjs`）。構文エラーのメッセージと位置も比べる（変わるなら ADR で決め、評価計画に記録する）
- **TypeScript**：型注釈・`interface`・`type`・`enum`・ジェネリクス・`as` を読み飛ばす（`enum` は値を作るので評価器が要る）。型の誤り（`tsc` のエラー）を出すかは決める（7 節）。正解は `tsc`＋`node`（または型を外して `node`）
- **サイト**：TypeScript を JSVisualizer の中で言語として選べるようにするか、別のサイトにするかを決める（7 節）
- **リスク**：手書きのパーサーが持つ細かな挙動（ASI・正規表現リテラルの判定・エラーの位置）の違い。JSInterpreter の既存のテスト 266 件と、トレースの比較で見つける

### 4.2 JavaVisualizer

> 計画書：[../JavaVisualizer/docs/development-plan.md](../../JavaVisualizer/docs/development-plan.md)（2026-11-25 作成。以後はこちらを更新する）

**目的**：入門の Java（`public static void main`・基本の型・配列・`String`・クラス・`ArrayList`・`HashMap`・例外・`Scanner`）を可視化する。

- **パーサー**：`@lezer/java`（1.2.0）、エディタは `@codemirror/lang-java`。新しい構文（`record`・`switch` 式・`var`・テキストブロック）にどこまで対応しているかを Phase 0 で確かめる
- **値の表現（Phase 0 で決める）**
  - `int`・`short`・`byte`・`char` は 32 ビットなどであふれる（`Integer.MAX_VALUE + 1` は `-2147483648`）。`long` は BigInt
  - `double` の表示は Java の規則（`1.0E10`・`0.1+0.2` の桁）。`float` も分ける
  - 配列は長さが決まり、既定値で埋まる。`null` と、`NullPointerException`
  - `String` は不変。`==` と `equals` の違い（参照の比較）をメモリのビューで見せられる
  - `HashMap`・`HashSet` の繰り返しの順序は、Java の `hashCode` とバケットの順序で決まる。正解と比べるなら、`String.hashCode`・`Integer.hashCode` と `HashMap` の並びを同じにする必要がある
- **正解**：`java Main.java`（JDK 11 以降の単一ファイルの実行。この環境の OpenJDK 21 で `javac` なしに動くことを確かめた）。変数の状態は JDI（Java Debug Interface）か、`jdb` で取り出す方法を Phase 0 で調べる
- **画面**：型付きの変数（3.3 節）。クラスとインスタンスの見せ方は、Python のインスタンス（ADR-009 の `Dog{…}`）と同じ作りで足りるか確かめる
- **入力**：`Scanner(System.in)` は PyVisualizer の入力欄（ADR-007）をそのまま使える

### 4.3 C と C++ のリポジトリ

> 計画書：[../CppVisualizer/docs/development-plan.md](../../CppVisualizer/docs/development-plan.md)（2026-11-26 作成。以後はこちらを更新する）。Phase 0 の結果は [phase0-report.md](../../CppVisualizer/docs/phase0-report.md)（`@lezer/cpp` の式の木は C の優先順位と合わないので、式は自前で読み直す）

**目的**：C の入門（変数・配列・文字列・ポインタ・構造体・`malloc`/`free`・`printf`/`scanf`）を可視化し、その上に C++ の入門（参照・クラス・`new`/`delete`・`std::string`・`std::vector`・`cout`/`cin`）を足す。

- **パーサー**：`@lezer/cpp`（1.1.6）で C と C++ の両方を読む。C では変数名にできる C++ のキーワード（`new`・`class`・`this` など）が読めない場合の扱いを Phase 0 で確かめる。エディタは `@codemirror/lang-cpp`
- **メモリのモデル（このリポジトリの中心。Phase 0 で決める）**
  - アドレスを持つメモリを模擬する（バイト単位か、オブジェクト単位か）。ポインタの演算・配列からポインタへの変換・`sizeof`・構造体の配置
  - 整数の型の大きさ（LP64 を前提にするか）、符号付き・符号なしのあふれ
  - 文字列は `'\0'` で終わる `char` の配列
  - **未定義動作は、まねずに検出して説明する**（範囲外の添字・解放後の使用・二重解放・未初期化の値の読み出し・ヌルポインタの参照）。本物の処理系では結果が決まらないので、比較テストの対象から外し、検出をテストする
- **正解**：`gcc`・`g++`（この環境にはまだ入っていない。入れる必要がある）。変数の状態は `gdb` で取り出す方法を Phase 0 で調べる。比較するのは、未定義動作のないプログラムだけ
- **画面**：アドレスとポインタの見せ方（3.3 節）。メモリのビューを C 用に広げるか、新しいビューを足すかを Phase 0 で決める。C はここがいちばん教育的な価値の高いところ
- **C++ の範囲**：テンプレートと STL は大きいので、入門で使うもの（`string`・`vector`・`map`・`cout`/`cin`）に絞る。例外・RAII（デストラクタの呼ばれる時期）は見せる価値が高い
- **入力**：`scanf`・`cin` は入力欄を使う

### 4.4 GoVisualizer（2026-11-26 追加）

**目的**：入門の Go（基本の型・`:=`・`for`・配列とスライス・`map`・構造体とメソッド・ポインタ・インターフェース・複数の戻り値と `error`・`defer`/`panic`/`recover`・`fmt`）を可視化する。その先に、Go らしいところとして**ゴルーチンとチャネル**を見せる。

- **パーサー**：`@lezer/go`（1.0.1）、エディタは `@codemirror/lang-go`（6.0.1）。ジェネリクス（型パラメータ）にどこまで対応しているかを Phase 0 で確かめる
- **値の表現（Phase 0 で決める）**
  - 型の付いた変数とゼロ値（`var x int` は `0`、`string` は `""`、ポインタ・スライス・`map` は `nil`）。Java（4.2 節）と画面の作業を共有する
  - 整数は型ごとの幅であふれる（`int` は 64 ビットを前提にして BigInt か、範囲を絞るか）。`float64` の表示は Go の規則（`fmt.Println(0.1+0.2)` は `0.30000000000000004`、`1e+21`）
  - **スライス**：元の配列・長さ・容量を持つ。`append` で容量を超えると新しい配列に移り、超えなければ元の配列を共有する。ここがいちばん教育的な価値の高いところで、メモリのビューで共有を見せる
  - ポインタは C と同じ矢印で見せる（アドレスの演算はない）。スタックとヒープの区別はエスケープ解析で決まり、利用者からは見えないので、区別しない
  - `map` の繰り返しの順序は、Go では実行ごとに変わる（わざと乱される）。正解と比べるときは、順序に依存しない出力のプログラムだけにするか、出力を並べ替えて比べる
  - 文字列はバイトの列（`len("あ")` は 3、`for range` はルーン単位）
- **ゴルーチンとチャネル（Phase 5 で足す。2026-11-26 決定）**：スケジューリングは本物の処理系では決まらないので、評価器では決まった順序（例：ラウンドロビン）で動かし、ゴルーチンごとのスタックとチャネルの中身を見せる。比較テストは、結果が順序によらないプログラム（`sync.WaitGroup` で待つ、チャネルで受け渡すなど）だけにする。デッドロック（`all goroutines are asleep`）は検出して説明する
- **正解**：`go run`（この環境にはまだ入っていない。入れる必要がある。CI では `actions/setup-go` で入れる）。変数の状態は Delve（`dlv`）で取り出す方法を Phase 0 で調べる
- **画面**：3.3 節。ポインタ・構造体は CppVisualizer、型付きの変数は JavaVisualizer で足すものを使い、Go で新しく要るのはスライスとゴルーチンの見せ方
- **入力**：`fmt.Scan`・`bufio.Scanner` は入力欄を使う

## 5. 順番（2026-11-25 決定）

学期中（〜2027 年 1 月）は、授業で使っているリポジトリ（JSInterpreter・JSVisualizer の main）を変えない。

| 時期 | 進めること |
|---|---|
| 学期中 | 3.1 節（参照の固定）→ **JavaVisualizer** → **CppVisualizer**（C を先に、続けて C++）→ **GoVisualizer**（2026-11-26 決定）。画面に要るものは JSVisualizer の作業ブランチ `feature/multilang` に足す |
| 学期後（2027 年 2 月〜） | JSInterpreter・JSVisualizer の作業ブランチのマージ、3.2 節（土台の独立）、PyVisualizer の Phase 6（BhvVisualizer 連携）、JS の Lezer 化と TypeScript（TSVisualizer） |

JS の Lezer 化を学期後にするのは、授業の JS 版に影響しうる変更で、学期中は main にマージできず、作業ブランチ（`feature/interp-core`）との取り込みも重なるため。

学期中に Java・C/C++・Go を進めるので、画面の作業ブランチへの変更が 4 つの言語（Python・Java・C/C++・Go）にまたがる。Go を C/C++ の後にするのは、Go のポインタ・構造体の見せ方に、CppVisualizer で作る画面を使えるため。3.1 節の参照の固定を、JavaVisualizer を始める前に済ませる。

## 6. 正解の処理系（2026-11-25 の環境）

| 言語 | 処理系 | この環境 |
|---|---|---|
| Python | `python3` | あり（3.12.3） |
| Java | `java Main.java` | あり（OpenJDK 21。`javac` はないが単一ファイルの実行で足りる） |
| C・C++ | `gcc`・`g++` | なし（入れる必要がある。CI では `ubuntu-latest` に入っている） |
| Go | `go run` | なし（入れる必要がある。CI では `actions/setup-go`） |
| TypeScript | `tsc`＋`node` | `node` はあり（22）。`tsc` は npm の開発依存で入れる |

## 7. 決めること

| # | 論点 | 選択肢 | 推奨 |
|---|---|---|---|
| 1 | 学期中に始める言語 | Java／C | **決定（2026-11-25）：Java から始め、学期中に C/C++ まで進める**（2026-11-26 に Go を追加。8）。JS の Lezer 化・TypeScript・土台の独立は学期後 |
| 2 | C と C++ のリポジトリの名前 | 1 つのリポジトリで C 版を下の階層に置く（案 1）／C 版のサイトだけの小さなリポジトリ CVisualizer を別に作る（案 2） | **決定（2026-11-25）：案 1**。リポジトリは CppVisualizer。C 版は `…/CppVisualizer/c/` で公開し、ツールの名前は CVisualizer と呼ぶ |
| 3 | サイトを言語ごとに分けるか | 言語ごと（PyVisualizer と同じ）／1 つのサイトで言語を切り替える | **決定（2026-11-25）：言語ごと**（Java は JavaVisualizer、C と C++ は CppVisualizer の中の 2 つのサイト）。TypeScript は 4 で決める |
| 4 | TypeScript のサイト | JSVisualizer の中で言語として選ぶ／別のサイト | 学期後の土台の整理（3.2 節）と一緒に決める |
| 5 | TypeScript の型の誤り | 出さない（型を読み飛ばすだけ）／`tsc` と同じ型検査をする | まずは出さない。型検査は大きな作業 |
| 6 | 土台の独立のしかた | 3.2 節の案 A／案 B | 学期後に決める |
| 7 | 変数の状態の比較の方法 | Java は JDI／`jdb`、C・C++ は `gdb`、Go は Delve（`dlv`） | 各リポジトリの Phase 0 で調べる |
| 8 | GoVisualizer を始める時期 | 学期中に C/C++ と並べて／学期中に C/C++ の後／学期後 | **決定（2026-11-26）：学期中に、C/C++ の後に始める**（ポインタ・構造体の画面を CppVisualizer で先に作れるため） |
| 9 | Go のゴルーチンとチャネルの範囲 | 入門の範囲（逐次）だけ／決まった順序で動かして見せる | **決定（2026-11-26）：逐次の範囲で Phase 2 を終え、ゴルーチンとチャネルは Phase 5 で足す** |

## 8. インタープリター単体の配布（各言語の共通の手順。2026-12-11）

PyVisualizer で、エンジンを画面とは別に「インタープリター単体」として配った（PyVisualizer の [ADR-019](adr/ADR-019-interpreter-library.md)・[library.md](library.md)・[library-plan.md](library-plan.md)）。Java・C/C++・Go のリポジトリで同じことをするときは、この節を出発点にする（`<言語>` は `java`・`c`・`cpp`・`go` など）。言語に固有のこと（扱えないもの・値の種類・ノードの種類）だけを、各リポジトリで決める。

**決めごと（言語で同じにする）**

| # | 事柄 | 決めごと |
|---|---|---|
| 1 | 置き場所 | 各言語のリポジトリの中。配布物を 1 つ足す（別のリポジトリは作らない）。共通コアが npm に出る（学期後）までは npm に出さない |
| 2 | 表の層 | エンジンの内部は公開せず、`src/lib/<言語>-interpreter.js` から次の同じ名前だけを export し、約束する：`run`（**投げない**。`{ status, source, trace, output, consoleLogs, error }`）・`createDebugger(result)`・`toJSON`・`repr`（その言語の値の表示）・`typeName`・`traceToJSON`・`VERSION`・`BUILD`。`status` は `ok`・`syntax-error`（C/C++・Java・Go はコンパイルエラーもここ）・`runtime-error`・`step-limit`・`internal-error`。`error` は `{ type, message, line, column }` |
| 3 | 値の JSON の形 | `type` で種類を表す同じ形（数はそのまま、64 ビットを超える整数は `{type: 'int', value: '…'}`、浮動小数点は `{type: 'float', value}`、入れ物は `items`・`entries`、オブジェクトは `class`・`attrs`、2 か所から指す所は `id` と `ref`）。言語に固有の型は `type` を足す（Java の `int[]`、C のポインタ・構造体など） |
| 4 | トレースの欄 | `phase`・`nodeType`・`loc`・`end`・`depth`・`callDepth`・`callStack`・`env`・`value`・`matchIdx`・`flow` は言語で同じ。言語で足した `nodeType` は各言語の `docs/library.md` に書く |
| 5 | 利用者のコードを呼ぶ表示 | `repr`（Java の `toString()` など）は、使い捨ての記録器（ステップ数に上限）の上で呼び、実行の記録を変えない |
| 6 | 配布物 | `<言語>-interpreter.js`（ES モジュール 1 つ、先頭にライセンスの表示）・`<言語>-interpreter-cli.mjs`（`scripts/run.mjs` が元）・`lib/example.html`。`scripts/build-lib.mjs` が作る |
| 7 | 置き場所（公開） | Pages の `lib/` には Release に出した版だけ（`lib/<言語>-interpreter-X.Y.Z.js` と、最新の写し `lib/<言語>-interpreter.js`）。公開のワークフローが Release の添付を取ってくる（`scripts/lib-releases.mjs`）。タグは `<言語>-interpreter-vX.Y.Z` |
| 8 | 既定の言語 | エラーメッセージの既定は英語（`lang: 'en'`。その言語の本物の処理系と同じ文面） |
| 9 | 版の付け方 | `0.MINOR.PATCH`。形を変えたら MINOR、同じプログラムのトレースの中身が変わったら PATCH（共通コアの更新を含む）。古い版は直さない。`docs/library.md` に変更の記録 |
| 10 | 変わったとき | 前の Release の配布物と約束した形（`traceToJSON`）で比べる道具（`scripts/compare-lib-release.mjs`）、Release に出していない変更を知らせる点検（`npm run doctor`）。Release の作成は毎回利用者の確認を取る |

**手順**

1. 計画と ADR を書く（PyVisualizer の [library-plan.md](library-plan.md) と ADR-019 を写し、言語に固有の所を直す）
2. 表の層（`src/lib/`）・`scripts/build-lib.mjs`・`scripts/run.mjs`・`scripts/lib-releases.mjs`・`scripts/compare-lib-release.mjs`・doctor の知らせを写す
3. テスト `tests/library.test.js` を写す：配布物そのものを Node とブラウザで import する、export の一覧を固定する、結果の形・ステップ実行・値の JSON の形・CLI・利用例、説明の Known Limitations の例が本当に扱えないこと
4. `docs/library.md`（日本語）・`docs/library.en.md`（英語）と README の 1 節を書く。Known Limitations は、エンジンが出す「まだ対応していません」の一覧と、本物の処理系の組み込みの一覧（Python では `dir(builtins)`）と比べて作る
5. ワークフロー：公開のとき、ビルドのあと・アップロードの前に `lib-releases.mjs fetch web/lib`（`GH_TOKEN` に `github.token`）
6. いつものハーネスの確認。push・公開・Release の作成は、そのたびに利用者の確認を取る

**言語に固有の例（Java。2026-12-11）**

JavaVisualizer で配った（[ADR-017](../../JavaVisualizer/docs/adr/ADR-017-interpreter-library.md)・[library.md](../../JavaVisualizer/docs/library.md)。0.1.0・0.1.1）。上の決めごとはそのまま使い、次を Java で決めた。ほかの言語で似たことを決めるときの例にする。

| 事柄 | Java で決めたこと |
|---|---|
| コンパイルエラー | `status` は `syntax-error`、`error.type` で `SyntaxError` と `CompileError` を分ける（「実行の前に見つかった誤り」として、どの言語でも同じに扱える） |
| 64 ビットの整数 | `long` はいつも `{type: 'long', value: '…'}`。`int` と `long` の違いに意味がある言語では、上の 3 の「64 ビットを超える整数」の形とは分ける |
| 同一性に意味がある値 | `String` にも `id`・`ref` を付ける（`==` と `equals` の違いを JSON から読める） |
| `repr` | 第 2 引数に実行の結果を渡すと、その実行の上で利用者の `toString()` を呼ぶ（言語で違う唯一の API の差）。`Object.toString()` のハッシュの数はいつも `?`（トレースの値は実行中の物の複製なので、実行中に出した数と合わない） |
| 宣言の型 | 静的に型を持つ言語は、イベントに `types`（そのイベントの `env` にある名前 → 宣言の型）を足す。フレームの型の表は、まだ宣言していない変数も持つので、`env` の名前に絞る |
| 包みの型 | エンジンが箱を作らないなら、中のプリミティブと同じ形にし、区別は `types` に任せる |

**気をつけること（Java で分かったこと。各言語で確かめる）**

- **値の JSON の受け皿（表にない値を `unknown` にする所）から、エンジンの内部が漏れる**：Java の 0.1.0 では、メソッドの呼び出しの `callee` の値（組み込みのメソッドは JS の関数のソース、自作のメソッドは内部の印）と、`break`・`yield` の文の値（評価器の中の印）が `unknown` の形で出ていた（0.1.1 で `{type: 'method', name}` にし、文の印は `value` を書かないようにした）。全部の題材のトレースに `unknown` が出ないことをテストにする
- **前の版と比べる道具（`compare-lib-release.mjs`）が、大きいトレースで落ちる**：`JSON.stringify(lib.traceToJSON(r.trace))` は、変数の多い長いトレースで JS の文字列の上限（とメモリ）を超える。`traceToJSON` はイベントごとに書くので、イベントごとにハッシュへ足しても同じ（Java は 0.1.1 の準備で直した。PyVisualizer の道具も同じ書き方なので、題材が大きくなったら同じことが起きうる）
- 配布物（esbuild でまとめたもの）とソースでは、JS の関数のソースの文字列が違う。比べる道具で全部のトレースが違ったら、まず JSON に JS の関数が出ていないかを見る

**言語に固有の例（C・C++。2026-12-12）**

CppVisualizer で配った（[ADR-028](../../CppVisualizer/docs/adr/ADR-028-interpreter-library.md)・[library.md](../../CppVisualizer/docs/library.md)。0.1.0〜0.1.3）。上の決めごとはそのまま使い、次を C・C++ で決めた。

| 事柄 | C・C++ で決めたこと |
|---|---|
| 1 つのエンジンから 2 つの言語 | 配布物は `c-interpreter.js`・`cpp-interpreter.js` の 2 つにした。中身は同じエンジンで、どちらの言語として読むかだけが違い、API も同じ。版とタグは 1 つ（`cpp-interpreter-vX.Y.Z`）。`BUILD.language` に `'c'`・`'cpp'`。CLI は名前で言語が決まる（拡張子は見ない） |
| 学習者の誤りと、ツールが扱えないものを分ける | `error.type` を、未定義動作は `UndefinedBehavior:<種類>`（`out-of-bounds`・`use-after-free`・`uninit`・`null` など 12 種類）、まだ扱えないものは `Unsupported` にした。自動採点で、ツールが扱えないことを学習者の誤りとして数えないため。エンジンの中で `other` にまとめていた誤りを分け直した |
| 捕まえられなかった例外 | `error.type` は投げた型の名前（`std::out_of_range`）、`message` は `what()` の文面（Java の `error.type` に例外のクラスの名前を入れたのと同じ考え方） |
| 結果の欄を足す | `exitCode`（`main` の戻り値）と `leaks`（解放し忘れた領域）を足した。決めごと 2 の欄に、言語に要る欄を足してよい |
| ポインタ | `{type: 'pointer', target: 箱, offset, path}`。箱の `id` は、実行を通して同じ番号（イベントをまたいで同じ `malloc` の領域を追える）。2 度目からは決めごと 3 と同じ `ref` |
| 値だけでは型の決まらない数 | `int` と `double`、`long` と `long long` は、エンジンが値で区別しないので数のまま書き、`typeName` は `null` を返す。宣言の型は Java と同じ `types` で分かる。8 バイトの整数はいつも `{type: 'int64'}` |
| 扱えないものを数える | 本物の処理系から名前を取り出してエンジンに 1 つずつ渡し、返る文面で振り分けて、JSON に固定した（C は `gcc -aux-info`、C++ のメンバーは gdb の `ptype`）。テストが、今のエンジンの振り分けと説明の中の数が合うことを確かめる |
| 言語に固有の仕組みを、新しい形を作らずに表す | 可変長引数（C は 0.1.2、C++ は 0.1.3。[ADR-031](../../CppVisualizer/docs/adr/ADR-031-variadic-functions.md)・[ADR-032](../../CppVisualizer/docs/adr/ADR-032-cpp-variadic-functions.md)）は、呼ばれた関数のフレームの変数 `...`（渡された値の配列）と、その次の要素を指すポインタの `va_list` で表した。C++ も C と同じ形にした（`nullptr` は `void *` の値として入る）。値の JSON の形は変えないので、版はどちらも PATCH で済んだ。`typeName` だけ `'va_list'` を返す |

**気をつけること（C・C++ で分かったこと。各言語で確かめる）**

- **画面の言語プロファイルが、全体で共有されるもの（グローバル）を書き換えていた**：C の言語プロファイルは `BigInt.prototype.toJSON` を書き換えていた。表の層（`src/lib/`）は画面の部品（`src/lang/`）を読み込まない。両方で使う関数は、エンジンの側（`src/engine/`）に移す。配布物を import しても `BigInt.prototype` が変わらないことをテストにする
- **扱えないものを数えると、エンジンの「誤解を招く文面」が見つかる**：本物にある関数を「宣言されていません」、`auto it = v.begin()` を「型の誤り」と言っていた（C で 171 個、C++ で 22 個）。学習者は自分の誤りだと思ってしまう。0.1.1 で、本物にある名前の一覧をエンジンに持たせ、呼んだら「まだ対応していません」と言うようにした（ADR-030）。数えるときは、`unsupported`・`undeclared`・`internal-error` に分けて数を出す
- **`unknown` が出る所は Java と同じ**：組み込みの関数（JS の関数）と `break`・`continue` の値（評価器の中の印）が出ていた。最初から、全部の題材とテストのプログラム（C・C++ で 391 本）で `unknown` と内部の漏れがないことをテストにした
- **配布物のテストで、ビルドが並んで走る**：サイトのビルドが `lib/` も作るようにしたら、テストの中で並んで走るビルドが、同じファイルを先に消して落ちた。後片付けで消すファイルは、ないことを許す（`force`）

**言語に固有の例（Go。2026-12-12）**

GoVisualizer で配った（[ADR-012](../../GoVisualizer/docs/adr/ADR-012-interpreter-library.md)・[library.md](../../GoVisualizer/docs/library.md)。0.1.0）。上の決めごとはそのまま使い、次を Go で決めた。

| 事柄 | Go で決めたこと |
|---|---|
| 実行の流れ（ゴルーチン） | 流れが 2 つ以上のプログラムでは、イベントに `flow`（動いている流れの番号）と並べて `flows`（その時点の全部の流れ：`id`・`name`・`kind`・`state`・`wait`・`createdAt`・`loc`・`callStack`）を書く。チャネルの受け渡しは `comm`（`{flow, step}`）。流れが 1 つなら書かない。`traceToJSON(trace, { flows: false })` で `flows` を省ける。`createDebugger` の `getCallStack()`・`getVariables()` は、今のイベントで動いている流れのもの。ジェネレーター・コルーチンを持つ言語も、同じ欄で表せる |
| 結果の欄を足す | `exitCode`（`os.Exit`）・`stderr`（`print`・`println` の行）・`races`（データ競合のおそれ。`{variable, write, loc, flow, prev, atIndex}`）。C/C++ の `leaks` と同じく、決めごと 2 の欄に言語に要る欄を足した |
| 学習者の誤りと、ツールが扱えないものを分ける | C/C++ と同じ考え方で、`error.type` を本物の `runtime.Error` に沿って分けた：`RuntimeError:<種類>`（`index`・`nil`・`nil-map`・`div-zero`・`conversion`・`chan`・`slice` など）、利用者の `panic` は `Panic`（値は `error.value` に `toJSON` の形で）、止まり方そのものの誤りは `Deadlock`・`FatalError`・`StackOverflow`、まだ扱えないものは `Unsupported`（実行中に見つけたものも、そこまでのトレースを付けて `runtime-error` の `Unsupported`）。エンジンの中で `other` にまとめていた種類を分け直した（画面は変えない） |
| 英語の文面 | `go build`・`go run` の文面。panic は標準エラーの 1 行目から `panic: ` を除いたもの |
| インターフェースの値 | いつも `{type: 'interface', dynamicType, value}`（`value` が `null` なら型つきの nil）。値だけでは型の決まらない言語で、動的な型を JSON から読めるようにした |
| 値だけでは型の決まらない数・nil | C/C++ と同じく数のまま書き、`typeName` は `null`。nil はどの種類も `null` で、宣言の型は `types` で分かる |
| スライス・ポインタ | スライスは `{type: 'slice', len, cap, offset, array: 元の配列の箱}`。ポインタは C/C++ と同じ `target`・`path`（`''`・`'[1]'`・`'.X'`）か、変数を指すときは `variable`・`frame`。`new(int)` の箱は `{type: 'cell', value}`。箱の置き場所は `region`（`heap`・`stack`） |
| 文字列 | 正しい UTF-8 なら JSON の文字列、そうでなければ `{type: 'string', bytes}`（Go の文字列はバイトの列なので） |
| 扱えないものを数える | `go list std`（標準パッケージ）と `go/doc`（各パッケージの公開された名前）で本物から取り出し、`go build` で本物で通ることを確かめてから、エンジンに 1 つずつ渡して振り分けた |

**気をつけること（Go で分かったこと。各言語で確かめる）**

- **扱えないものを数えると、「誤解を招く文面」が見つかるのは 2 つ目の言語**：Go でも、本物にある名前を「ない」と言っていた（`undefined: strings.Cut` など。使えるパッケージの関数・型・定数・変数で 717 個、メソッドで 72 個）。C/C++ に続いて 2 つ目なので、**どの言語も最初から数え上げをして、`unsupported`・`undeclared`・`internal-error` に分けて数を出す**。数えると、ゼロ値のレシーバでのエンジンの内部エラーのような、題材では出ない誤りも見つかる
- **`unknown` が出る所の候補は Java・C/C++ と同じ**に加えて、評価器の中の印のクラス（Go では `break`・`continue`・`fallthrough` の印）。「普通のオブジェクトでないもの」をまとめて値として書かないようにした
- **わざと壊す確認（mutation）に、結果の変わらない壊し方が混ざる**：`repr` が利用者の `String()` を呼ばないことを、受け皿の関数を消す形で壊したら、もともと呼ばない道を通るだけで結果が同じだった。結果が変わる壊し方（受け皿が文字列を返す）にした
