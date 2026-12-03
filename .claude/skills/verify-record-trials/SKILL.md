---
name: verify-record-trials
description: "Jungle Lap の「記録」の約束（記録オフのあいだと、試合の途中で記録を付けてから次の時間リセットまでは、試行を保存せず録画もしない）を TLA+ のモデル formal/record-trials で検査する。src-tauri/src/lib.rs の App::observe・App::record・App::set_record_trials・App::tracked・App::select_route、tracker.rs の Tracker::feed・close・disconnect・set_route、capture/mod.rs の Recorder::sample・stop、または poll の順番を変えるときに使う。"
---

# 「記録」の約束を検査する

## 約束と害

約束は README.md の「使い方」6 と画面の文（src/main.ts の「次のリセットから記録する」）である。

- 「記録」を外しているあいだは、試行を保存せず、録画もしない。
- 試合の途中で付けると、次の時間リセットから記録し、録画も始める。ゲームに接続していないときに付けたなら、次のゲームの始まりから記録する。

破れると、利用者が集計に入れないと決めた練習（別ルートの試しなど）や、途中から始まったクリアが store.json に試行として入り、自己ベスト・平均・推移を汚す。
録画は、利用者が止めたつもりのあいだにビデオフォルダへ書かれる。

モデルではこれを 3 つの規則にしている（`formal/record-trials/RecordTrials.tla` の末尾）。

| 規則 | 一文で |
| --- | --- |
| `NotSavedWhileWaiting` | 記録オフのあいだに見たクリアと、途中で記録を付けたクリアの試行は保存しない |
| `NotRecordedWhileWaiting` | そのクリアのあいだは録画しない |
| `RecordingOnlyWhileOn` | 記録オフのあいだは録画しない |

## いつ使うか

次のどれかを変える差分では、マージの前に検査を流す。

| モデルの部分 | コード |
| --- | --- |
| `PollPractice` | `src-tauri/src/lib.rs` の `App::observe` の `Reading::Practice` の枝、`Tracker::feed`（`is_reset`・`start`・`push_kill`）、`Recorder::sample`、`Tracker::stamp_*` |
| `PollOther`、`PollFails`、`Disconnect` | `App::observe` の `OtherMode` と `Err` の枝、`DISCONNECT_AFTER`、`Tracker::disconnect`、`Recorder::stop` |
| `TurnTrialsOn`、`TurnTrialsOff` | `App::set_record_trials`、`App::skip` |
| `ChooseRoute` | `App::select_route`（`select_route`・`save_route`・`reorder_route` のコマンドから呼ばれる）、`Tracker::set_route` |
| `TurnRecordingOn`、`TurnRecordingOff` | `set_recording` のコマンド |
| `SplitByHand`、`UndoSplit` | `manual_split`・`undo_split` のコマンド、`Tracker::manual_split`・`undo` |
| `SavesWaiting`、`SkipAfter`、`Recorded` | `App::record`、`App::recorded`、`App::tracked`、`Store::upsert_trial` |
| `Close`、`Fresh` | `Tracker::close`、`Tracker::start` |

モデルの 1 歩は、`Mutex<App>` を取ってから離すまでの 1 回の呼び出しにあたる（poll の 1 回か、コマンドの 1 回）。
ロックの外に処理を出す変更や、1 回の呼び出しを 2 回に分ける変更は、モデルの歩みの切り方そのものを変えるので、モデルを直してから検査する。

最後にモデルがコードを表していると確かめたコミット（sync commit）は `00602f89b2d7bc854f040f2542b58fcfdd2b1ddc` である。
次のコマンドで、それ以降に上の表のファイルが変わったかを見る。

```sh
git diff --stat 00602f89b2d7bc854f040f2542b58fcfdd2b1ddc -- src-tauri/src/lib.rs src-tauri/src/tracker.rs src-tauri/src/capture/mod.rs
```

変わっていたら、表の関数の変更を読み、モデルの対応する部分と食い違っていないかを確かめる。
確かめ終えたら、この節の sync commit をそのコミットに進める。確かめずに進めない。

## 流し方

```sh
./formal/record-trials/run.sh            # 3 つの規則（約 2 秒）
./formal/record-trials/run.sh --mutants  # 規則が壊れた版で落ちることも見る（約 7 秒）
```

- TLC は tla2tools 1.7.4。`.mise.toml` に URL と sha256 で固定してあり、`mise install` で入る。`run.sh` も sha256 を確かめる。別の場所の jar は `TLA2TOOLS_JAR` で渡す。
- Java 11 以上が `PATH` に要る。
- 終了コードは、0 がすべて `expected.txt` のとおり、1 がどれかが違う、3 が道具の不足である。

## 結果の読み方

TLC の結果（反例や、規則が通ったときの状態の流れ）は、pstack の `/statechart` スキルで読む。
反例は、一番短い道筋を利用者の言葉の手順にして示してくれる。

`DIFF` が出たときは、次の順で切り分ける。

1. 反例の手順を、`src-tauri/src/lib.rs` の `mod tests` の書き方（`app()`、`practice()`、`one_kill_from()`、`set_record_trials()`、`select_route()`、`observe(Err(..))`）で 1 歩ずつテストに起こし、`cargo test` で再現するかを見る。
2. 再現すれば、コードのバグである。規則やモデルを弱めて通さない。オーナーに反例を手順で報告する。
3. 再現しなければ、モデルがコードと食い違っている。表の対応を読み直し、モデルを直す。直したモデルで、`--mutants` がすべて `ok` になることも確かめる。

意図してふるまいを変えたとき（約束そのものを変えるとき）は、README.md と画面の文を先に直し、それに合わせて規則とモデルを直す。
`expected.txt` を書き換えてよいのは、コードで再現を確かめたあとだけである。

## 既知の発見 F1（未修正、2026-12-03）

`expected.txt` の 2 つの `VIOLATED` は、いまのコードが約束を破る道筋である。
`App::skip` は「記録を付けたときに走っていた試行」を覚えるだけなので、その試行がリセット以外で閉じると忘れられ、同じクリアの続きが新しい試行として保存・録画される。
コードで再現した道筋は次の 3 つ（いずれも Windows では録画も始まる）。

1. 記録オフで練習ツールに入り、途中で記録を付ける（「次のリセットから記録する」が出る）。リセットせずにヘッダーでルートを選び直す。次の poll で途中から試行が始まり、キャンプを倒すと保存される（TLC の最短の反例）。
2. 1 と同じく途中で記録を付けたあと、Live Client Data API の取得が 2 秒続けて失敗し（`DISCONNECT_AFTER`）、同じ試合に戻る。
3. 記録オンで試合中に、poll の間（250 ms）に記録を外して付け直す。`set_record_trials(false)` が試行を閉じたので、付けたときの `skip` が `None` になる。

F1 が残っているあいだは、`NotSavedWhileWaiting` と `NotRecordedWhileWaiting` の検査は最短の反例で止まる。
そのため、それより長い道筋でしか起きない新しい破れは見えない。`expected.txt` の反例が変わったときだけ、新しい破れが見える。
F1 が直ったら、2 行を `PASS` にし、`--mutants` が通ることを確かめる。

## 範囲と前提

- 有界である。`RecordTrials.cfg` の値で、クリアは 4 回まで、試行は 6 個まで、ルートのキャンプは 2 つ、`DISCONNECT_AFTER` は 2 回（コードの 8 回と、間に挟まる出来事の順番は同じ）。約 5.6 万状態を全部たどる。
- リセットとゲームの始まりは、次の practice の poll で必ず見つかるとする（`Tracker::is_reset` の検出の正しさは、tracker.rs の fixture のテストが受け持つ）。
- 撃破の時刻、被弾、チャンピオン、試行と録画の結び付け（`stamp_recording`）、終わった試行の削除・付け替え・集計外、アプリの終了は扱わない。
- 録画の窓が見つかるか、録画が途中で壊れるかは、毎回どちらも起こりうるとする。
- 画面の表示（`awaiting_reset` など）は検査していない。
