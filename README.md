# EV Life Log（運転記録アプリ）

ふだん通りに過ごすと、スマホが車での移動を記録し、「あなたの毎日がEVだったら」を自分の数字で見せるアプリです。
要件は [docs/requirements.md](docs/requirements.md)、開発の始め方は [docs/development.md](docs/development.md)、AI を含めた開発の決まりは [AGENTS.md](AGENTS.md) を見てください。

## データの出典

- 線路・駅・高速道路（全国。電車・新幹線・LRT の判定）：© OpenStreetMap contributors、[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)。
  Geofabrik の日本全体のファイルから作る（`scripts/extract-osm-geo.py` → `scripts/fetch-osm-geo.mjs`）。説明は [assets/geo/README.md](assets/geo/README.md)。
- 地図：[地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)
- 車・補助金・充電スポット：Web版シミュレーターと同じデータ（`scripts/import-simulator-data.mjs`）

## 開発を始める

```bash
npm ci
npx expo start --web   # ブラウザで「お試しで見る」→ 試験用データで結果まで見られる
npm test               # テスト
```

くわしくは [docs/development.md](docs/development.md)。Web 版：https://masakingduck5577-blip.github.io/ev-life-log/
