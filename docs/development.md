# 開発の始め方（チームの人向け）

EVライフログの開発に加わる人のための手順です。AI に作業させるときの決まりは [AGENTS.md](../AGENTS.md) にまとめてあり、Claude Code・Codex・Cursor・GitHub Copilot・Gemini などはそれを読みます。

## 1. 用意するもの
- Node.js（LTS 版）と Git
- GitHub のアカウント（変更を出すには、伊藤さんにリポジトリの共同作業者に招待してもらう）
- iPhone で試すなら TestFlight アプリ（招待のリンクは伊藤さんから）
- ビルドや自動更新の配信もするなら、Expo のアカウント（伊藤さんに EAS のプロジェクトへ招待してもらう）

## 2. 手元で動かす
```bash
git clone https://github.com/masakingduck5577-blip/ev-life-log.git
cd ev-life-log
npm ci
npx expo start --web
```
ブラウザが開いたら「お試しで見る（架空の7日間）」を押すと、試験用データで結果まで見られます。下の「テスト操作」で日付を進められます。

Windows で画面が古いまま変わらないときは、開発サーバーを止めて `npx expo start --web --clear` で立ち上げ直してください。

## 3. 変えたら確かめること
```bash
npx tsc --noEmit   # 型
npx expo lint      # 書き方
npm test           # テスト（運転の判定・日数・電池の計算など）
```
3つとも通り、ブラウザで動くことを確かめてから出してください。

## 4. 変更の出し方
1. ブランチを作る：`git switch -c 名前/やること`（例：`miura/map-filter`）
2. 変えて、確かめて、コミットする（メッセージは日本語でよい）
3. `git push -u origin ブランチ名` して、GitHub でプルリクエストを作る
4. 伊藤さんが見て `main` に入れる

`main` に入ると、Web 版（https://masakingduck5577-blip.github.io/ev-life-log/ ）が数分で新しくなります。iPhone のアプリへの配信（`eas update`）は、伊藤さんが決めて行います。

### `release` ブランチには触らない
- `release` に push すると、iPhone のビルドから App Store Connect への送信までが自動で走ります（`.eas/workflows/ios-submit.yml`）。EAS の月のビルド回数を使い、TestFlight にビルドが送られます。
- `release` への push と、`release` に向けたプルリクエストはしないでください。`release` に入れるのは伊藤さんだけです。
- `main` にも直接 push せず、必ずプルリクエストで出してください。

## 5. AI に作業させるとき
- リポジトリのいちばん上で AI を動かすと、`AGENTS.md`（Claude Code は `CLAUDE.md`、Gemini は `GEMINI.md`。どちらも中身は AGENTS.md を読むだけ）を読んで、同じ決まりで作業します。
- 決まりを変えたいときは、`AGENTS.md` を直すプルリクエストを出してください。
- AI にも、上の「変えたら確かめること」を必ず通させてください。

## 6. 主なファイル
| 知りたいこと | 見る所 |
|---|---|
| 何を作るか・決まり | `docs/requirements.md` |
| 画面の見本 | `docs/記録タブ_イメージv5.png` |
| 運転・電車の判定 | `src/analysis/trips.ts`（テストは `tests/trips.test.ts`） |
| EVの電池・費用の計算 | `src/analysis/ev.ts` |
| 記録の仕組み | `src/recording/engine.ts` |
| TestFlight で配る手順 | `docs/testflight.md` |
