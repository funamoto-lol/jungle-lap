# Jungle Lap

[![CI](https://github.com/funamoto-lol/jungle-lap/actions/workflows/ci.yml/badge.svg)](https://github.com/funamoto-lol/jungle-lap/actions/workflows/ci.yml)

[日本語](README.md) | English

A Windows practice app for League of Legends junglers.
It times your full clear camp by camp, compares each split with a reference, and shows whether you lost the time traveling or fighting.
The page for players (screens, install, how to use it) is at <https://jungle-lap.funamoto.lol/en/>.

It tracks runs only in Practice Tool (`gameData.gameMode` is `PRACTICETOOL` in the Live Client Data API).
In ranked, normal and every other mode it records nothing (no screen recording either), and the header says **Not Practice Tool**.

The app shows Japanese or English. It follows your Windows language (English unless it is Japanese), and you can switch it under **Language** at the bottom of the window.

This README covers what players need. The developer notes (how detection works, the data file, the recording format, the build) are in Japanese under [docs/](docs/development.md), and the UI guidelines are in [DESIGN.md](DESIGN.md).

## Your data

- The app never writes to the game and never automates input. It reads only your own numbers from the Live Client Data API that the game serves on your PC (`https://127.0.0.1:2999`).
- Runs, routes, references and recordings stay on your PC (`%APPDATA%\Jungle Lap\` and `Jungle Lap` in your Videos folder). Nothing is sent anywhere.
- The only outside connection is playing a reference's YouTube video in the embedded player.
- To track down bugs, the app logs the numbers it reads from the game and what it decided in `%APPDATA%\Jungle Lap\diagnostics\` (see **Report a bug** below). This is not sent anywhere either.

## Report a bug

For a bug such as a run that started at the wrong time, a missed kill, or a run that should have been saved but wasn't:

1. Click **Export diagnostics** at the very bottom of the page. It lists what goes into the zip and what doesn't; check it, click **Choose where to save**, and pick a place. The save dialog opens in Downloads (Documents is often synced to OneDrive), and the file name carries the date and time on your PC's clock.
2. [Open an issue](https://github.com/funamoto-lol/jungle-lap/issues/new?template=bug_report.md). Say roughly when it happened, what you did (a reset, choosing a route again, turning tracking off and on, ...), what you expected and what happened.
3. Attach the saved zip to the issue (drag it into the issue's text box).

The zip holds:

- `diagnostics/<date>.jsonl`: the log of the last 7 days, one file per UTC date.
- `about.json`: versions of the app, the OS and WebView, your time zone offset from UTC, your settings, how many runs, routes and references are saved, and the times of the latest 20 runs.

It holds no summoner name or Riot ID, no champions, no names of routes or references, and no recordings.
The zip leaves your PC only when you attach it to an issue yourself.

## License and Riot Games notice

MIT ([LICENSE](LICENSE)).

Jungle Lap isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.

## Code signing policy

The installer is not signed yet.
We are applying to SignPath Foundation for free code signing.
Until it is approved, Windows shows the SmartScreen warning described under [Install](#install-windows).

Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

### Roles and members

Jungle Lap is developed by one person, funamoto.
So funamoto (an owner of the GitHub organization [funamoto-lol](https://github.com/funamoto-lol)) holds all three roles.

- Committers: funamoto, who may change the source without another person's review. funamoto's own changes also go through pull requests and reach main only after CI (checks and build) passes.
- Reviewers: funamoto, who reviews every pull request from other people before it is merged.
- Approvers: funamoto, who approves the signing request of each release by hand.

Only the installer that GitHub Actions builds from this repository's source is signed.

### Privacy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

- The app connects outside only when you play a reference's YouTube video (the `youtube-nocookie.com` embed and **Open in browser**). YouTube's privacy policy applies then.
- Runs, recordings and diagnostics stay on your PC (see [Your data](#your-data)). The diagnostics zip leaves your PC only when you attach it to an issue yourself.
- The project page (<https://jungle-lap.funamoto.lol/en/>) counts visits and clicks on the tester sign-up links with [GoatCounter](https://www.goatcounter.com/). It uses no cookies and collects nothing that identifies you. The app itself counts and sends nothing about how you use it.

## Install (Windows)

Requirements: 64-bit Windows 10 (1903 or later) or Windows 11, and the League of Legends Practice Tool.

Jungle Lap is currently under review by Riot Games. Until the review is done, it's only available to testers. Sign up and you'll get a download link within 24 hours. Windows only.

1. [Sign up as a tester](https://forms.gle/9aNm7yB9KHEi4wL18).
2. Download the installer (`Jungle.Lap_x64-setup.exe`) from the link you receive.
3. Run the file. The installer is not signed, so Windows shows **Windows protected your PC** (Microsoft Defender SmartScreen).
4. Click **More info**, then **Run anyway**.
5. Follow the installer. It needs no administrator rights and installs for your user only.
6. Start Jungle Lap from the Start menu and, with the app open, enter a Practice Tool game. If you were in the game already, reset the time once (if you haven't bought anything or killed a camp, buy one item first).

- To update, install the new setup.exe the same way (there is no auto-update yet). Your data stays (from 0.2.0, see [Where your data moved](#where-your-data-moved)). If the installer removes the old version first and its uninstaller appears, leave **Delete the application data** unticked: ticking it deletes the data before it is carried over.
- To remove it, uninstall Jungle Lap from Windows **Settings → Apps → Installed apps**. If the uninstaller offers **Delete the application data** and you tick it, your runs and routes (`%APPDATA%\Jungle Lap\`) go too. Recordings (`Jungle Lap` in Videos) stay.
- On a PC with **Smart App Control** turned on (Windows 11), unsigned apps may be blocked.

### Where your data moved

From 0.3.0 the app keeps its data in `%APPDATA%\Jungle Lap\`. Up to 0.2.0 the folder was named after the app's identifier.
On a start with no `%APPDATA%\Jungle Lap\store.json`, it looks at these old folders in order and copies everything in the first one that has a `store.json` (folders such as `diagnostics\` too):

1. `%APPDATA%\dev.kumewata.junglelap\` (Jungle Lap up to 0.2.0)
2. `%APPDATA%\dev.kumewata.jungleclear\` (Jungle Clear, the old name)

The old folder is left as it is. Runs you track in an old version after 0.3.0's first start are not copied.
If the copy fails (no free disk space, another app holding a file open), the app uses the old folder as it is for that run and says so in a band at the top. The next start tries again.
Ticking **Delete the application data** when you uninstall Jungle Lap removes the 0.2.0 folder too; you may also delete it yourself.
Only the tables' **Show details** isn't carried over, as it lives in the WebView's storage; click it once more.

### Moving from Jungle Clear (the old name)

Jungle Lap installs as a separate app and does not replace Jungle Clear.
On its first start, if it has no data of its own, it copies the data from Jungle Clear's folder (`%APPDATA%\dev.kumewata.jungleclear\`, see above) and renames the recordings folder `Jungle Clear` to `Jungle Lap`. The old data folder is left as it is.
Check that your routes, references, runs and recordings are there, then uninstall Jungle Clear (leave **Delete the application data** unticked).
Runs you track in Jungle Clear after Jungle Lap's first start are not copied.

## How to use it

Click **Guide** at the top of the window for a step-by-step practice guide. In short:

1. **Pick a route.** Use a built-in one (“Red start, 6 camps” or “Blue start, 6 camps”) or make your own with **Make a route** by clicking the camps in order.
2. **Make a reference.** Enter the in-game time each camp died (e.g. `1:42`), enter them with keys while watching a YouTube clear (**Type while watching**), or turn one of your completed runs into a reference (**Use a run as the reference**). You can skip this at first: runs are tracked without a reference, and once the current run is a full clear, **Use this run as the reference** appears under its table (after a reset, **Use the last completed run as the reference** under the next run's table).
3. **Clear in Practice Tool.** Each kill fills the split table. A time reset ends the run, and it is kept under **Past runs**, which starts with the latest few (the buttons under it bring up older runs). If you choose another route after a camp is down, or the game connection drops mid-game, the run so far is kept and tracking resumes at the next time reset. The same goes when you open the app in the middle of a game. Meanwhile **Current run** tells you to reset the time in Practice Tool (buying one item first if you haven't bought anything or killed a camp, since a reset that changes nothing may go unnoticed), and the recording pill says **Waiting for reset**. That way every saved run is timed from a reset (or the game start).
4. **Review the recording.** From the **Biggest loss** and **Next:** lines, open the moment in the app's own recording. Mark when you engage (`A`) and leave (`D`) a camp to split travel from fight exactly.
5. **Watch your progress** with **Stats** and **Trend**: find the camps you lose time on and the ones that vary, practice them, and check whether your recent runs changed.

Uncheck **Track** in the header for practice that is not a full clear (combos, ganks, trying another route). While it is off the app saves no runs and records nothing.

Recording works on Windows only. It needs about 60 MB a minute, and the app deletes its oldest recordings once they pass 20 GB in total.
