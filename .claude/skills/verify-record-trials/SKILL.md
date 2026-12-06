---
name: verify-record-trials
description: "Jungle Lap の「記録」の約束（記録オフのあいだと、試合の途中で記録を付けてから次の時間リセットまでは、試行を保存せず録画もしない）と、保存される試行の開始が直近の時間リセットの時刻であることを、TLA+ のモデル formal/record-trials で検査する。src-tauri/src/lib.rs の App::observe・App::record・App::set_record_trials・App::tracked・App::select_route、tracker.rs の Tracker::feed・close・disconnect・set_route、capture/mod.rs の Recorder::sample・stop、または poll の順番を変えるときに使う。画面が録画と試行を読み直す流れ（src/statechanged.ts、src/reviewsession.ts の ReviewSession、src/review.ts の起動、src/ownvideo.ts の refreshRecorded、src/reviewvideo.ts、src-tauri/src/changes.rs）を変えるときも、同じ run.sh で ReviewScreen.tla を検査する。"
---

# 「記録」の約束を検査する

## 約束と害

約束は README.md の「使い方」6 と画面の文（src/main.ts の「次のリセットから記録する」）である。

- 「記録」を外しているあいだは、試行を保存せず、録画もしない。
- 試合の途中で付けると、次の時間リセットから記録し、録画も始める。ゲームに接続していないときに付けたなら、次のゲームの始まりから記録する。

破れると、利用者が集計に入れないと決めた練習（別ルートの試しなど）や、途中から始まったクリアが store.json に試行として入り、自己ベスト・平均・推移を汚す。
録画は、利用者が止めたつもりのあいだにビデオフォルダへ書かれる。

もう 1 つはオーナーが 2026-12-05 に決めた約束（PR #16）である。

- 保存される試行の開始は、その試行の撃破より前の直近の時間リセット（またはゲームの始まり）の時刻である。開始がリセットより遅れることも早まることもない。

破れると、殴り始め・撃破・区間がリセットからではなく途中から測られ、実際より速い時刻が自己ベストや平均に入る。湧く前の判定も途中から測るので、本当の撃破が捨てられ、キャンプ名がずれる（Kiba の 16:40 と 16:47 の試行）。

モデルではこれを 4 つの規則にしている（`formal/record-trials/RecordTrials.tla` の末尾）。

| 規則 | 一文で |
| --- | --- |
| `NotSavedWhileWaiting` | 記録オフのあいだに見たクリアと、途中で記録を付けたクリアの試行は保存しない |
| `NotRecordedWhileWaiting` | そのクリアのあいだは録画しない |
| `RecordingOnlyWhileOn` | 記録オフのあいだは録画しない |
| `StartsAtTheReset` | 保存される試行は、そのクリアのリセットかゲームの始まりのあと最初の poll で始まった試行である |

`StartsAtTheReset` のために、モデルは試行に `onTime`（`Fresh` で、その poll がリセットのあと最初の poll か、つまり `resetUnseen` か）を持たせ、そうでない試行を保存したら `savedLate` を立てる。
`Trial::started_at` は試行を始めた poll の `gameTime`（`Tracker::start(s.game_time)`）なので、「リセットのあと最初の poll で始まった」が「開始がリセットの時刻」にあたる。
試行の撃破は、その試行を始めた clear の poll でしか足されない（次のリセットを見た poll で `feed` が閉じる）ので、「撃破より前の直近のリセット」はその clear のリセットである。

## いつ使うか

次のどれかを変える差分では、マージの前に検査を流す。

| モデルの部分 | コード |
| --- | --- |
| `Init` | `App::new`（起動したときの `skip` と `last_game_time`） |
| `PollPractice` | `src-tauri/src/lib.rs` の `App::observe` の `Reading::Practice` の枝（`new_game`、`GAME_START_WITHIN` で `skip` を立てる箇所、`skip` を解く箇所を含む）、`Tracker::feed`（`is_reset`・`start`・`push_kill`）、`Recorder::sample`、`Tracker::stamp_*` |
| `PollOther`、`PollFails`、`Disconnect` | `App::observe` の `OtherMode` と `Err` の枝、`DISCONNECT_AFTER`、`Tracker::disconnect`、`Recorder::stop` |
| `TurnTrialsOn`、`TurnTrialsOff` | `App::set_record_trials`、`App::skip`、`App::last_game_time`（モデルの `lastGame`） |
| `ChooseRouteEmpty`、`ChooseRouteCloses` | `App::select_route`（`select_route`・`save_route`・`reorder_route` のコマンドから呼ばれる）、`Tracker::set_route` の 2 つの枝（撃破も保留の金もない試行を残す枝と、閉じる枝） |
| `TurnRecordingOn`、`TurnRecordingOff` | `set_recording` のコマンド |
| `SplitByHand`、`UndoSplit` | `manual_split`・`undo_split` のコマンド、`Tracker::manual_split`・`undo` |
| `SavesWaiting`、`SavesLate`、`KeepsClosed`、`KeepsRunning`、`KeepSkip`、`Recorded` | `App::record`、`App::recorded`、`App::tracked`、`Store::upsert_trial` |
| `Close`、`Fresh`（`onTime` を含む） | `Tracker::close`、`Tracker::start`（`started_at` に poll の `gameTime` を入れる） |

モデルの 1 歩は、`Mutex<App>` を取ってから離すまでの 1 回の呼び出しにあたる（poll の 1 回か、コマンドの 1 回）。
ロックの外に処理を出す変更や、1 回の呼び出しを 2 回に分ける変更は、モデルの歩みの切り方そのものを変えるので、モデルを直してから検査する。

最後にモデルがコードを表していると確かめたのは、PR #20（診断の記録を足した PR）が main に入れたコミット（sync commit）である。
#20 は表の関数に記録の呼び出しを足しただけで、`skip` の値、試行の保存、録画、1 回の呼び出しの切り方は変えていない（`Tracker::disconnect` は終わりの理由を受け取るが、ふるまいは同じ）。
PR は squash merge するので、PR ブランチのコミットは main に残らない。sync commit は SHA ではなく PR の番号で書き、main のコミットの題の末尾の `(#20)` から引く。
次のコマンドで、それ以降に上の表のファイルが変わったかを見る（main を最新にしてから流す）。

```sh
git diff --stat "$(git log --format=%H -1 --grep='(#20)$' origin/main)" -- src-tauri/src/lib.rs src-tauri/src/tracker.rs src-tauri/src/capture/mod.rs
```

`git log` が何も出さないとき（PR がまだ main に入っていないとき）は、PR ブランチの先頭と比べる（`git fetch origin pull/20/head` で取れる）。

変わっていたら、表の関数の変更を読み、モデルの対応する部分と食い違っていないかを確かめる。
確かめ終えたら、確かめた変更を入れた PR の番号に、この節の `#20` を進める。確かめずに進めない。

## 流し方

```sh
./formal/record-trials/run.sh            # 4 つの規則と画面のモデル（約 5 分）
./formal/record-trials/run.sh --mutants  # 壊した版が落ちることも見る（約 11 分）
./formal/record-trials/run.sh --large    # 画面のモデルを試行 2・録画 2・選択 2 で、「読み直す」をいつでも押す（手元で、1 時間を超える）
```

画面のモデル（`ReviewScreen.tla`）が何を調べるかは `docs/state-matrix/recording-trial.md` の「モデルが守るもの」に書いた。
画面の 2 つの部分（`main.ts` と `review.ts`）は別々に調べる（定数 `Windows`）。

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

## 発見 F1（2026-12-03 に見つけ、同じ日に直した）

直す前の `App::skip` は「記録を付けたときに走っていた試行の id」だった。
その試行がリセット以外で閉じると忘れられ、同じクリアの続きが新しい試行として保存・録画された。
道筋は次の 3 つで、いまは `src-tauri/src/lib.rs` の `mod tests` に同じ順番のテストがある。

1. 記録オフで練習ツールに入り、途中で記録を付けてから、リセットせずにルートを選び直す（`choosing_a_route_while_awaiting_the_reset_keeps_waiting`）。
2. 途中で記録を付けたあと、API の取得が `DISCONNECT_AFTER` 回（数秒、2〜10 秒ほど）続けて失敗し、同じ試合に戻る（`a_dropout_while_awaiting_the_reset_keeps_waiting`）。
3. 記録オンの試合中に、poll の間に記録を外して付け直す（`trials_off_and_on_between_polls_wait_for_the_reset`）。

いまの `App::skip` は「次のリセットか別の試合まで待つ」という印で、試行とは結び付いていない。
付けたときに `App::last_game_time` があれば（その試合を見てから別のモードに移っていなければ、切断のあいだも）立つ。
解くのは、tracker がリセットで試行を替えたとき、`gameTime` が前の poll より戻ったとき（別の試合）、別のモードを読んだとき、記録を外したときである。
直す前の動きは、モデルの `Mutation = "forget_skip"` で再現でき、`--mutants` が F1 と同じ反例で落ちることを確かめる。

## ルートの選び直しで試行を閉じない（2026-12-05）

リセットのあと、最初の撃破の前にルートを選び直すと、`Tracker::set_route` が撃破のない試行を捨てて `prev` を忘れていた。
そのため、次の poll から新しい試行が始まり、開始がリセットより遅れた（Kiba の 16:47 で 17.3 秒、16:40 で 46.4 秒）。
いまの `set_route` は、実行中の試行に撃破も保留の金もなければ、閉じずにルートだけを替えて `prev` を残す。選び直す前の被弾（`first_hit`）は前のルートのキャンプのものとして捨てる。撃破か保留の金があれば今までどおり閉じる。
閉じる枝で次の poll が `prev` なしに試行を始めても `skip` を下ろさないことは、`choosing_a_route_after_a_kill_while_awaiting_the_reset_keeps_waiting` が確かめる。
モデルでは、`skip` を解くのはリセットを見た poll（`isReset`、`prev` がある poll）だけである。コードのこの守り（`App::observe` の `before.is_some()`）を外した版が `Mutation = "reset_on_fresh_start"` で、`StartsAtTheReset` と `NotSavedWhileWaiting` を破る。
モデルも同じ 2 つの枝を `ChooseRouteEmpty`（撃破のない試行を残す。`cur`・`hasPrev`・`savedWaiting`・`savedLate` を変えない）と `ChooseRouteCloses`（撃破か保留の金 `extra` がある試行を閉じる）に分けた。
直す前の動きは `Mutation = "route_drops_trial"`（`ChooseRouteEmpty` でも試行を捨てて `prev` を忘れる）で再現でき、`StartsAtTheReset` が次の反例で落ちる。

`Initial GameStarts PollPractice ChooseRouteEmpty PollPractice PollPractice`

16:47 の手順で言うと、時間リセット（`GameStarts`）→ リセットのあとの poll で試行が始まる（`PollPractice`）→ 店でルートを blue-6 に選び直し、撃破のない試行が捨てられる（`ChooseRouteEmpty`）→ 次の poll が `prev` なしに試行を始める（17.3 秒遅れ。`PollPractice`）→ ブルーを倒した poll で、その試行が保存される（`PollPractice`）。
コードの側では、`src-tauri/src/lib.rs` の `choosing_a_route_after_the_reset_keeps_the_reset_as_the_start` が同じ手順を実データの値で確かめる。

## 発見 F2（2026-12-05 に見つけ、同じ PR #16 で直した）

`StartsAtTheReset` を足したとき、PR #16 の途中のコードでも破れた。

`Initial GameStarts PollPractice ChooseRouteCloses PollPractice PollPractice`

手順：時間リセットのあと試行が始まる → キャンプの金が入り、撃破にまだならない（保留の金）うちにルートを選び直す → `set_route` は閉じる枝に入り、保留の金を撃破にしてその試行を保存し、`prev` を忘れる → 次の poll がリセットなしに新しい試行を始める → そのあとの撃破で、クリアの途中から始まった試行が保存される。
撃破のあとに選び直したときと、API の取得が `DISCONNECT_AFTER` 回続けて失敗して同じ試合に戻ったときも、同じ道筋になる。
どれも PR #16 より前からある動きで、16:47 の道筋（`ChooseRouteEmpty`）とは別である。

いまは、閉じる枝の `App::select_route`（試行が走っていて、閉じられたとき）と、試合の途中の切断（`App::last_game_time` があるときの `DISCONNECT_AFTER` 回目の失敗）で `App::skip` を立てる。
閉じた試行（保留の金の撃破を含む）は、立てる前に前のルートで保存する。
`skip` は今までどおり、リセット、別の試合（`gameTime` の戻り）、別のモード、記録を外したときに解ける。そのあいだは保存も録画もしない。
コードの側では `a_route_change_that_closes_the_trial_waits_for_the_reset`（開始 0.0 と 71.0 の並びで、71.0 の試行を保存しない）と `a_dropout_in_the_middle_of_a_clear_waits_for_the_reset` が確かめる。
モデルの側では、印を外した版 `no_wait_after_route`（`ChooseRouteCloses` で `skip` を立てない）と `no_wait_after_dropout`（`PollFails` で立てない）が、それぞれ上の反例と `Initial GameStarts PollPractice PollFails PollFails PollPractice PollPractice` で `StartsAtTheReset` を破る。

切断のあいだに時間リセットをした場合、戻った最初の poll は `prev` がないのでリセットとみなさず、そのクリアは次のリセットまで記録しない（保存しない側に倒れる）。
つまり、切断のあとは、次のリセットを見るまで記録しない。

## アプリを試合の途中で開く（2026-12-05、PR #16 のレビューで直した）

`Init` には、ゲームのない状態のほかに、練習ツールの試合の最初のクリアの途中で開く状態（`mode = "practice"`、`clear = 1`、`game = 1`、`resetUnseen = FALSE`）がある。
直す前のコードでは、起動のあと最初の poll が `prev` なしに試行を始め、`skip` を立てなかったので、途中から始まった試行が保存された。

`Initial PollPractice PollPractice`

いまは、試合の最初の poll（`App::last_game_time` がない）の `gameTime` が `GAME_START_WITHIN`（5 秒）より大きければ、`App::skip` を立てる。
練習ツールの時間リセットは `gameTime` を戻さないので、最初の poll がリセットの直後かは見分けられない。立てる側に倒す。
モデルでは、この判定を `PollPractice` の `pastStart` で表す。最初の poll で、リセットもゲームの始まりもまだ見ていない（`~resetUnseen`）なら必ず真、そうでなければどちらもありうる。
印を外した版 `no_wait_at_launch` が上の反例で `StartsAtTheReset` を破る。
コードの側では `opening_the_app_mid_game_waits_for_the_reset` と `opening_the_app_at_the_start_of_a_game_records_from_it` が確かめる。

## 範囲と前提

- 有界である。`RecordTrials.cfg` の値で、クリアは 4 回まで、試行は 6 個まで、ルートのキャンプは 2 つ、`DISCONNECT_AFTER` は 2 回（コードの 8 回と、間に挟まる出来事の順番は同じ）。約 20 万状態を全部たどる。
- 時刻は扱わない。`StartsAtTheReset` の「開始がリセットの時刻」は「リセットのあと最初の practice の poll で始まった」で表す。リセットとその poll のあいだの時間（遅い poll、`DISCONNECT_AFTER` 回に届かない失敗）は、開始の遅れとして見えない。`reset_tolerance` 以内の時刻の戻りも扱わない。
- `StartsAtTheReset` は、リセットを見たのに試行を始め直さない誤り（開始が早まる側）を、「リセットとゲームの始まりは、次の practice の poll で必ず見つかる」という前提に任せている。モデルでは、リセットを見た poll は必ず試行を始め直す。
- 手で付けた撃破（`SplitByHand`）が、ゲームのリセットのあと次の poll より前に押された場合、その撃破は新しいクリアのものだが、モデルはその試行を前のクリアの試行として数える（アプリからはまだリセットが見えないため）。
- リセットとゲームの始まりは、次の practice の poll で必ず見つかるとする（`Tracker::is_reset` の検出の正しさは、tracker.rs の fixture のテストが受け持つ）。
- 新しい試合の最初の poll の `gameTime` は、前の試合の最後の poll より `reset_tolerance` 以上小さいとする（`App::observe` の `new_game`）。前の試合を 1 秒以内に抜けた場合は、この前提が崩れ、次の試合が最初のリセットまで記録されない（保存しすぎる側には倒れない）。F2 の直しのあとは、試合を閉じて（切断として）次の試合に入ったときも、この前提で `skip` が解ける。
- 撃破の時刻、被弾、チャンピオン、試行と録画の結び付け（`stamp_recording`）、終わった試行の削除・付け替え・集計外、アプリの終了は扱わない。
- 録画の窓が見つかるか、録画が途中で壊れるかは、毎回どちらも起こりうるとする。
- 試合の最初の poll の `gameTime` は、ゲームの始まりの poll なら `GAME_START_WITHIN` 以下、試合の途中で開いたなら `GAME_START_WITHIN` より大きいとする（`pastStart`）。ゲームの始まりから 5 秒より遅れて最初の poll が届いた場合は、最初のリセットまで記録しない（保存しすぎる側には倒れない）。
- 画面の表示（`awaiting_reset` など）は検査していない。`awaiting_reset` は、練習ツールの試合に接続しているあいだだけ真になる（`the_wait_is_shown_only_in_the_game`）。
