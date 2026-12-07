# 初回の計測までの状態×操作の表

DESIGN.md「状態×操作の組み合わせ表」の表の 1 つである。
ダウンロードから最初の計測までに画面が出すもの（「はじめに」、リセットを待つ文、お手本がないときの 1 行、完走した試行をお手本にするボタン、上部の状態と録画の札）に触れる変更では、この表を写して直し、PR 本文に載せて全マスを確かめる。

2026-12-06 に、入れやすさの小さい直し（PR #43）のあとの動きで書き、同じ日のレビューの指摘で行と列を足した。
2026-12-07 に、その続きの直し（ボタン名「試合をリセット」、「練習ツール以外」の帯のモード名、帯の常体）で文を直し、「練習ツール以外・記録オフ・リセット待ちの帯と文」の節を足した。同じ日のレビューの指摘で、英語の言い方、「試合を抜ける」の列、Arena の扱いを足した。
裏側の動き（いつ試行を始め、いつ保存し、いつ録画するか）はこの変更で変えていない。そちらは `recording-trial.md` と TLA+ のモデル（`formal/record-trials`）が受け持つ。

各マスの「確かめ方」は、テストの名前か、手で確かめる手順の番号（K1 など。「手で確かめる手順」の節）である。
TypeScript のテストは `tests/currentview.test.ts` の名前で書く。
Rust のテストは `モジュール::関数名` で書く。モジュールは `src-tauri/src/` の下のファイルで、`lib` は `lib.rs`、`tracker` は `tracker.rs`、`store` は `store.rs` である。

## 状態

画面の出し分けは `src/currentview.ts` の `currentView`、`statusTitle`、`recordPill` が決める。

| 軸 | 値 | スナップショットの値 |
| --- | --- | --- |
| データ | なし／試行あり | `history` と `current` |
| お手本 | なし／あり（選択中）／あるが選んでいない | `references`、`reference_id` |
| 接続 | ゲーム待ち／接続中／練習ツール以外 | `connected`、`other_mode` |
| 記録 | オン／オフ | `record_trials` |
| 試行 | なし／記録中／リセット待ち／完走／中断 | `current.status`、`awaiting_reset` |
| 録画 | オフ／なし／録画中／リセット待ち／録画できない | `recording`、`awaiting_reset` |

表の行は、初回にありうる状態の組み合わせに絞った。

| 行 | 状態 |
| --- | --- |
| A | データなし、お手本なし、ゲーム待ち、記録オン |
| B | 接続中、試行は記録中（試合の始まりから）、お手本なし、録画中 |
| C | 接続中、リセット待ち（試合の途中で開いた）、お手本なし、録画オン |
| C′ | C と同じで、「録画」の印を外している |
| D | 接続中、試行は完走（リセット前）、お手本なし、湧く前の撃破なし |
| D′ | D と同じで、お手本はあるが選んでいない |
| E | 接続中、試行は記録中、お手本あり（選択中） |
| F | 練習ツール以外 |
| G | 記録オフ（接続中） |
| H | 完走した試行が「これまでの試行」にあり（完走してすぐリセットした）、次の試行を記録中か空の表、お手本なし |
| H′ | 「これまでの試行」には中断した試行だけ、次の試行を待つ、お手本なし |

## 表

各マスは「画面に出るもの」と「確かめ方」である。— は、その状態でその操作が起こらないか、意味を持たないマスである。

### 操作（その 1）

| 行＼操作 | 起動 | 試合に入る | 試合中に開く | キャンプを倒す | リセット | 30 秒早送り |
| --- | --- | --- | --- | --- | --- | --- |
| A | 「はじめに」：1 周回れば記録できる、アプリを開いたまま入る、先に入っていたら 1 回リセット、ルートで順を選ぶ、お手本はあとで（常体）。ボタン「お手本を作る」は主の塗りでない。上部「ゲーム待ち」に title「練習ツールの試合に入ると『接続中』に変わる」。録画の札なし。<br>`first start shows 「はじめに」…`、`「ゲーム待ち」 says what turns it…`、`the words always on screen are plain…`、K1 | B へ。<br>`lib::opening_the_app_at_the_start_of_a_game_records_from_it`、K1 | C へ。<br>`lib::opening_the_app_mid_game_waits_for_the_reset`、K2 | — | — | — |
| B | — | — | — | 表が埋まる。表の上に「お手本がないので差は出ない。完走した試行をお手本にすると、次の周から差が出る。」。ボタンなし。<br>`without a reference, the table says why…`、`lib::practice_tool_records_a_kill`、K1 | 撃破があれば「これまでの試行」へ移る（完走なら H、途中なら H′）。<br>`tracker::reset_without_kills_drops_the_trial` ほか（`recording-trial.md`）、K1 | 区切らない。<br>`tracker::fast_forward_passive_gold_is_not_a_kill`、K4 |
| C | — | — | 現在の試行の場所に 3 文：「練習ツールの『試合をリセット』（Ctrl+Shift+P）を押すと、そこから記録する。何も買わず、キャンプも倒していなければ、アイテムを 1 つ買ってから押す。いま走っている分は保存しない（その前に区切った試行は保存済み）。」。理由の一覧はガイドにある。英語の文はボタン名をかぎ括弧で断定しない（英語の表示名は未確認）。録画の札「リセット待ち」（点線、title で理由）。<br>`opened mid-game, the current trial says to reset first in two sentences…`、`the reset comes first in English too…`、`waiting for a reset shows on the recording pill`、K2 | 保存しない（文はそのまま）。<br>`lib::opening_the_app_mid_game_waits_for_the_reset`、K2 | 検知できれば B（文と「リセット待ち」が消え、録画中）。何も買わず、キャンプも倒さずにゲーム内 1:05 より前だと検知されない見込み（未確認）。<br>`lib::opening_the_app_mid_game_waits_for_the_reset`、K2、K3 | 待ちは解けない。K4 |
| C′ | — | — | C と同じ文。録画の札は出ない（録画しないので待つものがない）。<br>`the recording pill otherwise keeps what it said`、K5 | C と同じ | B と同じで、録画の札は出ない。K5 | C と同じ |
| D | — | — | — | 完走後の増加は数えない。<br>`tracker::completed_trial_ignores_later_gains` | 「これまでの試行」へ移り H。次の周の表の下に「直前の完走をお手本にする」（控えめ）。<br>`reset right after the last camp…`、K1 | 何も変わらない |
| D′ | — | — | — | D と同じ | H と同じで、1 行は「上部の『お手本』で選ぶと差が出る」 | 何も変わらない |
| E | — | — | — | 差が出る。1 行もボタンも出ない。<br>`once a reference is chosen, the line and the button go`、K1 | 次の試行。差が出る。K1 | 区切らない |
| F | 「練習ツール以外」と帯（変更なし）。title なし。1 行も「リセット待ち」も出ない。<br>`「ゲーム待ち」 says what turns it…`、K8 | — | 記録しない（変更なし）。<br>`lib::other_modes_record_nothing`、K8 | 記録しない | 記録しない | 記録しない |
| G | 記録オフの文、録画の札なし、録画の切り替えは押せない（変更なし）。<br>`trials off wins over waiting…`、`the recording pill otherwise keeps what it said` | 記録オフのまま | 記録オフのまま。付けると C。<br>`lib::turning_trials_on_waits_for_the_next_reset`、K5 | 保存しない | 保存しない | — |
| H | ゲーム待ち。空の表の上に 1 行、下に「直前の完走をお手本にする」（控えめ）。<br>`reset right after the last camp…`、K1 | B と同じで、ボタンは表の下に残る | C と同じ（文が出ているあいだボタンは出ない） | 記録中の表の上に 1 行、下にボタン。<br>`reset right after the last camp…`、K1 | 撃破がなければ捨てる。ボタンは残る | 区切らない |
| H′ | 空の表の上に 1 行。ボタンなし。<br>`without a reference, the table says why…` | B と同じ | C と同じ | B と同じ | B と同じ | 区切らない |

### 操作（その 2）

| 行＼操作 | お手本にするボタンを押す | ボタンを二度押す | 記録オフにする | ルートを選び直す | 言語を切り替える | 閉じる・再起動 |
| --- | --- | --- | --- | --- | --- | --- |
| A | — | — | 記録オフの文（点線の枠）。<br>`trials off wins over waiting for a reset`、K5 | 「はじめに」のまま（選んだルートにも試行とお手本がなければ） | 「はじめに」がその言語で出る。K1 | A のまま。K6 |
| B | — | — | 試行は中断で閉じ、記録オフの文。<br>`lib::turning_trials_off_aborts_the_running_one`、K5 | 撃破のあとなら区切って C。<br>`lib::a_route_change_that_closes_the_trial_waits_for_the_reset`、K9 | 1 行がその言語で出る | 走っていた試行は中断で残る。起動後は H′（ゲーム待ち）。<br>`store::round_trips_and_aborts_unfinished_trials`、K6 |
| C | — | — | 記録オフの文、録画の札なし。<br>`trials off wins over waiting…`、`the recording pill otherwise keeps what it said`、K5 | 待ちのまま。<br>`lib::choosing_a_route_while_awaiting_the_reset_keeps_waiting`、K9 | 文と札がその言語で書き直される（`#current` は HTML が変わると書き直す）。<br>`the reset comes first in English too, and a language switch rewrites it`、K2 | 起動後、試合中なら C、ロビーなら A か H。<br>`lib::the_wait_is_shown_only_in_the_game`、K6 |
| C′ | — | — | C と同じ | C と同じ | C と同じ | C と同じ |
| D | 「この試行をお手本にする」（主の塗り）。お手本を作って選ぶ（名前は既定の「お手本」、英語では「Reference」）。1 行とボタンが消え、表にお手本の列が出る。現在の試行は自分自身と比べるので、差はすべて ±0.0。差が意味を持つのは次の周から。<br>`lib::the_running_trial_once_completed_becomes_the_reference`、`once a reference is chosen…`、K1 | 1 回目で押せなくなり、答えが返るまで押せない。お手本は 1 つだけできる。失敗したら押せるように戻る。K1 | 試行は完走のまま残り、記録オフの文。K5 | 完走した試行は区切って残し、C。K9 | ボタンの文がその言語で出る | 完走で残る。起動後は H。K6 |
| D′ | D と同じ（持っているお手本を選ぶか、新しく作るかは利用者が決める）。<br>`references there but none chosen…` | D と同じ | D と同じ | D と同じ | D と同じ | D と同じ |
| E | 出ない | — | 記録オフの文 | 選んだルートのお手本に従う | 表がその言語で出る | お手本は選ばれたまま。K6 |
| F | — | — | 記録オフ | 変更なし | 変更なし | 変更なし |
| G | 出ない | — | — | 変更なし | 記録オフの文がその言語で出る | 記録オフのまま。<br>`store::settings_saved_before_the_trial_switch_keep_recording_trials` |
| H | 「直前の完走をお手本にする」で、「これまでの試行」のいちばん新しい完走（湧く前の撃破のないもの）からお手本を作って選ぶ。1 行とボタンが消え、走っている周に差が出る。<br>`reset right after the last camp…`、`lib::the_running_trial_once_completed_becomes_the_reference`（同じコマンド）、K1 | D と同じ。K1 | 記録オフの文 | 選んだルートに完走がなければボタンは消える | ボタンの文がその言語で出る | 起動後も H。K6 |
| H′ | — | — | 記録オフの文 | 変更なし | 1 行がその言語で出る | 変更なし |

## 練習ツール以外・記録オフ・リセット待ちの帯と文

ヘッダーの下の帯（`#mode-notice`、`src/main.ts` の `render`）と、「現在の試行」の場所の文（`currentView`）の表である。
帯の文は、モード名を `gameModeName`（`src/currentview.ts`）で `gameMode.<値>` の辞書に引き、なければ届いた値をそのまま出す。値が空（モードのない取得）なら「不明」と出す。
リセット待ちは、練習ツール以外では立たない（`lib.rs` の `snapshot` の `awaiting_reset` は `other_mode.is_none()` を条件に持つ）。
T は `tests/currentview.test.ts`、R は Rust のテスト、K は「手で確かめる手順」である。

| 行 | 状態 |
| --- | --- |
| W | ゲーム待ち（記録オン） |
| P | 練習ツールに接続、記録中 |
| R | 練習ツールに接続、リセット待ち |
| M | 練習ツール以外で、辞書にあるモード（CLASSIC、ARAM、URF、ONEFORALL、NEXUSBLITZ、ULTBOOK、SWIFTPLAY、BRAWL、TUTORIAL） |
| U | 練習ツール以外で、辞書にないモード（例：CHERRY）か、モードのない取得 |
| G | 練習ツールに接続、記録オフ |

帯の出し分けは `modeNotice`（`src/currentview.ts`）が決め、T `the band under the header…` が W・P・R・M・U・G と試合を抜けたあとを確かめる。

| 行＼操作 | 起動 | 試合に入る | 試合中に開く | 記録を外す | 記録を付ける | 言語を切り替える | 試合を抜ける |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W | 帯なし。「はじめに」か表。T `the band under the header…`、K1 | 練習ツールなら P、ほかは M か U。R `lib::opening_the_app_at_the_start_of_a_game_records_from_it`、K1、K8 | 練習ツールなら R、ほかは M か U。R `lib::opening_the_app_mid_game_waits_for_the_reset`、K2、K8 | 帯なし（接続していない）、現在の試行に「記録オフ：試行は保存しない。録画もしない。」。T `trials off wins over waiting…`、T `the band under the header…` | W | その言語。K1 | — |
| P | — | — | — | G。走っている試行は中断で残る。R `lib::turning_trials_off_aborts_the_running_one`、K5 | — | その言語 | W。走っていた試行は区切って残る（`recording-trial.md`）。K1 |
| R | — | — | 現在の試行に「練習ツールの『試合をリセット』（Ctrl+Shift+P）を押すと、そこから記録する。…」、札「リセット待ち」。帯なし。T `opened mid-game…`、T `the Japanese texts name the reset button…`、K2 | G。T `trials off wins over waiting…`、K5 | — | 文と札がその言語。英語はボタン名を断定せず「Reset the game in Practice Tool …」。T `the reset comes first in English too…`、T `the English texts say the reset resets the game…`、K2 | 待ちが解けて W（文と札が消える）。R `lib::the_wait_is_shown_only_in_the_game`、K2 |
| M | 上部「練習ツール以外」、帯「練習ツール以外のモード（サモナーズリフト）なので記録しない。記録するのは練習ツールのときだけ。」（常体）。T `the band names a mode…`、T `the band under the header…`、T `the words always on screen are plain…`、K8 | 同じ帯。何も記録しない。R `lib::other_modes_record_nothing`、K8 | 同じ帯。リセット待ちの文と札は出ない。R `lib::another_mode_ends_the_wait_without_saving_the_skipped_trial`、K8 | 上部と帯はモードのまま、現在の試行に記録オフの文。T `the band under the header…`、K8 | 帯はモードのまま、記録もしない。K8 | 帯がその言語（英語は「Not tracking: this is not Practice Tool (Summoner’s Rift). …」）。T `the band names a mode…`、K8 | 帯が消えて W。R `lib::disconnect_clears_the_mode`、T `the band under the header…`、K8。そのまま練習ツールに入れば P（R `lib::leaving_the_practice_tool_closes_the_trial`） |
| U | 帯に届いた値（「練習ツール以外のモード（CHERRY）…」）、空なら「不明」。Arena の値は一次情報で確かめられないので辞書になく、ここに入る。T `the band names a mode…`、R `live::other_modes_are_not_read`、`live::other_modes_are_skipped_even_when_unparseable`、K8 | M と同じ | M と同じ | M と同じ | M と同じ | 値はそのまま、文だけその言語（空は「Unknown」）。T `the band names a mode…` | M と同じ |
| G | 上部「記録オフ」、帯「記録オフ：練習ツールに接続しているが、試行は保存せず、録画もしない。記録するときは上部の『記録』に印を付ける（次のリセットから記録する）。」（常体）。T `the band under the header…`、T `the words always on screen are plain…`、K10 | 記録オフのまま | 記録オフのまま | — | R（試合の途中）か P（試合の始まりの前）。R `lib::turning_trials_on_waits_for_the_next_reset`、K5 | 帯がその言語。T `the band under the header…`、K10 | 帯が消え、上部は「ゲーム待ち」、現在の試行は記録オフの文のまま。T `the band under the header…`、K10 |

確かめないマス：帯の要素（`#mode-notice`）に `modeNotice` の文が入り、空なら隠れることは DOM のテストがないので K8 と K10 で見る。

## 確かめないマス

- C の「何も買わず、キャンプも倒さずにゲーム内 1:05 より前のリセット」は、検知されないという推論（`tracker.rs` の `reset_causes`）をテストでは確かめない。実機の診断の記録で確かめる（K3）。検知の条件はこの変更で変えていない。
- 練習ツールのリセットのボタンは、日本語のクライアントで「試合をリセット」（Ctrl+Shift+P）と確かめた（2026-12-07、Kiba の Windows）。英語の表示名はまだ確かめていないので、英語の文には書かない。
- 「練習ツール以外」の帯のモード名は、一次情報で確かめた値だけを辞書に書いた。いまは Riot の gameModes.json（https://static.developer.riotgames.com/docs/lol/gameModes.json）の 22 件から、いまも遊べる 9 件を選んだ。Arena は gameModes.json にも queues.json（https://static.developer.riotgames.com/docs/lol/queues.json。キュー 1700 の「Arena」はあるが `gameMode` を持たない）にもないので、届いた値のまま出る（U の行）。K8 で Arena の値を控えたら辞書に足す。
- 日本語のクライアントでの各モードの表示名は確かめていないので、日本語の辞書でも CLASSIC（サモナーズリフト）と TUTORIAL（チュートリアル）のほかは英語の名前のままにした。K8 で控えたら置き換える。
- 英語のクライアントでのリセットのボタンの表示名は確かめていないので、英語の文は名前を書かず「reset the game in Practice Tool」と操作で書く。
- 二度押しは、DOM のテストがないので K1 で確かめる。押せなくするのは画面の側だけで、裏側（`App::reference_from_trial`）は同じ試行から作ったお手本を弾かない（お手本に元の試行の id がないため）。
- インストーラとアンインストーラの言語は、英語の Windows で開くか、CI の成果物の中身で確かめる（K7）。言語が 2 つになったので、アンインストールや入れ直しのときに言語を選ぶダイアログが出ないかも K7 で見る。

## 手で確かめる手順

Kiba（Windows と LoL のある PC）で行う。日本語と英語は、フッターの「言語」で切り替えて両方見る。

- K1（本筋）：データを消した状態で起動し、「はじめに」の文と、ボタンが主の塗りでないことを見る。「ゲーム待ち」にカーソルを合わせて説明を読む。アプリを開いたまま練習ツールで試合に入り、「接続中」と空の表、表の上の 1 行を見る。6 キャンプを回り、完走したら**押さずにすぐリセット**する。次の周の表の下に「直前の完走をお手本にする」が控えめに出ることを見て、それを**ダブルクリック**する。お手本が 1 つだけ（準備の節の一覧で確かめる）「お手本」の名前で選ばれ、1 行とボタンが消え、走っている周に差が出ることを見る。次に、お手本を消してもう 1 周回り、今度は完走したところで「この試行をお手本にする」を押す。差がすべて ±0.0 になり、次の周から差が出ることを見る。
- K2（試合中に開く）：アプリを閉じて試合に入り、ゲーム内 0:30 を過ぎてから開く。文が「練習ツールの『試合をリセット』（Ctrl+Shift+P）を押すと」で始まる 3 文であること、録画の札が「リセット待ち」であることを見る。言語を切り替えて、文と札が英語に変わることを見る。キャンプを倒しても記録しないことを見る。アイテムを 1 つ買って「試合をリセット」を押し、文と札が消えて「録画中」になることを見る。英語のクライアントがあれば、リセットのボタンの英語の表示名も控える。
- K3（何も買わずにリセット）：K2 と同じく開き、何も買わず、キャンプも倒さずに、ゲーム内 1:05 より前にリセットする。記録が始まるかを見て、「診断情報を書き出す」の zip を添える。
- K4（30 秒早送り）：K2 の待っているあいだに 30 秒早送りし、文が変わらないことを見る。
- K5（記録オフ・録画オフ）：K2 の待っているあいだに「記録」の印を外し、記録オフの文になり、録画の札が消えることを見る。印を付け直し、リセット待ちに戻ることを見る。完走した直後に外しても、試行が完走で残ることを見る。次に、「録画」の印を外してから試合中に開き、リセット待ちの文は出るが録画の札は出ないことを見る。
- K6（再起動）：K1 のあとアプリを閉じて開き直し、お手本が選ばれたままで、表の上の 1 行が出ないことを見る。試合中に開き直したときは K2 の文が出ることを見る。
- K7（インストーラ）：PR の CI の成果物 `jungle-lap-windows` の setup.exe を開く。英語の Windows では英語、日本語の Windows では日本語で出ることを見る。英語の Windows がなければ、7-Zip で setup.exe を開き、中の `[NSIS].nsi` に English の言語の文字列があるかを見る。続けて、(1) 入れた版の上に同じ setup.exe をもう一度入れる（入れ直しで古い版のアンインストーラが動く）、(2) 「設定 → アプリ」からアンインストールする、の 2 つで、言語を選ぶダイアログが出ないことを見る。0.3.1（言語が日本語だけの版）が入った PC で、この版を上から入れるときも見る。
- K8（練習ツール以外）：ほかのモード（AI 戦、通常戦のカスタムなど）の試合に入り、「練習ツール以外」の帯だけが出て、リセット待ちの文、「リセット待ち」の札、お手本の 1 行が出ないことを見る。帯の文が「練習ツール以外のモード（サモナーズリフト）なので記録しない。記録するのは練習ツールのときだけ。」のように読める名前で、常体であることを見る（AI 戦とカスタムはサモナーズリフト）。言語を切り替えて、帯が「Not tracking: this is not Practice Tool (Summoner’s Rift). …」に変わることを見る。ARAM、Swiftplay、Arena など、ほかに入れるモードがあれば、その帯の名前も控える（大文字の生の値が出たら、その値を控える。Arena は生の値が出る見込み）。日本語のクライアントで、入れたモードの表示名（ロビーのキュー名）も控える。試合中にアプリを開いても同じ帯が出て、リセット待ちの文が出ないことを見る。帯が出ているあいだに「記録」を外し、上部は「練習ツール以外」のまま、帯もモードの文のままで、「現在の試行」に記録オフの文が出ることを見る。最後に、試合を抜けてロビーに戻り、帯が消えて上部が「ゲーム待ち」になることを見る。
- K10（記録オフの帯）：練習ツールで「記録」を外し、ヘッダーの下の帯が「記録オフ：練習ツールに接続しているが、試行は保存せず、録画もしない。記録するときは上部の『記録』に印を付ける（次のリセットから記録する）。」と常体で出ることを見る。言語を切り替えて英語に変わることを見る。試合を抜けて、帯が消え、上部が「ゲーム待ち」になることを見る。
- K9（ルートを選び直す）：K1 の周の途中でキャンプを 1 つ倒してからルートを選び直し、K2 の文が出ることを見る。
- ついでに見る：ロード画面が長くかかる PC で、アプリを開いてから試合に入っても K2 の文に落ちないことを見る（落ちたら、診断の記録の `skip` に `launch_mid_game` が出ているかを添える）。
