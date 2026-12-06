# 初回の計測までの状態×操作の表

DESIGN.md「状態×操作の組み合わせ表」の表の 1 つである。
ダウンロードから最初の計測までに画面が出すもの（「はじめに」、リセットを待つ文、お手本がないときの 1 行、完走したときの「この試行をお手本にする」、上部の状態と録画の札）に触れる変更では、この表を写して直し、PR 本文に載せて全マスを確かめる。

2026-12-06 に、入れやすさの小さい直し（リセット待ちの文、はじめに、お手本なしの 1 行と完走したときのボタン、ゲーム待ちの説明、録画の「リセット待ち」）のあとの動きで書いた。
裏側の動き（いつ試行を始め、いつ保存し、いつ録画するか）はこの変更で変えていない。そちらは `recording-trial.md` と TLA+ のモデル（`formal/record-trials`）が受け持つ。

各マスの「確かめ方」は、テストの名前か、手で確かめる手順の番号（K1 など。「手で確かめる手順」の節）である。
TypeScript のテストは `tests/currentview.test.ts`、Rust のテストは `src-tauri/src/lib.rs` の `tests` の関数名で書く。

## 状態

画面の出し分けは `src/currentview.ts` の `currentView`、`statusTitle`、`recordPill` が決める。

| 軸 | 値 | スナップショットの値 |
| --- | --- | --- |
| データ | なし／試行あり | `history` と `current` |
| お手本 | なし／あり（選択中）／あるが選んでいない | `references`、`reference_id` |
| 接続 | ゲーム待ち／接続中／練習ツール以外 | `connected`、`other_mode` |
| 記録 | オン／オフ | `record_trials` |
| 試行 | なし／記録中／リセット待ち／完走／中断 | `current.status`、`awaiting_reset` |
| 録画 | なし／録画中／リセット待ち／録画できない | `recording`、`awaiting_reset` |

表の行は、初回にありうる状態の組み合わせに絞った。

| 行 | 状態 |
| --- | --- |
| A | データなし、お手本なし、ゲーム待ち、記録オン |
| B | 接続中、試行は記録中（試合の始まりから）、お手本なし、録画中 |
| C | 接続中、リセット待ち（試合の途中で開いた）、お手本なし |
| D | 接続中、試行は完走（リセット前）、お手本なし、湧く前の撃破なし |
| E | 接続中、試行は記録中、お手本あり（選択中） |
| F | 練習ツール以外 |
| G | 記録オフ（接続中） |
| H | 前の試行が中断か完走で「これまでの試行」にあり、次の試行を待つ空の表、お手本なし |

## 表

各マスは「画面に出るもの」と「確かめ方」である。— は、その状態でその操作が起こらないか、意味を持たないマスである。

| 行＼操作 | 起動 | 試合に入る | 試合中に開く | キャンプを倒す | リセット | 30 秒早送り | 「この試行をお手本にする」 | 記録オフにする | 閉じる・再起動 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A | 「はじめに」：1 周回れば記録できる、アプリを開いたまま入る、先に入っていたら 1 回リセット、ルートで順を選ぶ、お手本はあとで。ボタン「お手本を作る」は主の塗りでない。上部「ゲーム待ち」に title「練習ツールの試合に入ると『接続中』に変わります」。録画の札なし。<br>`first start shows 「はじめに」…`、`「ゲーム待ち」 says what turns it…`、K1 | B へ。<br>`opening_the_app_at_the_start_of_a_game_records_from_it`、K1 | C へ。<br>`opening_the_app_mid_game_waits_for_the_reset`、K2 | — | — | — | — | 記録オフの文（点線の枠）。`trials off wins over waiting for a reset`、K5 | A のまま。K6 |
| B | — | — | — | 表が埋まる。表の上に「お手本がないので差は出ません。完走したら『この試行をお手本にする』で、次の周から差が出ます」。<br>`without a reference, the table says why…`、`practice_tool_records_a_kill`、K1 | 撃破があれば「これまでの試行」へ移り H。<br>`reset_without_kills_drops_the_trial` ほか（`recording-trial.md`）、K1 | 区切らない。<br>`fast_forward_passive_gold_is_not_a_kill`、K4 | 出ない（完走していない）。`a completed run with no reference offers…`（中断は出さない） | 試行は中断で閉じ、記録オフの文。<br>`turning_trials_off_aborts_the_running_one`、K5 | 走っていた試行は中断で残る。起動後は H（ゲーム待ち）。<br>`round_trips_and_aborts_unfinished_trials`、K6 |
| C | — | — | 現在の試行の場所に「練習ツールで時間をリセットすると、そこから記録します。何も買っていなければ、アイテムを 1 つ買ってからリセットしてください。」、続いて理由。ボタン名はかぎ括弧で断定しない。録画の札「リセット待ち」（点線、title で理由）。<br>`opened mid-game, the current trial says to reset first, then why`、`the reset comes first in English too`、`waiting for a reset shows on the recording pill`、K2 | 保存しない（文はそのまま）。<br>`opening_the_app_mid_game_waits_for_the_reset`、K2 | 検知できれば B（文と「リセット待ち」が消え、録画中）。何も買わずにゲーム内 1:05 より前だと検知されない見込み（未確認）。<br>`opening_the_app_mid_game_waits_for_the_reset`、K2、K3 | 待ちは解けない。K4 | — | 記録オフの文、録画の札なし。<br>`trials off wins over waiting…`、`the recording pill otherwise keeps what it said`、K5 | 起動後、試合中なら C、ロビーなら A か H。<br>`the_wait_is_shown_only_in_the_game`、K6 |
| D | — | — | — | 完走後の増加は数えない。<br>`completed_trial_ignores_later_gains` | 「これまでの試行」へ移り H。ボタンは消える（準備の節の同じ操作は残る）。K1 | 何も変わらない | お手本を作って選ぶ（名前は「お手本」）。表の上の 1 行とボタンが消え、表にお手本の列が出る。<br>`the_running_trial_once_completed_becomes_the_reference`、`once a reference is chosen, the line and the button go`、K1 | 試行は完走のまま残り、記録オフの文。K5 | 完走で残る。お手本を作っていれば、再起動後も選ばれている。K6 |
| E | — | — | — | 差が出る。1 行もボタンも出ない。<br>`once a reference is chosen, the line and the button go`、K1 | 次の試行。差が出る。K1 | 区切らない | 出ない（お手本を選んでいる） | 記録オフの文 | お手本は選ばれたまま。K6 |
| F | 「練習ツール以外」と帯（変更なし）。title なし。<br>`「ゲーム待ち」 says what turns it…`（接続中・ほかのモードで空） | — | 記録しない（変更なし）。<br>`other_modes_record_nothing` | 記録しない | 記録しない | 記録しない | — | 記録オフ | 変更なし |
| G | 記録オフの文、録画の札なし、録画の切り替えは押せない（変更なし）。<br>`trials off wins over waiting…`、`the recording pill otherwise keeps what it said` | 記録オフのまま | 記録オフのまま。付けると C。<br>`turning_trials_on_waits_for_the_next_reset`、K5 | 保存しない | 保存しない | — | 出ない | — | 記録オフのまま。<br>`settings_saved_before_the_trial_switch_keep_recording_trials` |
| H | ゲーム待ち。お手本がない、または選んでいないので、空の表の上に 1 行（選んでいないときは「上部の『お手本』で選ぶと差が出ます」）。<br>`without a reference…`、`references there but none chosen points at the header's picker` | B と同じ | C と同じ | B と同じ | 撃破がなければ捨てる | 区切らない | 現在の試行にはない。準備の節の「この試行をお手本にする」から作れる（変更なし） | 記録オフの文 | 変更なし |

## 確かめないマス

- C の「何も買わずにゲーム内 1:05 より前のリセット」は、検知されないという推論（`tracker.rs` の `reset_causes`）をテストでは確かめない。実機の診断の記録で確かめる（K3）。検知の条件はこの変更で変えていない。
- 練習ツールのリセットのボタンの日英の表示名は、実機で確かめるまで文に書かない。オーナーが実機で確かめる。
- インストーラの英語は、英語の Windows で開くか、CI の成果物の中身で確かめる（K7）。日本語の Windows では日本語が出ることも同じ手順で見る。

## 手で確かめる手順

Kiba（Windows と LoL のある PC）で行う。日本語と英語は、フッターの「言語」で切り替えて両方見る。

- K1（本筋）：データを消した状態で起動し、「はじめに」の文と、ボタンが主の塗りでないことを見る。「ゲーム待ち」にカーソルを合わせて説明を読む。アプリを開いたまま練習ツールで試合に入り、「接続中」と空の表、表の上の 1 行を見る。6 キャンプを回り、完走したら表の下の「この試行をお手本にする」を押す。お手本が「お手本」の名前で選ばれ、1 行とボタンが消えることを見る。リセットして次の周を回り、差が出ることを見る。
- K2（試合中に開く）：アプリを閉じて練習ツールの試合に入り、ゲーム内 0:30 を過ぎてからアプリを開く。現在の試行の文が「練習ツールで時間をリセットすると」で始まること、録画の札が「リセット待ち」であることを見る。キャンプを 1 つ倒しても記録しないことを見る。アイテムを 1 つ買ってからリセットし、文と「リセット待ち」が消えて「録画中」になることを見る。
- K3（何も買わずにリセット）：K2 と同じく試合中に開き、何も買わずにゲーム内 1:05 より前にリセットする。記録が始まるかを見て、「診断情報を書き出す」で書き出して添える。
- K4（30 秒早送り）：K2 の待っているあいだに 30 秒早送りし、文が変わらないことを見る。
- K5（記録オフ）：K2 の待っているあいだに「記録」の印を外し、記録オフの文になり、録画の札が消えることを見る。印を付け直し、リセット待ちに戻ることを見る。
- K6（再起動）：K1 のあとアプリを閉じて開き直し、お手本が選ばれたままで、表の上の 1 行が出ないことを見る。試合中に開き直したときは K2 の文が出ることを見る。
- K7（インストーラ）：PR の CI の成果物 `jungle-lap-windows` の setup.exe を開く。英語の Windows では英語、日本語の Windows では日本語で出ることを見る。英語の Windows がなければ、7-Zip で setup.exe を開き、`[NSIS].nsi` に English（1033）の言語の文字列があることを見る。
