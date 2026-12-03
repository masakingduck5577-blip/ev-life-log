# 線路・駅・高速道路のデータ（全国）

運転の判定で、電車・新幹線・LRT を見分けるために使います（`src/analysis/rail.ts`）。
計算はスマホの中だけで行い、位置を外に送ることはありません。

## 中身

| ファイル | 中身 |
|---|---|
| tiles/（緯度の番号_経度の番号）.json | 緯度・経度0.5度（約50km四方）の区画ごとの、線路・高速道路・駅 |
| meta.json | 出典・ライセンス・データの時点・区画の数 |

- 線路：railway=rail・light_rail・tram・subway・monorail・narrow_gauge（新幹線を含む。車両基地の中の線は除く）
- 駅：railway=station・tram_stop・halt
- 高速道路：highway=motorway
- 線は間引いて（許し8m）、座標はポリライン形式（小数5桁 ＝ 約1m）で小さくしています。
- 区画の端は少し重ねて持っています（線は約100m、駅は約3km）。
- 路面電車（railway=tram）の線路は、道路の中心線から15m以内を通る部分を「道路の上」（`st: 1`）として分けています
  （OSM では宇都宮ライトレールなどが railway=tram・最高速度40kmで、印からは見分けられないため）。
  light_rail・地下鉄などには、この印をつけません。

アプリは、記録した点がある区画だけを、使うときに読み込みます（`src/analysis/geo-tiles.ts`。
ブラウザ版は `geo-tiles.web.ts` で、テストデータの範囲＝栃木県と周りの区画だけを入れています）。

## 作り方（全国）

公開の Overpass サーバーは混んでいるので、Geofabrik の日本全体のファイルから作ります。

```
# 1. 日本全体のファイル（約2.6GB）をダウンロード
curl -L -o .cache/osm/japan.osm.pbf https://download.geofabrik.de/asia/japan-latest.osm.pbf

# 2. pyosmium を入れた Python で、線路・駅・高速道路などを取り出す（.cache/osm/japan-extract.ndjson）
python -m venv .cache/venv
.cache/venv/Scripts/python -m pip install osmium
.cache/venv/Scripts/python scripts/extract-osm-geo.py

# 3. 区画のファイルと、アプリが読む一覧を作る
node --max-old-space-size=8192 scripts/fetch-osm-geo.mjs --from-extract
```

`.cache/` は Git に入れません。作り終わったら消して構いません。
データを新しくするときは、1からやり直します（アプリに届けるにはビルドし直す）。

一部の都道府県だけなら、Overpass から取ることもできます：`node scripts/fetch-osm-geo.mjs --only 栃木県`

## 出典とライセンス

- データ：© OpenStreetMap contributors
- ライセンス：[Open Database License（ODbL）1.0](https://opendatacommons.org/licenses/odbl/1-0/)
- 詳しく：https://www.openstreetmap.org/copyright
- 日本全体のファイルの配布：[Geofabrik](https://download.geofabrik.de/asia/japan.html)

このフォルダの JSON は OpenStreetMap のデータから作ったデータベースなので、ODbL 1.0 で配ります。
