# リリースと紹介ページ（オーナー向け）

README から移した、オーナー向けの手順である。

## リリースの作り方（オーナー向け）

1. `tauri.conf.json`・`Cargo.toml`・`Cargo.lock`・`package.json` の `version` をそろえて上げ、Release の説明（日本語、次に英語）を `.github/release-notes/<版>.md` に書いて、main に入れる。
2. `jungle-lap-v<版>`（例 `jungle-lap-v0.2.0`）の tag を打って push する。
3. `CI` ワークフローが検査とビルドのあと、setup.exe と `.github/release-notes/<版>.md` の説明を付けた draft の GitHub Release「Jungle Lap <版>」を作る。tag と `tauri.conf.json` の版が違うときと、その版の説明のファイルがないときは失敗する。setup.exe は、版の入った `Jungle.Lap_<版>_x64-setup.exe` と、版のない `Jungle.Lap_x64-setup.exe` の 2 つの名前で付ける。紹介ページはテスターの申し込みフォームだけを案内し、setup.exe へは直接リンクしない。`https://funamoto.lol/jungle-lap/download` の転送は残しており、その転送先の `releases/latest/download/Jungle.Lap_x64-setup.exe` は版のない名前を指すので、公開した最新の Release に版のない名前がないと転送先が 404 になる。
4. Release の説明を確かめて公開する。

## 紹介ページ（オーナー向け）

紹介ページは `site/` の静的な HTML と CSS で、`Pages` ワークフローが main の `site/` の変更を GitHub Pages に公開する。
リポジトリの Settings → Pages の Source を「GitHub Actions」にしておく。
チュートリアル動画は、`site/index.html` の動画の節にあるリンク `https://www.youtube.com/watch?v=` の後ろに YouTube の動画 ID（11 文字）を入れると、節とヘッダーの「動画」が出て、youtube-nocookie.com の埋め込みになる。ID が空のあいだは、節もリンクも出ない。
色と文字の大きさは `src/styles.css` の冒頭のトークンを写している。トークンを変えたら `site/style.css` も合わせる。
