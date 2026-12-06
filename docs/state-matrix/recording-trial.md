# 録画と試行の状態×操作の表

DESIGN.md「状態×操作の組み合わせ表」の最初の表である。
録画と試行の状態に触れる変更では、この表を写して直し、PR 本文に載せて全マスを確かめる。

2026-12-06 に main の 127e902 のコードを読んで書き、同じ日に #33 と、食い違いを直した PR のあとの動きに書き直した。
各マスの「確かめ方」は、テストの名前か、手で確かめる手順の番号（K1 など。「手で確かめる手順」の節）である。
テストの名前は、Rust は `src-tauri/src/` の下のモジュールとテスト関数、TypeScript は `tests/` の下のファイルとテストの名前で書く。

## 状態

録画の状態は、試行が結び付いた録画（`Trial::recording`）の状態である。
試行は始まったときに作られていた録画に 1 度だけ結び付く（`Tracker::stamp_recording`）。

| 録画 | 意味 | コード |
| --- | --- | --- |
| なし | 試行に録画がない。録画がオフ、Windows 以外、録画を始められなかった、容量の上限で古い録画が消えた | `trial.recording` が `None`、または `recording::load` が読めない |
| 録画中 | 結び付いた録画をいま作っている。`video.mp4` はまだ閉じておらず、再生できない | `Recorder::making` の id と同じ。`RecordingView::live` が真 |
| 閉じた | 録画が終わり、`video.mp4` を閉じた | `status` が `"ready"` |
| 失敗 | 録画の途中で取り込みか書き出しが失敗した。アプリが落ちて `"recording"` のまま残ったものも含む | `Recorder::sample` の `failure()`、`Active::finish` の `Err`、`status` が `"recording"` のまま録画中でない |

| 試行 | 意味 | コード |
| --- | --- | --- |
| 記録中 | 走っている試行（現在の試行） | `TrialStatus::InProgress`、`Tracker::current` |
| 完走 | 全キャンプを倒して終わった。次の時間リセットまでは現在の試行のまま | `TrialStatus::Completed` |
| 中断 | 途中で終わった（時間リセット、ゲームを抜けた、記録をオフにした、アプリを閉じた） | `TrialStatus::Aborted` |

記録中の試行は録画の状態によらず同じ動きなので、各表で 1 行にまとめる。

## 裏側からの知らせ

裏側（Rust）は、状態が変わるたびに `state-changed` イベントで、何が変わったか（試行、録画、ルート、お手本）と、いま作っている録画を知らせる（`src-tauri/src/changes.rs`）。
画面はスナップショットの差から推し量らず、このイベントを受けて読み直す（`src/statechanged.ts`）。
表の「今」の多くは、このイベントで読み直す動きである。

## 操作の列を試すテスト

この表のマスは、人が思い付いた 1 つの組み合わせを確かめる。
表にない並び（録画中に失敗してから再起動し、別のルートで撃破を取り消す、など）は、操作の列をランダムに作るテストが受け持つ（DESIGN.md「操作の列を試すテスト」）。

| テスト | 流す操作 | 毎回確かめること |
| --- | --- | --- |
| `modeltest::random_operations_keep_the_app_and_what_the_window_is_told_right`（Rust、proptest） | ゲームが始まる、撃破、時間リセット、ほかのモード、接続が切れる、手動の区切り、取り消し、記録のオンとオフ、録画のオンとオフ、ゲームの窓の有無、録画を始められない、録画が途中で失敗する、容量の上限、試行を消す・統計から外す・別のルートへ移す、ルートを作る・選ぶ・名前を変える・並べ替える・消す、お手本を作る・選ぶ・直す・消す、アプリの再起動 | 試行、ルート、お手本、録画のフォルダーと状態、いま作っている録画、記録を待っているか、レビューの一覧と録画のある試行がモデルと一致する。画面が読む結果（一覧、録画のある試行、開いている試行のレビュー）が変わったら、それを読み直させる `state-changed` が出ている |
| `reviewsession.test.ts` の「the review ends up showing what the app has, whatever order the answers come in」（TypeScript、fast-check） | 試行が終わる・消える、録画が始まる・閉じる・容量の上限で消える、お手本が変わる、それぞれの知らせ、試行を選ぶ、「読み直す」、読み込みの失敗、動画の再生の失敗。答えが返る順番もランダム | 落ち着いたあと、一覧と開いている試行が裏側の最新と一致し、最後に選んだ試行を出し、閉じた録画の動画を読み込んでいて、失敗した読み込みの URL が残っていない |

このテストで見つけて直した食い違いは、「食い違い」の 7〜13 である。

## 操作

| 操作 | この表で指すもの |
| --- | --- |
| 選ぶ | 「録画で見直す」の選択欄で選ぶ。「これまでの試行」の「録画で見る」や自分の時刻を押す |
| 読み直す | 「録画で見直す」の「読み直す」ボタン（`review-refresh`） |
| 消す | 「これまでの試行」で試行を消す。録画を消す画面はないので、録画は容量の上限で古いものが消える（`capture::clean_up`）ときを指す |
| 画面を移る | ヘッダーでルートを替える、ルートの名前を変える。推移や「これまでの試行」から別の試行を開き、同じ録画の試行に戻る |
| アプリを再起動 | アプリを閉じて開き直す。落ちたときも含む |
| ゲームを途中で抜ける | 試合を抜ける、ロビーに戻る、ほかのモードに移る、接続が切れる（`Tracker::disconnect`、`Recorder::stop`） |

## 表

すべてのマスで「今」と「あるべき」が一致する（✅）。
直す前に食い違っていたマスには、「食い違い」の節の番号を付けた。

### 選ぶ

| 録画＼試行 | 記録中 | 完走・中断 |
| --- | --- | --- |
| なし | 選択欄に出ない（`finished` が偽）✅。確かめ方：`review::picker_lists_the_selected_routes_trials_and_the_open_one` | 選択欄に出ない。「録画で見る」から開くと、録画がない理由と前後の録画を出す ✅。確かめ方：`review::picker_leaves_out_trials_without_a_recording`、`reviewtext.test.ts` |
| 録画中 | 同上 ✅ | 選べるが再生せず、「録画中。ゲームを終えて録画が閉じると、ここで再生できる」と出す（#33）✅1。同じ録画の 2 つ目以降の試行も、timeline を聞かれるたびに読み直すので、開始と区間の位置が付く ✅2。録画が読めるようになった時点でも知らせる ✅9。確かめ方：`capture::tests::the_recording_being_made_is_told_once_it_can_be_read`、`reviewvideo.test.ts` の「a recording being made is not loaded」、`review::the_recording_being_made_is_read_again_so_later_trials_in_it_get_a_span`、K1 |
| 閉じた | 同上 ✅ | 選んで再生できる ✅。続けて選んでも最後に選んだ試行を出す ✅11 ✅12。次の試行が保存されると区間の終わりを読み直す ✅7。確かめ方：`reviewvideo.test.ts` の「reading again loads the file again」、`reviewsession.test.ts`、`modeltest`、K2 |
| 失敗 | 同上 ✅ | 再生に失敗したら「録画を再生できません。…」と出し、次に選んだときに新しい URL で読み込み直す ✅3。落ちて `"recording"` のまま残った録画は、断片化した mp4 なので読めたところまで再生できる。確かめ方：`reviewvideo.test.ts` の「a load that failed is not kept」、K3 |

### 読み直す

| 録画＼試行 | 記録中 | 完走・中断 |
| --- | --- | --- |
| なし | 開けないので一覧だけ読み直す ✅。確かめ方：K2 | 録画を探し直し（`rescan`）、見つかれば開く ✅。確かめ方：`review::recordings_are_read_again_when_the_recorder_starts_or_finishes_one` |
| 録画中 | 同上 ✅ | timeline を読み直し、録画中のあいだは「録画中」と出したまま ✅4。確かめ方：`reviewvideo.test.ts` の「a recording being made is not loaded, however often it is shown」 |
| 閉じた | 同上 ✅ | 動画も新しい URL で読み込み直す（#33）✅4。確かめ方：`reviewvideo.test.ts` の「reading again loads the file again under a new URL」 |
| 失敗 | 同上 ✅ | 新しい URL で読み込み直し、だめならまた理由を出す ✅4。確かめ方：同上、K3 |

### 消す

| 録画＼試行 | 記録中 | 完走・中断 |
| --- | --- | --- |
| なし | 消せない（`error.currentTrialEdit`）✅。確かめ方：`tests::the_running_trial_can_be_neither_deleted_nor_moved` | 試行が消え、裏側の知らせで「録画で見直す」も読み直して閉じる ✅。確かめ方：`tests::the_window_is_told_what_changed_once`、`statechanged.test.ts`、K4 |
| 録画中 | 同上 ✅ | 試行だけ消え、録画は残って作り続ける ✅。確かめ方：K4 |
| 閉じた | 同上 ✅ | 試行が消え、録画のファイルは残る ✅。開いている試行の録画が容量の上限で消えると、裏側が録画の変化を知らせ、画面が読み直して「録画なし」にする ✅5。確かめ方：`statechanged.test.ts` の「the open trial is read again when its recording may have changed or gone」、K5 |
| 失敗 | 同上 ✅ | 閉じたと同じ ✅5 |

### 画面を移る

| 録画＼試行 | 記録中 | 完走・中断 |
| --- | --- | --- |
| なし | 開けない ✅ | ルートを替えると、裏側の知らせで一覧が絞り直され、開いている試行はほかのルートの群に残る ✅。ルートの名前を変えると、開いている試行も読み直して新しい名前を出す ✅10。確かめ方：`statechanged.test.ts` の「the review reads its list again for trials, recordings and the route」「the open trial is read again when its recording may have changed or gone, or the references did」、`tests::the_window_is_told_what_changed_once`、`modeltest` |
| 録画中 | 同上 ✅ | 同じ録画の別の試行に移っても再生せず「録画中」と出す。録画が閉じると裏側が知らせ、開いている試行を読み直して再生できる ✅4。確かめ方：`statechanged.test.ts` の「a recording shown as being made is read again from the trial's start once it closes」、K1 |
| 閉じた | 同上 ✅ | 同じ録画の試行の間は読み込み直さずに位置だけ移る（録画が閉じていれば URL を使い回してよい）✅。確かめ方：`reviewvideo.test.ts` の「once it closes, the same file is loaded without a restart」 |
| 失敗 | 同上 ✅ | 一度失敗した URL を使い回さず、移った先で読み込み直す ✅4。確かめ方：`reviewvideo.test.ts` の「a load that failed is not kept」 |

### アプリを再起動

| 録画＼試行 | 記録中 | 完走・中断 |
| --- | --- | --- |
| なし | 記録中の試行は中断として読み込む（`Store::load`）✅。確かめ方：`store::round_trips_and_aborts_unfinished_trials` | そのまま読む。次の試行の id は保存済みと重ならない ✅13。確かめ方：`tests::trial_ids_after_a_restart_never_land_on_saved_ones` |
| 録画中 | ふつうに閉じれば `RunEvent::Exit` で録画を閉じ、試行は中断になる ✅。確かめ方：K6 | 同じく録画を閉じるので、次に開くと再生できる ✅。確かめ方：K6 |
| 閉じた | 同上 ✅ | 再生できる ✅ |
| 失敗 | 試行は中断になる ✅ | 落ちて `"recording"` のまま残った録画は読めるところまで読み、再生できなければ理由を出す ✅3。確かめ方：`recording::unfinished_recording_is_read_as_far_as_it_goes`、K3 |

### ゲームを途中で抜ける

| 録画＼試行 | 記録中 | 完走・中断 |
| --- | --- | --- |
| なし | 撃破があれば中断として残し、なければ捨てる ✅。撃破をすべて取り消した試行も残さない ✅8。確かめ方：`tests::leaving_the_practice_tool_closes_the_trial`、`tests::undoing_the_only_kill_drops_the_saved_trial` | 変わらない ✅ |
| 録画中 | 試行は中断になり、録画は閉じる ✅。確かめ方：`tests::leaving_the_practice_tool_closes_the_trial` | 録画が閉じると、裏側が `state-changed`（録画、いま作っている録画なし）を知らせ、画面は開いている試行を読み直して、試行の開始で止めて再生できるようにする ✅4 ✅6。確かめ方：`changes::each_change_is_told_once_with_what_changed`、`statechanged.test.ts`、K1 |
| 閉じた | 同上 ✅ | 変わらない ✅ |
| 失敗 | 同上 ✅ | 変わらない ✅ |

## 食い違い

| # | どこ | 直す前 | 直したあと | 直した PR |
| --- | --- | --- | --- | --- |
| 1 | 選ぶ × 録画中 × 完走・中断 | 閉じていない `video.mp4` を渡し、再生できないことを言わない | 再生せず「録画中」と出す | #33 |
| 2 | 選ぶ × 録画中 × 完走・中断 | `ReviewState` が録画中の録画を一度読むと timeline を読み直さず、同じ録画の 2 つ目以降の試行に区間の位置が付かない | 録画中の録画は聞かれるたびに読み直す（`ReviewState::refresh` の `making`） | この PR |
| 3 | 選ぶ・再起動 × 失敗 × 完走・中断 | 壊れた動画でも何も言わない | `video` の `error` で理由を出し、次に選んだときに読み込み直す | この PR |
| 4 | 読み直す・画面を移る・ゲームを抜ける × 録画中・失敗 | 同じ URL なら `src` を入れ直さない | 読み直しと、録画が閉じたときに新しい URL で読み込む。失敗した読み込みは使い回さない | #33、この PR（失敗のとき） |
| 5 | 消す × 閉じた・失敗 × 完走・中断 | 容量の上限で録画が消えても、開いている画面は読み直さない | 裏側が `state-changed` で知らせ、画面が読み直す | この PR |
| 6 | ゲームを抜ける × 録画中 × 完走・中断 | 画面がスナップショットの差（`recordedAskKey`）から録画の変化を推し量る | 裏側が `state-changed` で知らせる | この PR |
| 7 | 選ぶ × 閉じた・失敗 × 完走・中断 | 次の試行が最初に保存されると、前の試行の区間の終わり（`review::next_start`）が変わるのに知らせない | 試行が最初に保存されたときも試行の変化を知らせる | 操作の列を試すテストの PR |
| 8 | 選ぶ × なし × 記録中 | 撃破を 1 つだけ取り消すと、取り消した撃破を持つ試行が保存されたまま残り、再起動で中断として残る | 撃破のない試行は保存から消し、知らせる | 同上 |
| 9 | 選ぶ × 録画中 × 完走・中断 | 録画が読めるようになる（timeline が 2 件になる）のは録画の開始より後なのに知らせず、前後の録画や録画のある試行が古いまま | 録画が読めるようになったときも録画の変化を知らせる（`Active::readable`） | 同上 |
| 10 | 画面を移る × なし × 完走・中断 | ルートの名前を変えても、開いている試行（録画なしの説明に出るルートの名前）を読み直さない | ルートの変化でも開いている試行を読み直す | 同上 |
| 11 | 選ぶ × すべて × 完走・中断 | 続けて 2 つ選ぶと、答えが逆の順に返ったとき、前に選んだ試行が残る | 後から聞いた読み込みより前の答えは捨てる（`ReviewSession::answer`） | 同上 |
| 12 | 選ぶ × すべて × 完走・中断 | 選んだ試行の読み込みが失敗すると、裏側の知らせがあっても読み直さない | 最後に選んだ試行（`ReviewSession::target`）を、知らせのたびに読み直す | 同上 |
| 13 | アプリを再起動 × すべて | 再起動後の試行の id が起動時刻から始まり、時計が戻ると保存済みの試行の id と重なって上書きする。ルートとお手本の id も同じミリ秒や時計の戻りで重なる | 試行の id は保存済みの最大より大きくし、ルートとお手本の id は使われていない値まで進める | 同上 |

## 手で確かめる手順

Windows の実機で、録画をオンにして練習ツールで確かめる。

- K1：試合中に 2 回時間リセットして 2 つの試行を終え、「録画で見直す」で 2 つ目を選ぶ。「録画中」と出ること。ゲームを抜けると、再起動せずに 2 つ目の試行の開始で止まった動画が出て、区間の位置（再生位置の行）が付くこと。
- K2：閉じた録画の試行を選んで再生し、「読み直す」を押す。動画が読み込み直され、再生できること。
- K3：閉じた録画のフォルダーの `video.mp4` を、アプリを閉じたうえで中身のない別のファイルに置き換え、アプリを開いてその試行を選ぶ。「録画を再生できません。…」と出ること。元のファイルに戻して選び直すと再生できること。
- K4：「録画で見直す」で試行を開いたまま、「これまでの試行」でその試行を消す。「見直していた試行を消した」と出て、選択欄から消えること。録画中の試行でも録画は続くこと。
- K5：録画を 1 本作ってアプリを閉じ、データファイル（`store.json`）の `settings.recording.max_total_gb` を、ほかの録画を消したうえでその録画のフォルダーの大きさより少し大きく（GB 単位）して開き直す。1 本目の試行を「録画で見直す」で開いたまま、もう 1 本録画を作る。2 本目が始まって 1 本目が消えたとき、開いている画面が「録画なし」の説明に変わること。
- K6：録画中にアプリを閉じて開き直す。試行が中断として残り、録画が再生できること。
