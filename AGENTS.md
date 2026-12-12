# EV Life Log（EVライフログ）開発の決まり

チームの人と AI（Claude Code・Codex・Cursor・GitHub Copilot・Gemini など）が同じ決まりで作業するための説明です。
CLAUDE.md と GEMINI.md はこのファイルを読み込むだけにしてあります。決まりを変えるときは、このファイルを直してください。
人向けの始め方は [docs/development.md](docs/development.md)、仕様は [docs/requirements.md](docs/requirements.md) にあります。

## このアプリについて
- 1週間ふだん通りに過ごすと、スマホが車での移動を記録し、「あなたの1週間がEVだったら」を自分の数字で見せるアプリ。
- 萌芽ハッカソン（本田技術研究所テーマ）のチーム開発。担当は伊藤。チームは三浦・木村（EVレンタカーアプリ担当）、PMは寺澤さん。
- 対象は2種類：
  1. ガソリン車に乗っている人 → 「EVだったら」充電の不安があるか、毎日の電池の残り、費用の違い
  2. すでにEVに乗っている人 → ふだんの充電代（「EVに乗っていても充電代が分からない」という販売店の声から）
- 想定の地域は栃木県宇都宮市周辺。想定店舗は Honda Cars 栃木中央 ゆいの杜店。
- 節目：2027/1/29 最終報告会。

## 技術と置き場所
- Expo（React Native）+ Expo Router + TypeScript。iPhone を優先。Expo SDK のバージョンは `package.json` の `expo` を見る（下の「Expo について」も読むこと）。
- Web 用に別のアプリは作らない。同じコードを `npx expo start --web` で見て、iPhone でも確かめる。
- シミュレーター（Web版）は別のリポジトリ [ev-life-simulator](https://github.com/masakingduck5577-blip/ev-life-simulator)。手元では隣のフォルダ `../ev-life-simulator` に置き、`../ev-life.code-workspace` で両方を開く。コミットと push はリポジトリごとに行う。

| 場所 | 中身 |
|---|---|
| `src/app/` | 画面（Expo Router。ファイル1つが1画面）。記録タブは `src/app/(tabs)/index.tsx` |
| `src/components/` | 画面の部品（リング・毎日の記録・結果のカード・地図など） |
| `src/analysis/` | 計算（運転の判定 `trips.ts`、EVの電池と費用 `ev.ts`、日数 `alive.ts`、同じ道の答え `route-memory.ts`、線路 `rail.ts`） |
| `src/recording/` | 記録の中心（`engine.ts`：時計・位置・保存。テストデータの再生もここ） |
| `src/storage/` | 保存（スマホは SQLite、Web はメモリ＋localStorage） |
| `src/location/` | 位置の取得（スマホはバックグラウンドのタスク） |
| `assets/test/` | 試験用データ（架空の7日間。`scripts/make-test-data.mjs` で作る） |
| `assets/geo/` | 全国の線路・駅・高速道路（OpenStreetMap から作る。手で直さない） |
| `tests/` | テスト（`npm test`）。判定のシナリオは `tests/scenarios.ts` |
| `docs/` | 要件まとめ・TestFlight の手順・画面の見本 |

## 開発の流れ
- まずブラウザ（`npx expo start --web`）で画面・入力・画面遷移を作り、同じコードを iPhone で確かめる。
- ブラウザで試せない機能（バックグラウンドの位置の記録など）は、試験用データ（7日分の移動の JSON）で代わりにする。画面の「テストデータで試す」と、下の「テスト操作」（日付へ・結果へ）で早送りできる。
- 変えたら、次をすべて通してから終わりにする：
  ```bash
  npx tsc --noEmit
  npx expo lint
  npm test
  ```
  そのうえで、ブラウザで動くことを確かめる。
- **Windows で開発するとき**：Metro がファイルの変更を拾わず、古い画面のままになることがある。おかしいと思ったら、開発サーバーを止めて `npx expo start --web --clear` で立ち上げ直す。

## 守ること
- 位置情報はスマホの中だけで計算する。位置や通った道は外に送らない（相談メモに入るのは集計だけ）。保存はスマホの中の SQLite。
- 電車と車の見分け：線路との重なり＋前後の徒歩で判定し、迷ったら本人に確認する。決まりは `docs/requirements.md` の「2. 車の移動を見分ける」と `src/analysis/trips.ts` の先頭。変えたら `tests/` のシナリオが通ることを確かめる。
- 補助金の金額は、公式ページで確かめたものだけを出す。確かめられないものは「確認中」にして計算に入れない。
- EVsmart など、利用規約で再配布が禁止されているデータは使わない。`ev-data/`（充電設備・補助金・CO2 の元データ）はリポジトリに入れない（`.gitignore` 済み）。
- Honda の車の写真は使ってよい（チームで確認済み）。
- 秘密の情報（Apple ID、パスワード、`.p8`・`.p12` の鍵、`.env`）はコミットしない。

## デザイン
- 配色：背景 #F2F5F9、パネル #FFFFFF、文字 #0F1726、紺 #0A2540。アクセントもシミュレーターのボタンと同じ紺 #0A2540（薄い色 #E8F0FC）。赤は使わない（Honda Charge の「H」の印だけ赤 #CC0000）。色は `src/constants/theme.ts` の `Colors` を使う。
- **テストデータを表示しているときは、紺の代わりに赤ピンク**（#C71585 をもとにした `ev` #C71585・`navy` #8A0F5C・薄い色 #FCE8F3）。本当の記録と一目で見分けるため。スタート画面（ボタンは「はじめる」だけ）と、次の「始め方を選ぶ」画面はいつも紺。「テストデータで試す」を選ぶと次の「あなたの車」から赤ピンク、「実測する」からは紺。記録タブの「スタート画面に戻る」で紺のスタート画面へ（Web も同じ。決まりは `src/app/_layout.tsx` の `paletteFor`）。色は描くときに条件で選ぶ（`src/constants/theme.ts` の `Colors` と `themed()`。アクセントの色を使う StyleSheet は `themed(() => StyleSheet.create(...))` で包む）。
- 赤の例外：記録を止めているときの「記録停止中」（`stopped`）、相談メモのグラフの「安心ライン20%」の点線（`safeLine`）、電池が0%になった日の印と「足りません」（`empty`・薄い色 `emptyTint`）。
- 外での充電は計算に入れない。家の充電だけで計算し、足りないときは0%で止めて足りなかった距離を見せる（`docs/requirements.md` の「3. EVに置き換えて計算する」）。
- 左右のスワイプでは画面を移らない（`gestureEnabled: false`）。戻るのは、どの画面にもある「戻る」から。
- アイコンは線のアイコン（イラスト・絵文字は使わない）。
- デジタル庁デザインシステム（DADS）に合わせる：本文16px以上、注記も14px以上、文字と背景のコントラスト4.5:1以上、押せる部分は44px以上、色だけで情報を伝えない。
- 言葉はやさしく。専門用語を避ける（例：「SOC」ではなく「電池の残り」）。説明の文は短く、要点だけ。
- 記録タブの見本は `docs/記録タブ_イメージv5.png`。

## 進め方の約束
- 返事と説明は日本語で、短く。
- 大きな変更の前に、何をどう変えるか先に説明する。
- コミットは頼まれたときだけ。メッセージは日本語でよい。
- `main` に push すると、Web 版（GitHub Pages）がすぐ公開される。チームの人の変更はブランチを作り、プルリクエストで `main` に入れる。
- iPhone のビルド（`eas build`）と更新の配信（`eas update`）は、頼まれたときだけ。iOS のビルドは EAS の月の回数を使う。

## iPhone に配る（EAS）
- EAS のプロジェクトは `@masaki5577/ev-life-log`、bundleIdentifier は `com.masaki.evlifelog`。ビルド・配信には、Expo のアカウントでこのプロジェクトのメンバーになっている必要がある。
- ビルドのプロファイルと、更新を配る先（チャンネル）：

  | プロファイル | 配り方 | チャンネル |
  |---|---|---|
  | development | 開発用（`npx expo start` につなぐ） | development |
  | preview | URL から入れる（登録した iPhone だけ） | preview |
  | production | TestFlight（手順は `docs/testflight.md`） | production |

- **画面・文言・計算だけの変更**は、ビルドせずに自動更新で届く（入れた人がアプリを開くと受け取り、次に開くと切り替わる）：
  ```bash
  npx eas-cli update --channel production --message "変更の内容"
  npx eas-cli update --channel preview --message "変更の内容"
  ```
- **ネイティブの部品を足した・app.json のネイティブの設定を変えた**ときは、ビルドし直す（`runtimeVersion` は fingerprint なので、古いビルドには新しい更新が届かなくなる）。
- **ルートの `.gitignore` は fingerprint に入る**ので、変えると古いビルドに更新が届かなくなる。git に入れないものは、そのフォルダの中の `.gitignore` に書く（例：`.claude/.gitignore`・`ev-data/.gitignore`）。更新を出す前に `npx eas-cli fingerprint:compare --build-id <ビルドのID>` で、配っているビルドと同じか確かめる。TestFlight のビルドは90日で使えなくなる。
- `expo-notifications` が付けるプッシュ通知の権限は、`plugins/with-no-push-entitlement.js` で外している（お知らせはスマホの中だけで出すため）。

## Expo について（古い知識で書かない）

This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
```

- Use **Expo Router** for all navigation. Routes live in `src/app/`; keep non-route code outside `src/app/`.
- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- After adding a library with native code, the app needs a new build (`eas build`). Prefer Expo modules over third-party libraries.
- Run EAS CLI as `npx eas-cli <command>`.
