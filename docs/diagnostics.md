# 診断の記録の形（開発者向け）

README から移した、診断の記録の形である。
書き出して報告する手順は、README の「[不具合の報告](../README.md#不具合の報告)」にある。

データファイルと同じフォルダの `diagnostics\` に、不具合を調べるための記録を残す（`src-tauri/src/diag.rs`）。

- 1 行が 1 件の JSON で、`ms`（壁時計、Unix エポックからのミリ秒）と `kind` を持つ。日ごとのファイル（UTC の日付）に追記する。書き込みに失敗しても計測は止めない。
- 合計は 20 MB までである。今日の行を書く場所が足りなければ、古い日のファイルから消す。今日の分は消さず、今日のファイルだけで 20 MB に達したら、その日はそれ以上書かない。書き出す zip に入れるのは直近 7 日の分だけである。zip の名前（`jungle-lap-diagnostics-20261206-003959-670.zip` の形）だけは PC の時刻で、録画の id や中の記録の UTC とは時差だけずれる。時差は `about.json` にある。
- `poll`：練習ツールのポーリングの値。`tick` は録画の `timeline.json` と同じ時計なので、録画と突き合わせられる。値が動いたポーリング（ゲーム内時刻が 0〜1 秒の外に進んだ・戻った、レベルか CS が変わった、所持金が受動ゴールドから 2 以上ずれた、体力が `min_health_drop` 以上下がった、最大体力が変わった）と、tracker が何かを判断したポーリングだけを書き、その直前のポーリングも 1 件添える。何も動かないあいだは 20 回（約 5 秒）ごとに 1 件書く。1 時間の練習で 450 KB ほどになり、20 MB に 40 時間ほど入る（`fixtures/probe-run-hp1.csv` を流したテストで 25% のポーリングを書いた）。
- `poll_failed`：失敗の種類（`connect`・`timeout`・`status`・`request`・`not_ready`・`missing`）。続く失敗は、最初、種類が変わったとき、切断とみなした 8 回目だけを書く。`other_mode` はモードが変わったときだけ書く。
- `tracker`：tracker の判断（`event` が `reset`・`trial_start`・`trial_end`・`trial_rerouted`・`hit`・`kill`・`kill_before_spawn`・`undo`）。`Tracker::take_events` で取り出す。`trial_end` の `has_kills` は撃破が 1 つ以上あったかで、保存したかどうかではない（保存しなかった試行は `trial_discarded` で分かる）。
- `skip`：次のリセットまで保存しない状態（`App::skip`）の切り替わりと理由。`trial_discarded` はそのため保存しなかった試行。
- `route`・`record_trials`・`recording`・`language`：画面の操作。`start`：アプリの起動と版。`carry_over`：前の版のデータを引き継いだか（`from` は古いフォルダの名前だけ、`copied`、失敗したときの `error` は OS のエラーの種類）。`clock`：UTC との時差（分）。起動後に最初に分かったときと、変わったときに書く。
- 個人情報を入れないため、行は数値と id と列挙の名前だけでできている（`Entry`）。ゲームから読んだ文字列は、モード名のほかは書かない。
- 書き出しで読めなかった日のファイルは zip に入れず、`about.json` の `missing_days` に日付を並べる。

```jsonl
{"ms":1796454411125,"kind":"poll","tick":5012345678,"game_time":652.68,"gold":500.0,"level":1,"cs":0,"hp":690.0,"hp_max":690.0}
{"ms":1796454411125,"kind":"tracker","event":"reset","causes":["level_drop","starting_gold"]}
{"ms":1796454411125,"kind":"tracker","event":"trial_end","trial":1796454290000,"cause":"reset","status":"completed","kills":6,"has_kills":true}
{"ms":1796454411125,"kind":"tracker","event":"trial_start","trial":1796454290001,"game_time":652.68,"cause":"reset"}
{"ms":1796454428410,"kind":"route","from":"custom-1795940740953","to":"blue-6"}
{"ms":1796454428410,"kind":"tracker","event":"trial_rerouted","trial":1796454290001}
```
