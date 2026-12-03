"""
日本全体の OpenStreetMap のファイル（Geofabrik の japan-latest.osm.pbf）から、
線路・駅・高速道路と、LRT・路面電車のまわりの道路を取り出して、
.cache/osm/japan-extract.ndjson（1行に1つ。Overpass の elements と同じ形）に書く。

区画のファイル（assets/geo/tiles/）は、そのあと次で作る：
    node scripts/fetch-osm-geo.mjs --from-extract

使い方（.cache/venv に pyosmium を入れてある前提）
    curl -L -o .cache/osm/japan.osm.pbf https://download.geofabrik.de/asia/japan-latest.osm.pbf
    .cache/venv/Scripts/python scripts/extract-osm-geo.py [.cache/osm/japan.osm.pbf]

データ：© OpenStreetMap contributors（ODbL 1.0）

2回読む
  1回目：線路・駅・高速道路を取り出す。LRT・路面電車の線路のまわり（約200m）のマス目を覚える
  2回目：そのマス目を通る道路だけを取り出す（道路の上を走る区間を見分けるためだけに使う）
点の位置は、メモリではなくディスクのファイルに置く（日本全体の点は数億あり、メモリに入りきらないため）。
"""

import json
import sys
import time
from pathlib import Path

import osmium

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / '.cache' / 'osm'
PBF = Path(sys.argv[1]) if len(sys.argv) > 1 else CACHE / 'japan.osm.pbf'
OUT = CACHE / 'japan-extract.ndjson'
INDEX = CACHE / 'node-locations.idx'

RAIL_KINDS = {'rail', 'light_rail', 'tram', 'subway', 'monorail', 'narrow_gauge'}
STATION_KINDS = {'station', 'tram_stop', 'halt'}
ROAD_TYPES = {
    'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential',
    'trunk_link', 'primary_link', 'secondary_link', 'tertiary_link',
}
# LRT・路面電車のまわりの道路を探すマス目（度、約200m）
CORRIDOR_DEG = 0.002


def cell(lat: float, lon: float) -> tuple[int, int]:
    return (int(lat // CORRIDOR_DEG), int(lon // CORRIDOR_DEG))


def way_geometry(w) -> list[dict] | None:
    coords = []
    for n in w.nodes:
        if not n.location.valid():
            return None
        coords.append({'lat': round(n.location.lat, 7), 'lon': round(n.location.lon, 7)})
    return coords if len(coords) >= 2 else None


def processor(keys):
    index = osmium.index.create_map(f'sparse_file_array,{INDEX}')
    return (
        osmium.FileProcessor(str(PBF))
        .with_locations(index)
        .with_filter(osmium.filter.KeyFilter(*keys))
    )


def main() -> None:
    if not PBF.exists():
        sys.exit(f'ファイルがありません：{PBF}')
    t0 = time.time()
    corridor: set[tuple[int, int]] = set()
    counts = {'rail': 0, 'motorway': 0, 'station': 0, 'road': 0}
    header = osmium.io.Reader(str(PBF), osmium.osm.osm_entity_bits.NOTHING).header()
    timestamp = header.get('osmosis_replication_timestamp') or ''
    with OUT.open('w', encoding='utf-8') as out:
        out.write(json.dumps({'type': 'meta', 'timestamp': timestamp, 'source': PBF.name}) + '\n')
        # 1回目：線路・駅・高速道路
        for obj in processor(('railway', 'highway')):
            tags = obj.tags
            if obj.is_node():
                if tags.get('railway') in STATION_KINDS:
                    out.write(json.dumps({
                        'type': 'node', 'id': obj.id, 'lat': round(obj.location.lat, 7), 'lon': round(obj.location.lon, 7),
                        'tags': {k: tags[k] for k in ('railway', 'name') if k in tags},
                    }, ensure_ascii=False) + '\n')
                    counts['station'] += 1
            elif obj.is_way():
                railway = tags.get('railway')
                highway = tags.get('highway')
                if railway in RAIL_KINDS or highway == 'motorway':
                    geom = way_geometry(obj)
                    if geom is None:
                        continue
                    keep = ('railway', 'highway', 'name', 'ref', 'service', 'highspeed', 'usage')
                    out.write(json.dumps({
                        'type': 'way', 'id': obj.id, 'tags': {k: tags[k] for k in keep if k in tags}, 'geometry': geom,
                    }, ensure_ascii=False) + '\n')
                    counts['rail' if railway in RAIL_KINDS else 'motorway'] += 1
                    if railway in ('tram', 'light_rail'):
                        for g in geom:
                            y, x = cell(g['lat'], g['lon'])
                            for dy in (-1, 0, 1):
                                for dx in (-1, 0, 1):
                                    corridor.add((y + dy, x + dx))
        print(f'1回目：線路 {counts["rail"]}本・高速道路 {counts["motorway"]}本・駅 {counts["station"]}（{time.time() - t0:.0f}秒）', flush=True)

        # 2回目：LRT・路面電車のまわりの道路
        for obj in processor(('highway',)):
            if not obj.is_way() or obj.tags.get('highway') not in ROAD_TYPES:
                continue
            if not any(n.location.valid() and cell(n.location.lat, n.location.lon) in corridor for n in obj.nodes):
                continue
            geom = way_geometry(obj)
            if geom is None:
                continue
            out.write(json.dumps({
                'type': 'way', 'id': obj.id, 'road': 1, 'tags': {'highway': obj.tags.get('highway')}, 'geometry': geom,
            }, ensure_ascii=False) + '\n')
            counts['road'] += 1
        print(f'2回目：LRT・路面電車のまわりの道路 {counts["road"]}本（{time.time() - t0:.0f}秒）', flush=True)

    try:
        INDEX.unlink(missing_ok=True)
    except PermissionError:
        print(f'点の位置の一時ファイルを消せませんでした。あとで手で消してください：{INDEX}')
    print(f'書きました：{OUT}（{OUT.stat().st_size / 1024 / 1024:.0f}MB）')


if __name__ == '__main__':
    main()
