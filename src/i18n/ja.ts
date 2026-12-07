// 日本語の辞書。画面の文言はここに置き、ほかの言語はこのキーをそろえる
// （DESIGN.md「文言の置き場」）。キーの一覧の正本はこのファイルである。
import type { Language, Message } from "./types.ts";

// Kept outside `messages` so the type of the keys is read off it.
const messages = {
  // ── 区切り ──
  "sep.item": " ・ ",
  "sep.list": "、",
  "sep.arrow": " → ",
  "sep.slash": " / ",
  "sep.sentence": "。",
  "punct.end": "。",
  "sep.names": "",
  "sep.between": "",
  /** Between a bold lead-in and its sentence. */
  "sep.lead": "　",

  // ── 共通 ──
  "common.close": "閉じる",
  "common.cancel": "キャンセル",
  "common.delete": "消す",
  "common.none": "なし",
  "common.all": "すべて",
  "common.unknown": "不明",
  "common.howTo": "使い方",
  "common.saveSelect": "保存して選ぶ",
  "common.pickTrial": "試行を選ぶ",
  "common.optional": "任意",
  "date.unknown": "日時不明",
  "unit.seconds": "{seconds} 秒",

  // ── キャンプ、試行の状態、時刻の種類 ──
  "camp.blue": "青バフ",
  "camp.gromp": "グロンプ",
  "camp.wolves": "ウルフ",
  "camp.raptors": "ラプター",
  "camp.red": "赤バフ",
  "camp.krugs": "クルーグ",
  "camp.scuttle": "スカトル",
  "trialStatus.in_progress": "計測中",
  "trialStatus.completed": "完走",
  "trialStatus.aborted": "中断",
  "moment.kill": "撃破",
  "moment.start": "殴り始め",
  "moment.leave": "離脱開始",
  "part.travel": "移動",
  "part.fight": "戦闘",
  "part.segment": "区間",
  "routeName.red-6": "赤始動 6 キャンプ",
  "routeName.blue-6": "青始動 6 キャンプ",

  // ── ヘッダー ──
  "status.waiting": "ゲーム待ち",
  "status.waiting.title": "練習ツールの試合に入ると「接続中」に変わる",
  "status.connected": "接続中",
  "status.trialsOff": "記録オフ",
  "status.otherMode": "練習ツール以外",
  "header.clock.title": "試行の開始（ゲーム開始か最後のリセット）からの経過",
  "header.trials": "記録",
  "header.trials.title": "練習ツールの試合を試行として記録する。フルクリア以外の練習（コンボ、ガンクなど）では外す",
  "header.record": "録画",
  "header.record.title": "ゲームの画面を録画する（Windows のみ）",
  "header.record.titleOff": "記録オフのあいだは録画しない。「記録」に印を付けると使える",
  "header.route": "ルート",
  "header.reference": "お手本",
  "header.guide": "ガイド",
  "header.guide.title": "練習ガイドを開く",
  "record.unsupported": "録画は Windows のみ",
  "record.recording": "録画中",
  "record.failed": "録画できない",
  "record.awaiting": "リセット待ち",
  "record.awaiting.title": "試行を記録するまで録画しない。練習ツールの「試合をリセット」を押すと、録画も始まる",
  "mode.other": "練習ツール以外のモード（{mode}）なので記録しない。記録するのは練習ツールのときだけ。",
  // The Live Client Data API's `gameData.gameMode`. Only values a primary source confirms go here:
  // Riot's gameModes.json (https://static.developer.riotgames.com/docs/lol/gameModes.json), keeping the
  // modes still played and dropping retired ones (ODIN, ASCENSION and other past events). Arena's value
  // is not in it (nor in queues.json, which has no gameMode), so Arena shows its raw value until
  // confirmed (DESIGN.md「状態の見せ方」). A mode not here is shown as it comes.
  // Japanese names other than CLASSIC and TUTORIAL stay English until the Japanese client's names are checked.
  "gameMode.CLASSIC": "サモナーズリフト",
  "gameMode.ARAM": "ARAM",
  "gameMode.URF": "URF",
  "gameMode.ONEFORALL": "One for All",
  "gameMode.NEXUSBLITZ": "Nexus Blitz",
  "gameMode.ULTBOOK": "Ultimate Spellbook",
  "gameMode.SWIFTPLAY": "Swiftplay",
  "gameMode.BRAWL": "Brawl",
  "gameMode.TUTORIAL": "チュートリアル",
  "mode.trialsOff":
    "記録オフ：練習ツールに接続しているが、試行は保存せず、録画もしない。記録するときは上部の「記録」に印を付ける（次のリセットから記録する）。",
  "language.label": "言語",
  "language.auto": "OS に合わせる（{name}）",
  "diagnostics.lead": "不具合を報告するときは、診断情報を書き出して GitHub の Issue に添える。",
  "diagnostics.open": "診断情報を書き出す",
  "diagnostics.title": "診断情報を書き出しますか",
  "diagnostics.what": { other: "直近 7 日の計測の記録（{count} 日分、{size} MB）と次の情報を 1 つの zip にまとめ、選んだ場所に保存します。" },
  "diagnostics.empty": "計測の記録はまだありません。次の情報だけを zip にまとめ、選んだ場所に保存します。",
  "diagnostics.includes": "入るもの",
  "diagnostics.include.log": "計測の記録（値が動いたときのゲーム内時刻、所持金、レベル、CS、体力と、試行の始まりと終わりとその理由、撃破、ルートの選択などの操作）",
  "diagnostics.include.app": "アプリ、OS、WebView の版、時差と、設定（言語、記録、録画、検出の値）",
  "diagnostics.include.store": "保存した試行、ルート、お手本の件数と、直近 20 件の試行の時刻",
  "diagnostics.excludes": "入らないもの",
  "diagnostics.exclude.names": "サモナー名と Riot ID",
  "diagnostics.exclude.champions": "チャンピオン名",
  "diagnostics.exclude.routes": "ルートとお手本の名前",
  "diagnostics.exclude.recordings": "録画",
  "diagnostics.note": "どこにも送信しません。",
  "diagnostics.save": "保存先を選んで書き出す",
  "diagnostics.saved": "{name} に書き出しました。",
  "diagnostics.reveal": "フォルダを開く",

  // ── ページ内の移動 ──
  "nav.label": "ページ内の移動",
  "nav.now": "いま",
  "nav.now.title": "現在の試行",
  "nav.review": "振り返る",
  "nav.review.title": "これまでの試行、録画で見直す、集計、推移",
  "nav.prep": "準備",
  "nav.prep.title": "お手本、ルート",
  "nav.toNow": "↑ いま",
  "nav.toPrep": "↓ 準備",
  "nav.toReview": "↑ 振り返る",

  // ── 現在の試行 ──
  "current.title": "現在の試行",
  "current.titleOff": "現在の試行（記録オフ）",
  "current.titleWith": "現在の試行（{status}、{kills}/{camps}）",
  "current.split": "手動で区切る",
  "current.undo": "直前の区切りを取り消す",
  "current.paused.off": "記録オフ：試行は保存しない。録画もしない。",
  "current.paused.awaiting": "練習ツールの「試合をリセット」（Ctrl+Shift+P）を押すと、そこから記録する。何も買わず、キャンプも倒していなければ、アイテムを 1 つ買ってから押す。いま走っている分は保存しない（その前に区切った試行は保存済み）。",
  "current.noReference": "お手本がないので差は出ない。完走した試行をお手本にすると、次の周から差が出る。",
  "current.referenceNotSelected": "お手本を選んでいないので差は出ない。上部の「お手本」で選ぶと差が出る。",
  "current.makeReference": "この試行をお手本にする",
  "current.makeReference.latest": "直前の完走をお手本にする",
  "current.makeReference.title": "完走した試行の撃破と殴り始めとチャンピオンでお手本を作り、選ぶ",
  "firstRun.title": "はじめに",
  "firstRun.text": "まずはそのまま練習ツールで 1 周回れば記録できる（アプリを開いたまま試合に入る。先に試合に入っていたら 1 回「試合をリセット」を押す）。回る順は上部の「ルート」で選ぶ。お手本はあとで作れる。",
  "firstRun.action": "お手本を作る",

  // ── これまでの試行 ──
  "history.title": "これまでの試行",
  "history.empty": "まだ試行がない。練習ツールでフルクリアすると、ここにたまる。",
  "history.shown": "直近 {shown} 件を表示中（全 {count} 件）",
  "history.shownAll": "全 {count} 件を表示中",
  "history.more": "あと {count} 件出す",
  "history.all": "すべて出す",
  "history.less": "直近 {count} 件に戻す",
  "trial.championUnknown": "チャンピオン不明",
  "trial.camps": "{count} キャンプ",
  "trial.lastKill": "最終撃破 {time}",
  "trial.totalDelta": "総合差 {delta}",
  "trial.attackMarks": "殴り始めの印 {marks}/{kills}",
  "trial.earlyKill": "湧く前の撃破を除外",
  "trial.earlyKill.title":
    "キャンプが湧く前（0:55、グロンプは 1:07）の撃破は、ショップの返金などを撃破と誤検出したもの。その撃破から先（{count} 件）は表と集計に入れない",
  "trial.noRecording": "録画なし",
  "trial.noRecording.title": "この試行に結び付いた録画が、録画のフォルダに見つからない",
  "trial.menu": "この試行の操作",
  "trial.watch": "録画で見る",
  "trial.watch.title": "この試行を「録画で見直す」で開く",
  "trial.reroute": "ルートを変える",
  "trial.reroute.title": "別のルートで走った試行を、そのルートの試行にする",
  "trial.delete.title": "この試行を表と集計から消す",
  "excluded.badge": "集計外",
  "excluded.title": "推移と集計に入れていない",
  "include.label": "集計に入れる",
  "include.title": "外すと推移と集計（自己ベスト・平均・ばらつき）に入れない。試行は残る",

  // ── 分割の表 ──
  "delta.total": "総合差",
  "delta.upTo": "{camp}まで",
  "delta.summary": "{label} {delta}",
  "breakdown.head": "{label}の内訳:",
  "breakdown.noStarts": "{head} 殴り始めがないので、移動と戦闘には分けられない",
  "breakdown.line": "{head} {parts}",
  "breakdown.travel": "移動 {delta}",
  "breakdown.fight": "戦闘 {delta}",
  "breakdown.unsplit": "分けられない区間 {delta}",
  "unsplit.reason": "移動/戦闘は分けられない（{why}）",
  "unsplit.own": "自分の殴り始めがない。録画で印 A を打つと分けられる",
  "unsplit.ref": "お手本にこのキャンプの殴り始めがない。お手本の一覧の「直す」で殴り始めを入れると分けられる",
  "next.estimatedStart": "{camp}の殴り始めは被弾で推定（約 0.7 秒遅い）なので、録画で A を打って確かめる",
  "next.fight": "殴り始めの 1 秒前から見て、スキル順・使い忘れと AA キャンセルを確かめる",
  "next.firstTravel": "開始から{camp}を殴り始めるまでの道すじと湧き待ちを見る",
  "next.markLeave": "{from}の離脱開始（D）を打つと、離れるのが遅いのか道すじなのかが分かる",
  "next.leaveEarlier": "{from}を倒しきる前に{camp}へ歩き出す（重なり {overlap}）",
  "next.leftEarly": "{from}は早めに離れている（重なり {overlap}）。道すじと、着いてから殴り始めるまでの間を見る",
  "loss.none": "お手本より 0.5 秒を超えて損した区間はない",
  "loss.watchRef": "お手本の動画で見る",
  "loss.segment": "一番損した区間: {camp} 区間で {delta}。{why}",
  "loss.line": "一番損した区間: {camp} {what}（区間 {segment}）",
  "loss.both": "移動と戦闘で 各 {delta}",
  "loss.part": "{part}で {delta}",
  "loss.next": "次: {check}",
  "loss.others": "ほかの候補",
  "loss.checks.travel": "前のキャンプを離れるのが遅い／道すじ／着いてから殴り始めるまでの間／次のキャンプの湧き待ち",
  "loss.checks.fight": "スキル順・使い忘れ／AA キャンセル・リセット／スマイトのタイミング／立ち位置・まとめ方／レベルやアイテムの違い",
  "gap.own_start": "自分の殴り始めがない（被弾を検知できなかった）。録画で A を打つと出る",
  "gap.ref_start": "お手本にこのキャンプの殴り始めがない。お手本の一覧の「直す」で入れると出る",
  "gap.leave": "離脱開始の印がない。録画で D を打つと出る",
  "gap.previous_leave": "前のキャンプに離脱開始の印がない。録画で D を打つと出る",
  "gap.first": "1 つ目のキャンプには前のキャンプがない",
  "source.mark": "印",
  "source.mark.title": "録画で打った殴り始めの印（A）",
  "source.hit": "被弾",
  "source.hit.title": "体力が下がり始めた時刻。最初の攻撃より約 0.7 秒遅い",
  "source.manual": "手入力",
  "source.manual.title": "お手本の入力で入れた時刻",
  "source.differ.title": "自分とお手本で殴り始めの由来が違う（被弾は約 0.7 秒遅い）。この差はその分ずれる",
  "ownVideo.title": "自分の録画を{moment}の {lead} 秒前から見る",
  "refVideo.fromKill.title": "お手本の動画を撃破の 5 秒前から見る",
  "refVideo.fromStart.title": "お手本の動画を殴り始めの 1 秒前から見る",
  "splits.noRefStarts":
    "お手本に殴り始めがないので、殴り始めの累計差と移動差・戦闘差は出ない。お手本の一覧の「直す」で殴り始めを入れると出る。",
  "splits.legend":
    "※ 赤はお手本より遅い、緑は速い差で、0.5 秒以下は誤差として灰色。殴り始めは、印（A）がなければ被弾開始で代用するので約 0.7 秒遅れる。",
  "col.camp": "キャンプ",
  "col.kill": "撃破",
  "col.start": "殴り始め",
  "col.leave": "離脱開始",
  "col.interpret": "解釈",
  "col.interpret.title": "撃破と殴り始めから出した、区間ごとの差",
  "detail.toggle.title": "差のもとになった秒数（区間・移動・戦闘・重なりなど）",
  "detail.show": "内訳を出す",
  "detail.hide": "内訳を隠す",
  "col.detail": "内訳（秒）",
  "col.detail.title": "差のもとになった秒数",
  "col.own": "自分",
  "col.ref": "お手本",
  "col.totalDelta": "累計差",
  "col.killDelta.title": "このキャンプを倒した時点で、お手本より何秒遅れているか（＋が遅れ）",
  "col.ownStart.title": "印（A）を打ったキャンプは印、ほかは被弾開始（体力が下がり始めた時刻）",
  "col.refStart.title": "お手本がこのキャンプを殴り始めた時刻（試行の開始から）。印・被弾・手入力は由来",
  "col.startDelta.title": "殴り始めた（印がなければ被弾し始めた）時点で、お手本の殴り始めより何秒遅れているか（＋が遅れ）",
  "col.ownLeave.title": "印（D）で打った、このキャンプを離れて次へ向かい始めた時刻。お手本にはない",
  "col.segmentDelta": "区間の増減",
  "col.segmentDelta.title": "この区間で累計差がいくら増えたか（＋なら遅れが広がった）。移動差 + 戦闘差 = 区間の増減",
  "col.travelDelta": "移動差",
  "col.travelDelta.title": "移動がお手本より何秒長いか。? は自分とお手本で殴り始めの由来が違う",
  "col.fightDelta": "戦闘差",
  "col.fightDelta.title": "戦闘がお手本より何秒長いか。? は自分とお手本で殴り始めの由来が違う",
  "col.segment": "区間",
  "col.travel": "移動",
  "col.travel.title": "前の撃破（1 つ目はキャンプの出現）から、このキャンプを殴り始めるまで",
  "col.fight": "戦闘",
  "col.fight.title": "殴り始めてから撃破まで。移動 + 戦闘 = 区間",
  "col.refSegment": "お手本区間",
  "col.refTravel": "お手本移動",
  "col.refFight": "お手本戦闘",
  "col.overlap": "重なり",
  "col.overlap.title":
    "このキャンプが倒れる前に次へ向かい始めた時間（撃破 − 離脱開始の印 D）。区間には足し込まない。0 に近いなら離れるのが遅い",
  "col.actualTravel": "実際の移動",
  "col.actualTravel.title": "前のキャンプを離れ始めて（印 D）から、このキャンプを殴り始めるまで。ふつうは前の重なり + 移動",

  // ── 集計 ──
  "stats.title": "集計",
  "filter.champion": "チャンピオン",
  "filter.period": "期間",
  "stats.aborted": "中断した試行も到達したキャンプまで含める",
  "stats.aborted.title": "全キャンプを回り切らずにリセットした試行を、倒したキャンプまで数える",
  "period.today": "今日",
  "period.last": "直近 {count} 回",
  "stats.spread.one": "1 件だけなのでばらつきは出ない",
  "stats.spread": "±{sd}",
  "stats.spreadSeconds": "±{sd} 秒",
  "stats.part.none": "殴り始めのある試行がない（録画で A を打つか、被弾を検知できると出る）",
  "stats.count": "（{count} 件）",
  "stats.line": "{period}完走 {completed} 件{aborted}を集計。{left}",
  "stats.line.last": "直近 {count} 回の",
  "stats.line.today": "今日の",
  "stats.line.aborted": "、中断 {count} 件（到達したキャンプまで）",
  "stats.line.excluded": "集計から外した {count} 件は数えない。",
  "stats.line.early": "湧く前の撃破がある {count} 件は数えない。",
  "stats.line.earlyAborted": "湧く前の撃破がある {count} 件は、その撃破から先を数えない。",
  "stats.line.excludedEarly": "集計から外した {excluded} 件は数えず、湧く前の撃破がある {early} 件は数えない。",
  "stats.line.excludedEarlyAborted":
    "集計から外した {excluded} 件は数えず、湧く前の撃破がある {early} 件は、その撃破から先を数えない。",
  "stats.total.none": "総合タイムを出せる、最後のキャンプまで来た試行がない。フルクリアすると出る。",
  "stats.total.caption": "総合タイム（{camp}の撃破）",
  "tile.vsRef": "お手本差 {delta}",
  "tile.best": "ベスト",
  "stats.tile.mean": "平均（{count} 件）",
  "stats.tile.spread": "ばらつき {spread}",
  "stats.variable.few": "ばらつきは 2 件以上で出る。",
  "stats.variable": "一番ばらつく区間: {camp} {spread}（平均 {mean}、ベスト {best}）",
  "stats.empty": "絞り込みに合う試行がない。絞り込みを変えるか、練習ツールでフルクリアすると出る。",
  "stats.emptyCompleted": "絞り込みに合う完走した試行がない。絞り込みを変えるか、練習ツールでフルクリアすると出る。",
  "stats.mostVariable": "一番ばらつく区間",
  "stats.col.count": "件数",
  "stats.col.count.title": "このキャンプまで来て倒した試行の数",
  "stats.col.kill": "撃破（累計）",
  "stats.col.kill.title": "試行の開始からの撃破時刻",
  "stats.col.segment.title": "前の撃破（1 つ目はキャンプの出現）からこのキャンプの撃破まで",
  "stats.col.parts": "移動・戦闘（平均 ± ばらつき）",
  "stats.col.parts.title": "殴り始めのある試行だけで出す。括弧は件数",
  "stats.col.best": "ベスト",
  "stats.col.mean": "平均",
  "stats.col.spread": "ばらつき（秒）",
  "stats.col.killSpread.title": "標準偏差。平均からふだんどれだけぶれるか",
  "stats.col.vsRefMean": "お手本差（平均）",
  "stats.col.vsRefBest": "お手本差（ベスト）",
  "stats.col.killVsRefMean.title": "平均の撃破時刻がお手本より何秒遅いか（＋が遅れ）",
  "stats.col.killVsRefBest.title": "自己ベストの撃破時刻がお手本より何秒遅いか（＋が遅れ）",
  "stats.col.bestSeconds": "ベスト（秒）",
  "stats.col.meanSeconds": "平均（秒）",
  "stats.col.segmentSpread.title": "標準偏差。一番大きいキャンプの行に左の太線を付ける",
  "stats.col.segmentVsRef.title": "平均の区間がお手本の区間より何秒長いか（＋が遅れ）",
  "stats.col.travel": "移動（秒）",
  "stats.col.travel.title": "前の撃破から殴り始めまで",
  "stats.col.fight": "戦闘（秒）",
  "stats.col.fight.title": "殴り始めから撃破まで",
  "stats.legend":
    "※ ばらつきは標準偏差で、平均 ± ばらつきにだいたい 3 回に 2 回が入る。キャンプごとの安定は区間のばらつきで見る。",

  // ── 推移 ──
  "trend.title": "推移",
  "trend.route": "推移のルート",
  "trend.route.title": "ヘッダーのルートとは別に選べる",
  "trend.n": "比べる回数",
  /** A choice of the trend's N: how many first and latest runs to average. */
  "trend.n.option": "{count} 回",
  "trend.n.title": "最初の何回と直近の何回の平均を比べるか",
  "trend.reference": "推移のお手本",
  "trend.reference.title": "ヘッダーのお手本とは別に選べる",
  "trend.empty": "このルートで完走した試行がまだない。練習ツールでフルクリアすると出る。",
  "trend.emptyChampion": "このルートとチャンピオンで完走した試行がまだない。チャンピオンを「すべて」にすると、ほかの試行も出る。",
  "trend.chart.legend": "横は回、縦はクリアタイム。点を押すと試行を開く。",
  "trend.chart.label": "クリアタイムの推移",
  "trend.best": "ベスト",
  "trend.latest": "最新",
  "trend.bestAndLatest": "ベスト、最新",
  "trend.pointMarks": "{head}（{marks}）",
  "trend.point.title": "{label}。押すとこの試行を開く",
  "trend.excludedMark": "#{number} 集計外",
  "trend.tile.recent": "直近 {count} 回の平均",
  "trend.tile.first": "最初 {count} 回の平均",
  "trend.tile.change": "最初から {change}",
  "trend.note.counted": "完走 {count} 件{left}。",
  "trend.note.left": "（{items}は入れない）",
  "trend.note.excluded": "外した {count} 件",
  "trend.note.early": "湧く前の撃破がある {count} 件",
  "trend.note.join": "と、",
  "trend.note.one": "最初と直近を比べるには、完走が 2 回以上要る。",
  "trend.note.fewer": "完走が {count} 回なので、最初と直近を {n} 回ずつで比べる。",
  "trend.next.none": "どの区間も、直近の平均とお手本の差が 0.5 秒以内。",
  "trend.next": "次: {segment}（直近−お手本 {delta}）。録画で移動と戦闘のどちらで遅れたかを確かめる。",
  "trend.fromSpawn": "{camp}（湧きから）",
  "trend.fromSpawn.suffix": "（湧きから）",
  "trend.segments.title": "区間ごとの変化",
  "trend.col.first": "最初 {count} 回（秒）",
  "trend.col.recent": "直近 {count} 回（秒）",
  "trend.col.best": "ベスト（秒）",
  "trend.col.best.title": "区間ごとの一番速い値。同じ試行とは限らない",
  "trend.col.ref": "お手本（秒）",
  "trend.col.vsRef": "直近−お手本",
  "trend.col.vsRef.title": "直近の平均 − お手本（＋がまだ遅い）",
  "trend.col.change": "最初から",
  "trend.col.change.title": "直近の平均 − 最初の平均（−が速くなった）",
  "trend.legend.ref": "どの差も 0.5 秒以下は誤差として灰色。赤と緑は「直近−お手本」だけで、「最初から」は自分どうしの差なので色を付けない。",
  "trend.legend.plain": "0.5 秒以下は誤差として灰色。",
  "trend.where.history": "「これまでの試行」",
  "trend.where.review": "「録画で見直す」",
  "trend.open.title": "{where}でこの試行を開く",
  "trend.include.aria": "#{number} を集計に入れる",
  "trend.trials.summary": "試行ごとのタイム（{count} 件）",
  "trend.col.number": "回",
  "trend.col.include.title": "外すと推移と集計に入れない",
  "trend.col.date": "日時",
  "trend.col.champion": "チャンピオン",
  "trend.col.clear": "クリア",
  "trend.col.campSegment.title": "{camp}までの区間",
  "trend.col.campSeconds": "{camp}（秒）",

  // ── 録画で見直す ──
  "review.title": "録画で見直す",
  "review.refresh": "読み直す",
  "review.refresh.title": "試行と録画を読み直す",
  "review.inHistory": "これまでの試行で開く",
  "review.inHistory.title": "この試行を「これまでの試行」で開く（集計から外す、ルートを変える、消す）",
  "review.empty": "このルートの試行はまだない。練習ツールでフルクリアすると、ここで見直せる。",
  "review.empty.noRecording":
    "このルートの試行には録画がない。ヘッダーの「記録」と「録画」に印を付けたまま練習ツールでフルクリアすると（Windows のみ）、録画され、ここで見直せる。",
  "review.unlisted": "録画のない試行（{count} 件）は出さない。",
  "review.openNoRecording": "試行 {trial} の録画が見つからない（探した場所: {place}）",
  "review.inVideos": "ビデオフォルダの {folder}",
  "review.trial": "試行",
  "review.outside.route": "ほかのルートの試行",
  "review.outside.older": "一覧より古い試行",
  "review.help.1":
    "このアプリの録画（ビデオフォルダの「Jungle Lap」）から、試行が始まったときの録画を開く。上部で選んでいるルートの試行を選ぶ（「これまでの試行」の「録画で見る」でもよい）と、その試行の開始の少し前で止め、「これまでの試行」と同じ表（お手本との累計差など）に録画の印を足して出す。行を押すと、そのキャンプの戦闘の少し前から再生する。",
  "review.help.2":
    "印は再生位置の区間のキャンプ（表で左に線が付いた行）に付く。前のキャンプを倒しきる前に次のキャンプを殴り始めたら <kbd>Shift</kbd>+<kbd>A</kbd> で次のキャンプの殴り始めにする。区間のキャンプにすでに前の殴り始めがあれば、<kbd>A</kbd> だけでも次のキャンプに付く（点線の行）。付き先は動画の下のキーの行に出る。",
  "review.help.3": "殴り始めの印は、被弾開始の代わりに移動・戦闘の計算に使う。離脱開始の印は、撃破より前（そのキャンプへの最後の攻撃）で打ち、重なり・実際の移動の計算に使う。",
  "review.track.title": "映像全体のうち、選んだ試行の範囲と再生位置",
  "review.detectedHit": "被弾 {time}",
  "review.detectedHit.title": "体力が下がり始めた時刻（自動検知）",
  "review.row.title": "被弾開始（印があれば殴り始め）の少し前か、撃破の 5 秒前から再生",
  "reviewKeys.outside": "区間の外（印は付かない）",
  "reviewKeys.attack": "<kbd>A</kbd> 殴り始め",
  "reviewKeys.leave": "<kbd>D</kbd> 離脱開始",
  "reviewKeys.inSegment": "いまは {camp} の区間",
  "reviewKeys.attackTo": "<kbd>A</kbd> 殴り始め → {camp}",
  "reviewKeys.attackForward": "<kbd>A</kbd> 殴り始め → {camp}（{marked} は印があるので次へ）",
  "reviewKeys.shiftAttackTo": "<kbd>Shift</kbd>+<kbd>A</kbd> → {camp}",
  "reviewKeys.leaveTo": "<kbd>D</kbd> 離脱開始 → {camp}",
  "keys.undo": "<kbd>Z</kbd> 取り消し",
  "keys.skip2": "<kbd>←</kbd><kbd>→</kbd> 2 秒",
  "keys.playPause": "<kbd>Space</kbd> 再生/停止",
  "review.watch.travel": "前の撃破の 2 秒前から見る",
  "review.watch.fight": "殴り始めの 1 秒前から見る",
  "review.watch.segment": "このキャンプを見る",
  "review.recordingRange": "{from}〜{to}（{id}）",
  "review.trialLength": "（最終撃破まで {time}）",
  "review.when.estimated":
    "日時不明（開始時刻を保存する前の試行）。{from} より後{before}に始まったはず（起動時刻と前後の試行から推定）{length}",
  "review.when.before": "、{to} より前",
  "review.when.known": "{from} ごろ開始{length}",
  "review.gap.earlier": "それより前",
  "review.gap.now": "いま",
  "review.why": "（録画を切っていた、録画できなかった、容量の上限で消した、自前の録画を入れる前の試行のどれか）",
  "review.verdict.notLinked": "直前の録画はこの時刻にも続いているが、この試行は録画に結び付いていない（自前の録画を入れる前の試行）。",
  "review.verdict.inGap": "{from}〜{to} は録画がなく、この試行はその間に始まっている{why}。",
  "review.verdict.maybe": "{from}〜{to} は録画がない。この試行がその間なら録画はない{why}。",
  "review.thisTrial": "この試行: {when}",
  "review.recordingBefore": "直前の録画: {range}",
  "review.recordingAfter": "直後の録画: {range}",
  "review.recording": "録画 {id}（{started} 開始）",
  "review.recordingLive": "録画中。ゲームを終えて録画が閉じると、ここで再生できる",
  "review.videoFailed": "録画を再生できません。ファイルが壊れているか、途中で切れています。試行を選び直すか「読み直す」を押すと、もう一度読み込みます。",
  "review.noVideoFolder": "ビデオフォルダが分からない",
  "review.noReference": "お手本なし",
  "review.comparing": "お手本「{name}」と比べる",
  "review.span": "この試行は映像の {start}〜{end}",
  "review.span.noEnd": "（終わりは録画外）",
  "review.span.outside": "{label} ・ いまは範囲外（{now}）",
  "review.marked": "{camp} の{mark}を {time} に記録{forwarded}",
  "review.forwarded": "（自動で次のキャンプへ。Z で戻せる）",
  "review.undone": "直前の印を消した",
  "review.deleted": "見直していた試行を消した",
  "refVideo.browser": "ブラウザで開く",
  "refVideo.browser.title": "いま再生している場面を YouTube（既定のブラウザ）で開く",
  "refVideo.frame": "お手本の動画",
  "refVideo.title": "お手本「{name}」の動画",
  "refVideo.at": "{time} から",
  "refVideo.error.embed": "この動画はアプリ内で再生できません（YouTube のエラー {code}）。「ブラウザで開く」で見てください。",
  "refVideo.error.other": "動画を再生できません（YouTube のエラー {code}）。「ブラウザで開く」で見てください。",

  // ── お手本 ──
  "reference.section": "お手本",
  "reference.listTitle": "このルートのお手本",
  "reference.listEmpty": "このルートのお手本はまだない。下の欄に時刻を入れるか、完走した試行から作る。",
  "reference.formTitle.new": "お手本を作る",
  "reference.formTitle.edit": "お手本を直す",
  "reference.editing": "「{name}」を直している",
  "reference.formHint":
    "各キャンプを倒したゲーム内時刻を入れる（例: 1:42）。殴り始めと YouTube の動画は任意で、入れると移動・戦闘の比較とお手本の場面が出る。",
  "reference.videoHelp.summary": "動画の時刻の合わせ方と「動画を見ながら入力」",
  "reference.videoHelp.1":
    "お手本の YouTube 動画を入れると、表のお手本の撃破・殴り始めを押してその場面を見られる。動画で最初のキャンプを殴り始めた瞬間に止めて、その動画の時刻を入れる。お手本に最初のキャンプの殴り始めがなければ、キャンプが出現した瞬間（0:55、グロンプは 1:07）で合わせる。",
  "reference.videoHelp.2":
    "「動画を見ながら入力」で、URL の動画をここで再生しながらキーで入れられる。最初のキャンプを殴り始めた瞬間に <kbd>S</kbd>（そこを 0:55 とする）、撃破のたびに <kbd>K</kbd>、殴り始めは <kbd>A</kbd>（任意）。ルートの順に、空いている欄へ入る。間違えたら <kbd>Z</kbd> で 1 つ戻すか、欄を直接直す。",
  "reference.field.kill": "撃破",
  "reference.field.start": "殴り始め",
  "reference.field.killPlaceholder": "1:42",
  "reference.name": "名前",
  "reference.defaultName": "お手本",
  "reference.champion": "チャンピオン（任意）",
  "reference.champion.title": "API の表記（例: Talon）。試行の集計をチャンピオンで絞るときにそろえる",
  "reference.champion.placeholder": "例: Talon",
  "reference.video": "お手本の動画（任意）",
  "reference.videoUrl": "YouTube の URL",
  "reference.anchor.title": "動画を止めて、そのときの動画の時刻を入れる（例: 4:13、1:02:03）",
  "reference.anchor.placeholder": "例: 4:13",
  "reference.anchor.start": "最初のキャンプ{camp}を殴り始めた場面（ゲーム内 {time}）が動画の",
  "reference.anchor.spawn": "最初のキャンプ{camp}が出現した場面（ゲーム内 {time}）が動画の",
  "reference.anchor.spawnNoStart": "お手本に殴り始めがないので、最初のキャンプ{camp}が出現した場面（ゲーム内 {time}）が動画の",
  "reference.anchor.camp": "（{name}）",
  "reference.save": "保存して選ぶ",
  "reference.overwrite": "上書きして選ぶ",
  "reference.fromTrial.title": "この試行をお手本にする",
  "reference.fromTrial.hint": "完走した試行の撃破と殴り始めとチャンピオンをお手本にする。殴り始めは、録画で印を打ったキャンプは印、ほかは被弾開始を使う。",
  "reference.fromTrial.submit": "お手本にして選ぶ",
  "reference.hasVideo": "動画あり",
  "reference.edit": "直す",
  "reference.edit.title": "名前、時刻、動画を直す",
  "reference.delete.title": "このお手本を消す（確認する）",
  "reference.dialog.title": "このお手本を消しますか",
  "reference.delete.note": "このお手本の時刻と動画の設定が消え、表と推移でこのお手本と比べられなくなります。",
  "reference.delete.selected": "いま選んでいるお手本なので、お手本は「なし」になります。",
  "reference.delete.kept": "試行、録画ファイル、YouTube の動画は残ります。元に戻せません。",
  "reference.withChampion": "{name}（{champion}）",

  // ── 動画を見ながら入力 ──
  "capture.open": "動画を見ながら入力",
  "capture.open.title": "URL の動画をここで再生し、キーで時刻を入れる",
  "capture.rate": "{rate} 倍",
  "capture.clear": "時刻を空にする",
  "capture.clear.title": "撃破、殴り始め、動画の時刻の欄を空にする。URL は残す（Z で戻せる）",
  "capture.frame": "お手本の動画（入力用）",
  "capture.wrote.anchor": "動画 {value} を合わせる場面",
  "capture.wrote.time": "{camp} の{field} {value}",
  "capture.last": "入れた: {what}",
  "capture.cleared": "時刻を空にした",
  "capture.nothingToUndo": "取り消せる入力がありません",
  "capture.undone": "1 つ取り消した",
  "capture.badUrl": "YouTube の動画の URL を入れてください（例: https://www.youtube.com/watch?v=…）",
  "capture.at.video": "動画 {time}",
  "capture.at.game": "ゲーム内 {time}",
  "capture.at.rate": "{rate} 倍速",
  "capture.noCamp": "（なし）",
  "captureKeys.sync": "<kbd>S</kbd> ここを {camp} の殴り始め（ゲーム内 {time}）にする",
  "captureKeys.kill": "<kbd>K</kbd> 撃破 → {camp}",
  "captureKeys.start": "<kbd>A</kbd> 殴り始め → {camp}",
  "captureKeys.fine": "<kbd>,</kbd><kbd>.</kbd> 0.1 秒",
  "captureKeys.rate": "<kbd>&lt;</kbd><kbd>&gt;</kbd> 速度",
  "capture.playerError": "この動画はアプリ内で再生できません（YouTube のエラー {code}）。時刻は手で入れてください。",
  "capture.syncFirst": "先に S で、最初のキャンプを殴り始めた場面を合わせてください",
  "capture.beforeZero": "ゲーム内 0:00 より前の場面になっています。S で合わせ直してください",
  "capture.allKills": "全キャンプの撃破が入っています。直すときは Z で取り消すか、欄を空にしてください",
  "capture.noStartSlot": "殴り始めを入れられるキャンプがありません（残りのキャンプはすべて入っています）",

  // ── ルート ──
  "route.section": "ルート",
  "route.hint": "作ったルートは、名前をいつでも変えられる。順番を直す・消すは、そのルートの試行とお手本がないときだけできる（組み込みのルートは変えられない）。",
  "route.formTitle.new": "ルートを作る",
  "route.formTitle.reorder": "ルートの順番を直す",
  "route.camps.label": "キャンプ（回る順に押す）",
  "route.order": "順番:",
  "route.draftEmpty": "（キャンプを順に押す）",
  "route.reordering": "「{name}」の順番を直している（いま: {camps}）。キャンプを新しい順に押す。",
  "route.name.placeholder": "例: 青始動 クルーグ抜き",
  "route.clear": "やり直す",
  "route.saveOrder": "順番を保存",
  "route.builtin": "組み込み",
  "route.usedBy": "使っている: {uses}",
  "route.unused": "未使用",
  "route.rename": "名前を変える",
  "route.rename.title": "名前はいつでも変えられる",
  "route.reorder": "順番を直す",
  "route.reorder.title": "キャンプの順番を作り直す",
  "route.delete.title": "このルートを消す",
  "use.trials": "試行 {count} 件",
  "use.references": "お手本{names}",
  "use.referenceName": "「{name}」",
  "route.lock.builtin": "組み込みのルートは変えられません。",
  "route.lock.running": "いま走っている試行のルートです。別のルートを選んでから直してください。",
  "route.lock.used": "{uses}が使っているので、順番は直せません（名前は変えられます）。",
  "route.lock.selected": "いま選んでいるルートです。別のルートを選んでから消してください。",
  /** After the selected route's name in the route list. */
  "route.selected": "（選択中）",
  "route.lock.references": "{uses}が使っているので消せません。お手本を先に消すか、別のルートで作り直してください。",
  "route.dialog.rename": "このルートの名前を変えますか",
  "route.dialog.delete": "このルートを消しますか",
  "route.dialog.what": "{name}（{camps}）",
  "route.dialog.newName": "新しい名前",
  "route.dialog.withTrials": "このルートの試行 {count} 件もすべて消します",
  "route.dialog.renameNote": "試行とお手本はそのままで、このルートの名前だけが変わります。",
  "route.dialog.renameOk": "変える",
  "route.dialog.trialsNote":
    "このルートの試行が {count} 件あります。試行を残すときは、「これまでの試行」の「ルートを変える」で別のルートへ移してから消してください。試行ごと消すと、録画ファイルは残りますが元に戻せません。",
  "route.dialog.unusedNote": "このルートを使う試行とお手本はありません。元に戻せません。",

  // ── 試行の付け替えと削除 ──
  "trialDialog.newRoute": "新しいルート",
  "trialDialog.noRoute": "付け替えられるルートがない。撃破や印が新しいルートのキャンプに収まり、完走した試行ならキャンプ数が同じルートだけを選べる。",
  "trialDialog.renamed": "{n} つ目の撃破: {from} → {to}",
  "trialDialog.delete": "この試行を消しますか",
  "trialDialog.reroute": "この試行のルートを付け替えますか",
  "trialDialog.what": "{trial}（{route}）",
  "trialDialog.deleteNote": "この試行が「これまでの試行」と集計から消えます。録画ファイルと、この試行から作ったお手本は残ります。元に戻せません。",
  "trialDialog.rerouteNote":
    "撃破の順番はそのままで、キャンプ名を新しいルートの順に振り直します。録画の印と殴り始めも順番どおりに付いていきます。区間、お手本との差、集計は新しいルートで計算し直し、この試行は新しいルートの「これまでの試行」に移ります。元のルートへは同じ操作で戻せます。",
  "trialDialog.rerouteOk": "付け替える",

  // ── エラーの帯（何をしようとして失敗したか） ──
  "action.save_reference": "お手本を保存できませんでした",
  "action.update_reference": "お手本を直せませんでした",
  "action.reference_from_trial": "試行からお手本を作れませんでした",
  "action.delete_reference": "お手本を消せませんでした",
  "action.save_route": "ルートを保存できませんでした",
  "action.rename_route": "ルートの名前を変えられませんでした",
  "action.reorder_route": "ルートの順番を直せませんでした",
  "action.delete_route": "ルートを消せませんでした",
  "action.delete_trial": "試行を消せませんでした",
  "action.reroute_trial": "試行のルートを付け替えられませんでした",
  "action.set_trial_excluded": "集計に入れるかを切り替えられませんでした",
  "action.manual_split": "手動で区切れませんでした",
  "action.undo_split": "区切りを取り消せませんでした",
  "action.set_trend_filter": "推移の絞り込みを変えられませんでした",
  "action.set_stats_filter": "集計の絞り込みを変えられませんでした",
  "action.set_history_len": "これまでの試行の表示件数を変えられませんでした",
  "action.get_snapshot": "アプリの状態を読み込めませんでした",
  "action.select_route": "ルートを選べませんでした",
  "action.select_reference": "お手本を選べませんでした",
  "action.set_record_trials": "記録を切り替えられませんでした",
  "action.set_recording": "録画を切り替えられませんでした",
  "action.set_language": "言語を切り替えられませんでした",
  "action.export_diagnostics": "診断情報を書き出せませんでした",
  "action.reveal_diagnostics": "フォルダを開けませんでした",
  "action.unknown": "操作できませんでした",
  "error.band": "{action}。{reason}",
  "error.band.retry": "{action}。もう一度試してください。",

  // ── バックエンドの文（src-tauri の Msg のキー） ──
  "error.internal": "{detail}",
  "error.carryOver": "前の版のデータを新しいフォルダに引き継げませんでした（{detail}）。いまは前の版のフォルダのまま使っていて、データは失われていません。ディスクに空きがあるか、%APPDATA% に「Jungle Lap」という名前のフォルダを作れるか（同じ名前のファイルがないか）を確かめてから、アプリを起動し直してください。直らなければ、ページの一番下の「診断情報を書き出す」で書き出して報告してください。",
  "error.trialNotFound": "試行が見つかりません",
  "error.referenceNotFound": "お手本が見つかりません",
  "error.referenceRouteNotFound": "お手本のルートが見つかりません",
  "error.referenceNoVideo": "お手本に動画がありません",
  "error.referenceEarlyKill": "キャンプが湧く前の撃破がある試行はお手本にできません",
  "error.referenceNotCompleted": "お手本にできるのは完走した試行だけです",
  "error.timesPerCamp": "キャンプの数だけ時刻を入れてください",
  "error.routeNotFound": "ルートが見つかりません",
  "error.builtinRoute": "組み込みのルートは変えられません",
  "error.routeNameMissing": "ルート名を入れてください",
  "error.routeNameRequired": "ルートの名前を入れてください",
  "error.routeCampsMissing": "キャンプを 1 つ以上入れてください",
  "error.routeCampsPress": "キャンプを回る順に 1 つ以上押してください",
  "error.reorderUsedRoute": "{uses}が使っているので、キャンプの順番を直せません。名前だけなら変えられます",
  "error.deleteRouteWithReferences": "{uses}が使っているので消せません。お手本を先に消すか、別のルートで作り直してください",
  "error.deleteRouteWithTrials": "{uses}が使っているので消せません。試行を別のルートへ移すか、試行ごと消してください",
  "error.reorderRunningRoute": "いま走っている試行のルートは、別のルートを選んでから順番を直してください",
  "error.deleteSelectedRoute": "いま選んでいるルートは消せません。別のルートを選んでから消してください",
  "error.currentTrialEdit": "現在の試行は、リセットで区切られてから消したり付け替えたりできます",
  "error.currentTrialExclude": "現在の試行は、リセットで区切られてから集計から外せます",
  "error.trendCount": "比べる回数は 1 以上にしてください",
  "error.reviewInProgress": "計測中の試行は見直せません",
  "error.markNoRecording": "この試行の録画が見つかっていません",
  "error.markNoGameTime": "録画の位置をゲーム時刻にできません",
  "error.markFailed": "印を付けられませんでした",
  "error.noCampAfterLast": "最後のキャンプの次はありません",
  "error.rerouteCompletedCamps": "完走した試行は、キャンプ数が同じ（{kills}）ルートにだけ付け替えられます",
  "error.rerouteTooManyKills": "撃破が {kills} 件あるので、キャンプが {camps} のルートには付け替えられません",
  "error.rerouteMarkOutside": "印を付けたキャンプが新しいルートにないので付け替えられません",
  "error.badClock": "「{text}」は時刻として読めません（例: 1:42）",
  "error.killMissing": "撃破の時刻を入れてください（例: 1:42）",
  "error.killBeforePrevious": "前のキャンプの撃破（{time}）より後の時刻にしてください",
  "error.startAfterKill": "このキャンプの撃破より前の時刻にしてください",
  "error.badYoutubeUrl": "「{url}」は YouTube の動画の URL として読めません（例: https://www.youtube.com/watch?v=xxxxxxxxxxx）",
  "error.badVideoTime": "「{text}」は動画の時刻として読めません（例: 1:02:03、3:15、-0:05）",
  "error.videoAnchorMissing": "最初のキャンプを殴り始めた場面が動画の何秒かを入れてください",
  "error.openBrowser": "ブラウザで開けませんでした: {detail}",
  "error.exportDiagnostics": "選んだ場所に書き込めませんでした（{detail}）。別の場所を選んでください。",
  "error.revealDiagnostics": "zip を保存したフォルダをエクスプローラーで開いてください（{detail}）。",
  "error.recordNoVideoFolder": "ビデオフォルダが分からないので録画できません",
  "error.recordFolder": "{path} を作れません: {detail}",
  "error.recordLowSpace": "空き容量が 1GB 未満なので録画しません",
  "error.recordStart": "録画を始められません: {reason}",
  "error.recordFinish": "録画の終わりでエラーが起きました: {reason}",
  "error.recordUnsupportedOs": "この OS では録画できません",
  "error.capture.timeout": "録画の準備が 10 秒で終わりません",
  "error.capture.mediaFoundation": "Media Foundation を始められません",
  "error.capture.videoProcessing": "GPU の映像処理が使えません",
  "error.capture.converterSetup": "映像の変換を準備できません",
  "error.capture.convert": "映像を変換できません",
  "error.capture.output": "映像の出力先を作れません",
  "error.capture.texture": "映像の置き場を作れません",
  "error.capture.gpu": "GPU を使えません",
  "error.capture.unsupported": "画面の取得が使えません（Windows 10 1903 以降が要ります）",
  "error.capture.window": "LoL の画面を取得できません",
  "error.capture.encoderStart": "H.264 の符号化を始められません",
  "error.capture.captureStart": "LoL の画面の取得を始められません",
  "error.capture.frame": "フレームを読めません",
  "error.capture.encode": "H.264 に書けません",
  "error.capture.finalize": "録画を閉じられません",
  "error.detail": "{text}: {detail}",

  // ── ガイド ──
  "guide.title": "ジャングル フルクリア練習ガイド",
  "guide.toc.prep": "1. 準備",
  "guide.toc.record": "2. 記録",
  "guide.toc.review": "3. 録画で見直す",
  "guide.toc.table": "4. 表の読み方",
  "guide.toc.stats": "5. 集計と練習の回し方",
  "guide.toc.trend": "6. 推移",
  "guide.toc.about": "このアプリについて",
  "guide.prep": `<h3>1. 準備</h3>
        <p>
          画面は上から「いま」（現在の試行）、「振り返る」（これまでの試行、録画で見直す、集計、推移）、「準備」（お手本、ルート）の順に並ぶ。上部の 3 つのリンクで、それぞれの始まりへ移れる。「振り返る」「準備」の始まりにも、ほかのまとまりへのリンクがある。試行もお手本もないうちは、現在の試行の場所に「はじめに」と次にやることが出る。
        </p>
        <h4>ゲームを練習ツールで起動する</h4>
        <p>
          アプリは、ゲームが公開する Live Client Data API を 0.25 秒ごとに読んで撃破を検知する。練習ツールでゲームに入ると、上部の「ゲーム待ち」が「接続中」に変わる。
        </p>
        <p>
          記録するのは練習ツールのときだけである。ランク戦、通常戦、ARAM などほかのモードでは何も記録せず（画面の録画もしない）、上部に「練習ツール以外」と出る。練習ツールの途中でほかのモードを検知したら、その時点で試行を区切り、録画も終える。
        </p>
        <h4>ルートとお手本を選ぶ</h4>
        <ul>
          <li><strong>ルート</strong>：上部の「ルート」で選ぶ。組み込みは「赤始動 6 キャンプ」と「青始動 6 キャンプ」。ほかの順番は「ルートを作る」でキャンプを順に押して保存する。キャンプを 1 つだけにすると、そのキャンプの反復練習になる。</li>
          <li><strong>お手本</strong>：比べる相手のタイム。上部の「お手本」で選ぶ。「お手本」の節の「お手本を作る」で各キャンプの撃破時刻を入れて作るか（手で打つか、下の「動画を見ながら入力」）、「この試行をお手本にする」で自分の完走した試行から作る。お手本を選ばないと、表に差が出ない。お手本を選んでいないうちは、現在の試行が完走するとその表の下にも「この試行をお手本にする」が出る。完走してすぐリセットしたときは、次の周の表の下に「直前の完走をお手本にする」が出る。作ったお手本は、同じ節の一覧の「直す」「消す」で直したり消したりする。</li>
          <li><strong>チャンピオン</strong>：試行を始めたときに API から取って自動で記録する。入力は要らない。お手本には任意で入れる。</li>
        </ul>
        <h4>お手本を動画を見ながら入れる</h4>
        <p>「お手本の動画（任意）」に YouTube の URL を入れて「動画を見ながら入力」を押すと、入力欄の下で動画が再生され、キーで時刻を入れられる。入れ先のキャンプは選んでいるルートの順で決まり、動画の下のキーの行に出る。</p>
        <table class="guide-keys">
          <tbody>
            <tr><th><kbd>S</kbd></th><td>いまの場面を 1 つ目のキャンプの殴り始めとして合わせる。殴り始めが空なら出現（0:55、グロンプは 1:07）として合わせる。最初に押す。</td></tr>
            <tr><th><kbd>K</kbd></th><td>撃破。撃破が空いている最初のキャンプに入る。</td></tr>
            <tr><th><kbd>A</kbd></th><td>殴り始め（任意）。次に倒すキャンプから先で、殴り始めが空いている最初のキャンプに入る。</td></tr>
            <tr><th><kbd>Z</kbd></th><td>直前のキー入力を取り消す。</td></tr>
            <tr><th><kbd>,</kbd> <kbd>.</kbd> / <kbd>←</kbd> <kbd>→</kbd></th><td>止めて 0.1 秒動かす／2 秒動かす。</td></tr>
            <tr><th><kbd>&lt;</kbd> <kbd>&gt;</kbd> / <kbd>Space</kbd></th><td>再生速度を下げる、上げる／再生と停止。</td></tr>
          </tbody>
        </table>
        <p>入った値は欄で直せる。「時刻を空にする」は撃破、殴り始め、動画の時刻の欄を空にする（URL は残り、<kbd>Z</kbd> で戻せる）。保存はふつうの入力と同じく「保存して選ぶ」で行う。</p>
        <h4>時間の基準</h4>
        <p>
          表の時刻は、試行の開始（ゲーム開始か最後のリセット）を 0:00 とした経過時間である。キャンプは 0:55 に初めて湧く（グロンプだけ 1:07）。1 つ目のキャンプの区間は、この湧きの時刻から測る。
        </p>`,
  "guide.record": `<h3>2. 記録</h3>
        <ol>
          <li>ルートどおりにフルクリアする。キャンプを倒すたびに「現在の試行」の表が埋まる（撃破はゴールドの増え方で検知する）。</li>
          <li>練習ツールの「試合をリセット」（Ctrl+Shift+P）を押すと、試行が区切られて次の試行が始まる。リセットとフルクリアを繰り返すだけで、試行が「これまでの試行」にたまる。「これまでの試行」は直近の数件から出し、下のボタンで古い試行も出す。アプリを開き直すか、上部でルートを選び直すと、直近の数件に戻る。</li>
        </ol>
        <ul>
          <li><strong>完走</strong>：ルートのキャンプをすべて倒した試行。</li>
          <li><strong>中断</strong>：すべて倒す前にリセットした試行。倒したキャンプまで残る。</li>
        </ul>
        <p>
          自動の区切りが外れたら、「現在の試行」の「手動で区切る」と「直前の区切りを取り消す」で直す。無限ゴールドを有効にするとゴールドが増えないので、撃破を自動で検知できない。
        </p>
        <h4>試行を付け替える・消す</h4>
        <p>「これまでの試行」の各試行の見出しにあるボタンで直す（ウィンドウの幅が 800 以下のときは、見出しの「…」を押すと出る）。「ルートを変える」と「消す」は確認のダイアログが出て、確かめてから実行する。試行を開いた中の「集計に入れる」は確認なしで切り替わる（「6. 推移」を見る）。</p>
        <ul>
          <li><strong>ルートを変える</strong>：違うルートを選んだまま走った試行を、実際に走ったルートの試行にする。撃破の順番はそのままで、キャンプ名を新しいルートの順に振り直す。録画の印と殴り始めも順番どおりに付いていく。区間、お手本との差、集計は新しいルートで計算し直し、試行はそのルートの「これまでの試行」に移る。完走した試行はキャンプ数が同じルートにだけ、中断した試行は撃破と印がキャンプに収まるルートにだけ付け替えられる。</li>
          <li><strong>消す</strong>：試行を表と集計から外す。元に戻せない。録画ファイルは消さず、その試行から作ったお手本も残る。</li>
        </ul>
        <p>「現在の試行」は、リセットで区切られて「これまでの試行」に移ってから直す。</p>
        <h4>ルートを直す・消す</h4>
        <p>画面下の「ルート」の一覧で、作ったルートを直す。組み込みのルートは直せない。</p>
        <ul>
          <li><strong>名前を変える</strong>：いつでも変えられる。試行とお手本はそのまま残る。</li>
          <li><strong>順番を直す</strong>：そのルートの試行とお手本がないときだけ使える。試行はキャンプの順番で撃破を数えるので、使われているルートの順番を変えると過去の試行のキャンプ名がずれる。違う順番で回るなら、新しいルートを作る。</li>
          <li><strong>消す</strong>：いま選んでいるルートとお手本があるルートは消せない（お手本を先に消すか、別のルートで作り直す）。試行があるルートは、試行を「ルートを変える」で別のルートへ移してから消すか、ダイアログの「このルートの試行 N 件もすべて消します」に印を付けて試行ごと消す。試行ごと消すと元に戻せない。録画ファイルは消さない。</li>
        </ul>
        <h4>記録しない練習</h4>
        <p>
          コンボ、ガンクの動き、別のルートの試しなど、フルクリア以外の練習では上部の「記録」の印を外す。外しているあいだは試行を作らず、保存せず、録画もしない（「録画」は押せなくなる）。練習ツールにいると、上部の状態が橙の「記録オフ」になり、「現在の試行」の場所にも「記録オフ」と出る。この設定は次の起動にも引き継ぐので、フルクリアの練習に戻るときは印を付け直す。
        </p>
        <ul>
          <li><strong>途中で外す</strong>：走っている試行はその時点で区切り、中断として残す。録画もそこで止める。</li>
          <li><strong>途中で付ける</strong>：その時点からではなく、次のリセットから新しい試行として記録し、録画も始める。それまで「現在の試行」に「練習ツールの『試合をリセット』（Ctrl+Shift+P）を押すと、そこから記録する」と出て、録画の札は「リセット待ち」になる。何も買わず、キャンプも倒していなければ、アイテムを 1 つ買ってから「試合をリセット」を押す（何も変わらないリセットは検知できないことがあるため）。いま走っている分は保存せず、その前に区切った試行は保存してある。ゲームに入る前に付けたときは、ゲームの始まりから記録する。</li>
          <li><strong>途中でルートを選び直す・通信が途切れる</strong>：撃破のあとにルートを選び直したときや、ゲームとの通信が途切れて同じ試合に戻ったときは、それまでの試行はそこで区切って残し、次のリセットから記録する。切断のあとは、次のリセットを見るまで記録しない。試合の途中でアプリを開いたときも、次のリセットから記録する。保存する試行は、いつもリセットから数える。最初の撃破の前に選び直したときは、ルートだけが替わる。</li>
        </ul>
        <h4>湧く前の撃破の除外</h4>
        <p>
          キャンプが湧く前のゴールドの増加（リセット直後の購入の取り消しや売却）は、撃破にしない。前の版で記録された湧く前の撃破は、表と集計でその撃破から先を数えず、「これまでの試行」に「湧く前の撃破を除外」と出す。そうした試行はお手本にできない。
        </p>`,
  "guide.review": `<h3>3. 録画で見直す</h3>
        <p>
          Windows では、アプリがゲームの画面を自分で録画し、試行の映像を出す。上部の「記録」と「録画」に印があれば、練習ツールの試合に接続してから LoL の画面が見つかったときに録画を始め（ほかのモードでは録画しない）、ゲームから切断したときかアプリを閉じたときに止める。録画中は上部に「録画中」と出て、LoL の画面のまわりに Windows の黄色い枠が出る（録画には映らない）。音声は録らない。
        </p>
        <p>
          録画はビデオフォルダの「Jungle Lap」に、1 ゲーム 1 本で保存する（1080p・30fps・8Mbps、30 分で約 1.8GB）。このアプリが作った録画の合計が 20GB を超えると、古いものから消す。試行は始まったときの録画に結び付くので、録画がない試行は「これまでの試行」で「録画なし」になり、「録画で見直す」の一覧には出ない（LoL Guide の録画は読まない）。「録画で見直す」で試行を選ぶか（「これまでの試行」と同じく、上部で選んでいるルートの、録画のある試行が出る）、「これまでの試行」の「録画で見る」を押す。
        </p>
        <h4>印を打つキー</h4>
        <table class="guide-keys">
          <tbody>
            <tr><th><kbd>A</kbd></th><td>殴り始め。移動と戦闘を分けるのに使う。</td></tr>
            <tr><th><kbd>Shift</kbd>+<kbd>A</kbd></th><td>次のキャンプの殴り始め。前のキャンプを倒しきる前に次を殴り始めたときに使う。</td></tr>
            <tr><th><kbd>D</kbd></th><td>離脱開始。そのキャンプへの最後の攻撃で次へ向かい始めたところ（撃破より前）で打つ。</td></tr>
            <tr><th><kbd>Z</kbd></th><td>直前の印を取り消す。</td></tr>
            <tr><th><kbd>←</kbd> <kbd>→</kbd> / <kbd>Space</kbd></th><td>2 秒戻る、2 秒進む／再生と停止。</td></tr>
          </tbody>
        </table>
        <p>印がどのキャンプに付くかは、動画の下のキーの行に出る。細かい決まりは「録画で見直す」の「使い方」にある。</p>
        <h4>場面へ飛ぶ</h4>
        <ul>
          <li>「録画で見直す」の表の行を押すと、そのキャンプの戦闘の少し前から再生する。</li>
          <li>表の青い実線の枠の時刻ボタンは、自分の録画のその場面を再生する。「これまでの試行」の表から押すと、「録画で見直す」をその試行で開く。</li>
          <li>紫の点線の枠で ▶ 付きの時刻ボタンは、お手本の YouTube 動画のその場面を再生する。お手本に動画を付けたとき（「お手本」の節の「お手本の動画」）だけ出る。</li>
        </ul>`,
  "guide.table": `<h3>4. 表の読み方</h3>
        <h4>まず累計差を見る</h4>
        <p>
          撃破の<strong>累計差</strong>は、そのキャンプを倒した時点でお手本より何秒遅れているかである（＋が遅れ、赤が遅く緑が速い）。最後のキャンプの累計差が、試行全体の差（総合差）になる。0.5 秒以下の差は誤差として灰色にする。
        </p>
        <h4>区間を分けて原因を絞る</h4>
        <p>「区間の増減」は、そのキャンプの区間で累計差がいくら増えたかである。区間は移動と戦闘に分かれ、印 <kbd>D</kbd> を打ったキャンプでは重なりと実際の移動も出る。</p>
        <ul>
          <li><strong>移動</strong>：前のキャンプの撃破（1 つ目は湧き）から、このキャンプを殴り始めるまで。</li>
          <li><strong>戦闘</strong>：殴り始めてから撃破まで。移動と戦闘の和が区間になり、お手本との差（移動差と戦闘差）の和が区間の増減になる。</li>
          <li><strong>重なり</strong>：離脱開始（印 <kbd>D</kbd>）から撃破まで。倒れる前に次へ向かい始めていた時間。</li>
          <li><strong>実際の移動</strong>：前のキャンプの離脱開始から、このキャンプを殴り始めるまで。</li>
        </ul>
        <p>秒数そのものは、「解釈」の見出しの「内訳を出す」で開く。</p>
        <p>
          手前のキャンプを速く倒しても、次のキャンプを殴り始めるのが遅れれば、総合では損になりうる。撃破の累計差だけでなく、次のキャンプの殴り始めの累計差と移動差も見る。
        </p>
        <h4>一番損した区間</h4>
        <p>
          表の上の 1 行は、お手本に対して累計差が一番増えた区間と、それが移動と戦闘のどちらで増えたかを出す。その下の「次:」は最初に確かめること、「ほかの候補」はそのほかの確認点である。0.5 秒を超えて損した区間がなければ、そう出る。
        </p>
        <h4>殴り始めの由来</h4>
        <p>
          殴り始めは API に出ない。印 <kbd>A</kbd> を打っていないキャンプは、体力が下がり始めた時刻（被弾開始）で代用し、表に「被弾」と出る。被弾開始は実際の殴り始めより約 0.7 秒遅い。自分とお手本で由来が違うと、移動差と戦闘差に「?」が付く。
        </p>`,
  "guide.stats": `<h3>5. 集計と練習の回し方</h3>
        <h4>集計で見られるもの</h4>
        <p>
          「集計」は、選んでいるルートの試行を、キャンプごとの自己ベスト、平均、ばらつき（標準偏差）でまとめる。撃破（累計）と区間のそれぞれで出し、お手本を選んでいればお手本との差も出す。区間のばらつきが一番大きいキャンプは「一番ばらつく区間」として名前が出る。累計のばらつきは後ろのキャンプほど積み上がるので、不安定なキャンプは区間のばらつきで比べる。
        </p>
        <h4>絞り込み</h4>
        <ul>
          <li><strong>チャンピオン</strong>：すべて、チャンピオンごと、不明（記録できなかった試行）から選ぶ。</li>
          <li><strong>期間</strong>：すべて、今日、直近 10 回、直近 30 回から選ぶ。</li>
          <li><strong>中断した試行</strong>：既定は完走だけを数える。「中断した試行も到達したキャンプまで含める」をチェックすると、中断した試行も倒したキャンプまで数える。表の各キャンプの件数は、そのキャンプまで来た試行の数になる。</li>
        </ul>
        <p>
          「直近 N 回」は、いま数えている試行の新しい方から N 件である。完走だけなら完走から、中断を含めるなら完走と中断を合わせて数える。有効な撃破のない試行（湧く前の撃破しかない試行）と計測中の試行は数えない。表の上の文の「集計から外した」「湧く前の撃破がある」の件数も、その N 件の一番古い試行から後だけを数える。
        </p>
        <h4>練習の回し方</h4>
        <ol>
          <li>集計で、お手本差の大きいキャンプ（苦手）と、区間のばらつきの大きいキャンプ（不安定）を見つける。</li>
          <li>次のフルクリアで、そのキャンプを意識して回る。</li>
          <li>録画で見直し、印 <kbd>A</kbd> と <kbd>D</kbd> を打って、移動と戦闘のどちらで遅れたかを確かめる。</li>
          <li>しばらく回したら、期間を「直近 10 回」にして、そのキャンプの平均とばらつきが変わったかを見る。伸びたかどうかは「推移」でも見られる。</li>
        </ol>`,
  "guide.trend": `<h3>6. 推移</h3>
        <p>
          「推移」は、ルートの完走した試行のクリアタイム（最後のキャンプの撃破の時刻、試行の開始から）を記録順に折れ線で出す。お手本を点線で引き、ベストを二重丸、最新を太い輪にして、点の横に「ベスト」「最新」と書く。外した回は横軸に小さい × を置く。中断した試行は入れない。日時のない古い試行も記録順に並べ、日時の欄は空にする。
        </p>
        <h4>選べるもの</h4>
        <ul>
          <li><strong>推移のルート</strong>：上部で選んでいるルートとは別に選べる。アプリを起動したときは、いちばん最近の試行のルートになる。</li>
          <li><strong>チャンピオン</strong>：集計と同じく、すべて、チャンピオンごと、不明から選ぶ。アプリを起動したときは、いちばん最近の試行のチャンピオンになる（チャンピオンが分からない試行なら「すべて」）。</li>
          <li>選び直したルートとチャンピオンは、アプリを閉じるまで保つ。次に起動したときは、また最近の試行に合わせる。</li>
          <li><strong>比べる回数</strong>：最初の何回と直近の何回の平均を比べるか（既定 3 回）。選んだ回数は次の起動にも引き継ぐ。完走が少ないときは、最初と直近が重ならないよう、完走の半分までに減らす。完走が 1 回だけなら比べず、その 1 回をベストとして出す。</li>
          <li><strong>お手本</strong>：そのルートのお手本から選ぶ。上部で選んでいるお手本がそのルートのものなら、最初はそれになる。</li>
        </ul>
        <h4>読み方</h4>
        <ul>
          <li>上の数字は、直近の N 回の平均（お手本差と、最初の N 回からの変化）、ベスト（お手本差）、最初の N 回の平均、お手本のクリアタイムである。</li>
          <li>「区間ごとの変化」は、前の撃破から次の撃破まで（1 つ目は湧きから）の区間ごとに、最初の N 回と直近の N 回の平均、ベスト、お手本、直近とお手本の差、最初からの変化を出す。直近−お手本が ＋（赤）の区間はまだ伸ばせる区間で、一番大きい区間を表の上の「次:」に出す。最初からが − の区間は速くなった区間である（自分の昔との比較なので色は付けない）。</li>
          <li>グラフの点か、「試行ごとのタイム」の「#14」のような回の番号を押すと、その試行を開く。上部で同じルートを選んでいれば「これまでの試行」で開き（出ていない古い試行は、そこまで一覧を広げる）、ほかは「録画で見直す」で開く。</li>
        </ul>
        <h4>外れ値を集計から外す</h4>
        <p>
          検出がずれていた古い試行や、事故の回（区間が 50 秒など）は、「推移」の「試行ごとのタイム」か、「これまでの試行」で試行を開いた中の「集計に入れる」の印を外す。外した試行は推移と集計（自己ベスト・平均・ばらつき）に入らないが、消えはせず、表と「これまでの試行」に「集計外」と出て残る。印を付け直せばいつでも戻せるので、確認は出ない。現在の試行は、リセットで区切られてから外す。
        </p>`,
  "guide.about": `<h3>このアプリについて</h3>
        <p>
          Jungle Lap isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
        </p>
        <p>
          （訳）Jungle Lap は Riot Games が承認したものではなく、Riot Games や Riot Games の作品の制作・運営に公式に関わる人の見解や意見を表すものではない。Riot Games と関連するすべての作品は、Riot Games, Inc. の商標または登録商標である。
        </p>
        <ul>
          <li>ゲームには書き込まず、入力も自動化しない。読むのは、ゲームが自分の PC に公開する Live Client Data API の自分の数値だけである。</li>
          <li>記録は練習ツールのときだけ行う。記録したデータはこの PC の中にだけ保存し、外へは送らない。お手本の動画は YouTube の埋め込みで再生する。</li>
          <li>ライセンスは MIT。ソースコードは GitHub の funamoto-lol/jungle-lap にある。</li>
          <li>画面の言語は、ページの一番下の「言語」で切り替えられる（既定は OS の言語）。</li>
        </ul>
        <h4>不具合を報告する</h4>
        <p>
          アプリは、ゲームから読んだ数値と、試行をいつ、なぜ始めて終えたかを、この PC のデータフォルダの diagnostics に記録している（合計 20 MB まで。あふれたら今日の分を残して古い日から消す）。
          試行の始まりがずれた、撃破を取りこぼしたなどの不具合は、ページの一番下の「診断情報を書き出す」で zip を保存し、GitHub の funamoto-lol/jungle-lap の Issue に添えて、起きた日時とやったことを書く。
          zip にはサモナー名や Riot ID、ルートとお手本の名前、録画は入らない。外へ送るのは、自分で Issue に添えたときだけである。
        </p>`,
} as const satisfies Record<string, Message>;

/** Every key of the window's texts. */
export type Key = keyof typeof messages;
export type JaMessages = typeof messages;

const ja: Language = {
  code: "ja",
  name: "日本語",
  locale: "ja-JP",
  messages: { ...messages },
};

export default ja;
