# 録画と試行のしくみ

README（ステップ 2：録画で見直す）から移した、録画のしくみと、試行と録画を結ぶしくみである。
録画のしかたと見直し方は、README の「ステップ 2：録画で見直す」にある。

## 録画のしくみ

- 練習ツールの試合（`gameMode` が `PRACTICETOOL`）に接続しているあいだ、2 秒ごとに LoL のゲームウィンドウ（`League of Legends.exe` のプロセスの、表示中で親を持たないトップレベルのウィンドウ）を探し、見つかったら録画を始める。
- 録り方は Windows.Graphics.Capture でウィンドウを取り、GPU で 1080p（ウィンドウの縦横比のまま、拡大はしない）の NV12 に変換し、Media Foundation の H.264（ハードウェアのエンコーダがあればそれ）で符号化する。30fps、8Mbps の固定ビットレート、キーフレームは 2 秒ごと。音声は録らない。Windows 10 1903 以降が要る。

## 試行と録画の結び方

印と、結び付けた録画の id は、データファイルの試行（`marks`、`recording`）に保存する。印には付いたキャンプの番号（`camp`）も保存する。`camp` がない古い印は、打った時刻を含む区間のキャンプに付く。試行を始めた日時は `started_at_ms`（UNIX 時刻のミリ秒、UTC）に保存する。この項目がない古いデータファイルもそのまま読める。

- 試行は、始まったとき（録画が後から始まったなら、そのとき）に録画中の録画の id を `recording` に持つ。結び付けは推定しない。
- 録画の一覧は、録画が始まったときと終わったときに読み直す。一覧にない録画でも、試行の `recording` の id のフォルダがあれば直接読む（アプリの起動後に録った録画も「読み直す」なしで見つかる）。
- ゲーム時刻と録画の位置の対応は `timeline.json` に書く。API を取得するたびに、要求を送った時刻と応答を受けた時刻の中点（往復の半分を除く）の QPC（Windows の高分解能カウンタ）を、`gameTime`、`gold`、`level` と組にする。映像のフレームの時刻（`SystemRelativeTime`）も QPC なので、`videoMs` は「その組の QPC − 最初のフレームの QPC」で決まる。0.25 秒ごとの組を線形補間して変換する。
- `timeline.json` は録画中 2 秒ごとと終了時に、一時ファイルに書いてから置き換える。落ちたときに失うのは最後の 2 秒分である。
- `recording.json` の `status` は録画中が `recording`、終わると `ready` になる。落ちて `recording` のまま残った録画も、`timeline.json` と `video.mp4` があれば読む。
- 読み込みは `src-tauri/src/recording.rs`、録画は `src-tauri/src/capture/`（Windows の部分は `win.rs`）にある。読めない録画は飛ばし、その試行は「録画なし」として動く。
- 動画は Tauri の asset プロトコルで再生する。読める範囲は `tauri.conf.json` の `assetProtocol.scope` でビデオフォルダの `Jungle Lap` 以下（名前を変えられなかったときのために `Jungle Clear` 以下も）に限っている。

録画と記録した時刻のずれを確かめた記録は、[verification.md](verification.md) の「録画で確かめたずれ」にある。
