<!-- Relative links in README.md, README.en.md, and docs/, and GitHub blob anchors in the site and release notes, are checked by tests/doclinks.test.ts. -->

# 開発

README から移した、開発する人向けの情報である。
使い方は [README.md](../README.md) にある。

履歴の PR 番号 `#27`〜`#67` は、このリポジトリへ移す前のリポジトリの PR を指す。
仕様はオーナーの Claude Docs「LoLジャングル フルクリア練習アプリ 仕様」にある。

ほかの開発者向けの文書：

- [検証したこと](verification.md)
- [リリースと紹介ページ](release.md)
- [判定のしくみ](detection.md)
- [診断の記録の形](diagnostics.md)
- [録画と試行のしくみ](recording.md)

## しくみ

Tauri v2 のデスクトップアプリで、Rust 側が Live Client Data API を 0.25 秒ごとに読み、キャンプの撃破と試行の区切りを判定する。
画面（TypeScript）は Rust から届く状態を表示するだけである。

## 起動

```sh
mise install                # リポジトリの .mise.toml にある Node と Rust を入れる
pnpm install
pnpm tauri dev              # 開発起動
pnpm tauri build            # インストーラを作る（NSIS の setup.exe だけ）
```

Windows のインストーラは GitHub Actions の `CI` ワークフローが作り、成果物 `jungle-lap-windows` として置く。
成果物には、Release に付けるのと同じ 2 つの名前（`Jungle.Lap_<版>_x64-setup.exe` と `Jungle.Lap_x64-setup.exe`）で入る。
Tauri が作るファイルの名前（`Jungle Lap_<版>_x64-setup.exe`）が変わると、PR の CI のこの名付けで失敗するので、tag を打つ前に気付ける。
`jungle-lap-v*` の tag を push したときは、それを付けた draft の GitHub Release も作る（[release.md](release.md) の「リリースの作り方」）。
Windows 11 には WebView2 が入っているので、インストーラを実行するだけで動く想定である。

## 検証

```sh
pnpm build                                        # 型検査とフロントエンドのビルド
pnpm test                                         # スプリット表の表示のテスト（Node の test runner）
cd src-tauri
cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

操作の列をランダムに作って試すテスト（`src-tauri/src/modeltest.rs`、`tests/reviewsession.test.ts`）は、手元では `PROPTEST_CASES=5000 cargo test --lib modeltest`、`FC_RUNS=5000 pnpm test -- tests/reviewsession.test.ts` のように数を増やして回せる（DESIGN.md「操作の列を試すテスト」）。
