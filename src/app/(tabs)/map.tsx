import { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { chargerKindLabel } from '@/components/labels';
import { MapLegend } from '@/components/map-legend';
import { RouteMap } from '@/components/route-map';
import type { MapMarker, MapView } from '@/components/route-map.types';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Colors, MinTouch, Radius, Spacing } from '@/constants/theme';
import { GEO_ATTRIBUTION } from '@/analysis/rail';
import {
  CHARGER_ATTRIBUTION,
  CHARGER_INDEX,
  chargerById,
  chargerPointsInBox,
  prefsInBox,
  type ChargerDetail,
  type ChargerPoint,
} from '@/data/chargers';
import { isHondaCharge, type Charger } from '@/data/simulator';
import { appleUrlFor, buildNavUrls, navQueryOf, showAppleMapsButton } from '@/lib/nav-links';
import { useAnalysis } from '@/recording/use-analysis';

type Filter = 'all' | 'quick' | 'normal' | 'honda';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  { value: 'quick', label: '急速' },
  { value: 'normal', label: '普通' },
];

/** 縮尺の決まり：これより広いと何も出さない／急速だけ出す（Leaflet のズーム。12で街1つくらい） */
const ZOOM_QUICK = 10;
const ZOOM_ALL = 12;
/** 一度に出す印の上限（多すぎると地図が重くなる） */
const MAX_PINS = 600;

const match = (c: Charger, f: Filter) =>
  f === 'all' ? true : f === 'honda' ? isHondaCharge(c) : !isHondaCharge(c) && c.type === f;
const matchPoint = (p: ChargerPoint, f: Filter) => (f === 'all' ? true : p.kind === f);
const KIND_TITLE: Record<ChargerPoint['kind'], string> = { quick: '急速充電', normal: '普通充電', honda: 'Honda Charge' };
const COVERED = CHARGER_INDEX.prefectures.map((p) => p.pref).join('・');

/** 充電マップのタブ：充電スポットと、自分が車で通った道 */
export default function MapScreen() {
  const [filter, setFilter] = useState<Filter>('all');
  const [view, setView] = useState<MapView | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const result = useAnalysis();
  const a = result?.analysis;
  const nearIds = useMemo(() => new Set(a?.spots.map((s) => s.charger.id) ?? []), [a]);

  // 見えている範囲と縮尺に合わせて、出す印を決める（範囲の県のファイルだけ読む）
  const shown = useMemo(() => {
    if (!view) return { pins: [] as MapMarker[], state: 'wait' as const, total: 0 };
    if (view.zoom < ZOOM_QUICK) return { pins: [], state: 'far' as const, total: 0 };
    if (!prefsInBox(view).length) return { pins: [], state: 'nodata' as const, total: 0 };
    const quickOnly = view.zoom < ZOOM_ALL;
    const list = chargerPointsInBox(view).filter(
      (p) => matchPoint(p, filter) && (!quickOnly || p.kind !== 'normal' || nearIds.has(p.id)),
    );
    // 通った道の近くを先に（上限で切れても残るように）
    list.sort((x, y) => Number(nearIds.has(y.id)) - Number(nearIds.has(x.id)));
    const pins: MapMarker[] = list.slice(0, MAX_PINS).map((p) => ({
      id: p.id,
      lat: p.lat,
      lng: p.lng,
      kind: p.kind,
      title: nearIds.has(p.id) ? `${KIND_TITLE[p.kind]}（通った道の近く）` : KIND_TITLE[p.kind],
    }));
    return { pins, state: quickOnly ? ('quick' as const) : ('all' as const), total: list.length };
  }, [view, filter, nearIds]);

  const detail = useMemo(() => {
    if (!selected) return null;
    const center = view ? { lat: (view.south + view.north) / 2, lng: (view.west + view.east) / 2 } : undefined;
    return chargerById(selected, center);
  }, [selected, view]);

  const fixedMarkers = useMemo<MapMarker[]>(
    () => (a?.home ? [{ id: 'home', kind: 'home', lat: a.home.lat, lng: a.home.lng, title: '家' }] : []),
    [a],
  );
  const paths = useMemo(() => (a?.trips ?? []).filter((t) => t.kind === 'car').map((t) => ({ points: t.path, kind: 'car' as const })), [a]);

  const hint =
    shown.state === 'far'
      ? '広い範囲を見ています。拡大すると充電スポットが出ます。'
      : shown.state === 'quick'
        ? '急速充電だけを出しています。もっと拡大すると普通充電も出ます。'
        : shown.state === 'nodata'
          ? `この範囲の充電スポットは、まだ載っていません（今は${COVERED}）。`
          : shown.total > MAX_PINS
            ? `多いので${MAX_PINS}か所まで出しています。拡大するとすべて出ます。`
            : '印を押すと、地図の下に詳しく出ます。';

  return (
    <Screen title="充電マップ" tabs lead="充電スポットと、あなたが車で通った道。">
      <View style={styles.filters} role="radiogroup" aria-label="充電スポットの種類">
        {FILTERS.map((f) => (
          <Pressable
            key={f.value}
            role="radio"
            aria-checked={filter === f.value}
            onPress={() => setFilter(f.value)}
            style={[styles.chip, filter === f.value && styles.chipOn]}>
            <ThemedText type="note" style={{ fontWeight: 700, color: filter === f.value ? Colors.onEv : Colors.ink }}>
              {f.label}
            </ThemedText>
          </Pressable>
        ))}
      </View>
      <RouteMap
        label="充電スポットの地図"
        fitKey={a ? 'route' : 'all'}
        height={380}
        paths={paths}
        markers={fixedMarkers}
        layerMarkers={shown.pins}
        onViewChange={setView}
        onSelectMarker={setSelected}
      />
      <ThemedText type="note" color="sub" role="status">
        {hint}
      </ThemedText>
      {detail ? <ChargerPanel c={detail} near={nearIds.has(detail.id)} onClose={() => setSelected(null)} /> : null}
      <MapLegend />
      <ThemedText type="note" color="sub">
        青い線は、あなたが車で通った道です。
      </ThemedText>
      <ThemedText type="note" color="sub">
        {CHARGER_ATTRIBUTION}
      </ThemedText>
      <Section title={`通った道の近く（500m以内）：${a ? a.spots.filter((s) => match(s.charger, filter)).length : 0}か所`}>
        {(a?.spots ?? [])
          .filter((s) => match(s.charger, filter))
          .slice(0, 10)
          .map(({ charger: c }) => (
            <Pressable key={c.id} onPress={() => setSelected(c.id)} style={styles.row} role="button" aria-label={`${c.name}の詳しい情報`}>
              <ThemedText style={{ flex: 1 }}>{c.name}</ThemedText>
              <ThemedText type="note" color="sub">
                {chargerKindLabel(c)}
                {c.kw ? ` ${c.kw}kW` : ''}
              </ThemedText>
            </Pressable>
          ))}
        <ThemedText type="note" color="sub">
          地図：地理院タイル／{GEO_ATTRIBUTION}
        </ThemedText>
      </Section>
    </Screen>
  );
}

/** 押した充電スポットの詳しい情報と、経路のボタン */
function ChargerPanel({ c, near, onClose }: { c: ChargerDetail; near: boolean; onClose: () => void }) {
  const d = c.detail;
  const urls = buildNavUrls(navQueryOf({ name: c.name, lat: c.lat, lng: c.lng, nav: d?.nav, address: d?.address }));
  const rough = d?.precision?.includes('目安');
  const spec = [
    d?.kind ?? chargerKindLabel(c),
    c.kw ? `${c.kw}kW` : null,
    d?.ports ? `${d.ports}口` : null,
    d?.standards ?? null,
  ]
    .filter(Boolean)
    .join('・');
  const rows: [string, string | null | undefined][] = [
    ['充電', spec],
    ['使える時間', c.hours],
    ['住所', d?.address],
    ['サービス', c.network],
    ['施設', c.category],
  ];
  return (
    <View style={styles.panel} aria-live="polite">
      <View style={styles.panelHead}>
        <ThemedText type="bold" style={{ flex: 1 }}>
          {c.name}
        </ThemedText>
        <Pressable onPress={onClose} style={styles.close} role="button" aria-label="詳しい情報を閉じる">
          <ThemedText type="note" style={{ fontWeight: 700 }}>
            閉じる
          </ThemedText>
        </Pressable>
      </View>
      {near ? (
        <ThemedText type="note" color="sub">
          あなたが通った道の近くです。
        </ThemedText>
      ) : null}
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <View key={k} style={styles.kv}>
            <ThemedText type="note" color="sub" style={styles.k}>
              {k}
            </ThemedText>
            <ThemedText type="note" style={{ flex: 1 }}>
              {v}
            </ThemedText>
          </View>
        ))}
      {rough ? (
        <ThemedText type="note" color="sub">
          地図の位置は目安です（住所の町・大字まで）。経路は施設名と住所で調べます。
        </ThemedText>
      ) : null}
      <View style={styles.navRow}>
        <Pressable style={styles.navBtn} role="link" onPress={() => void Linking.openURL(urls.google)} aria-label={`${c.name}までの経路をGoogleマップで見る`}>
          <ThemedText type="note" style={styles.navText}>
            Googleマップで経路
          </ThemedText>
        </Pressable>
        {showAppleMapsButton() ? (
          <Pressable style={styles.navBtn} role="link" onPress={() => void Linking.openURL(appleUrlFor(urls))} aria-label={`${c.name}までの経路をマップで見る`}>
            <ThemedText type="note" style={styles.navText}>
              マップで経路
            </ThemedText>
          </Pressable>
        ) : null}
      </View>
      <ThemedText type="note" color="sub">
        料金は載せていません。{c.source}
        {c.checkedAt ? `（${c.checkedAt.replace(/-/g, '/')}確認）` : ''}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one,
  },
  chip: {
    minHeight: MinTouch,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center',
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.panel,
  },
  chipOn: {
    backgroundColor: Colors.ev,
    borderColor: Colors.ev,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: MinTouch,
    borderBottomWidth: 1,
    borderColor: Colors.line,
  },
  panel: {
    gap: Spacing.one,
    padding: Spacing.three,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.panel,
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  close: {
    minHeight: MinTouch,
    minWidth: MinTouch,
    paddingHorizontal: Spacing.two,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kv: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
  k: {
    width: 84,
  },
  navRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    marginTop: Spacing.one,
  },
  navBtn: {
    minHeight: MinTouch,
    paddingHorizontal: Spacing.three,
    justifyContent: 'center',
    borderRadius: Radius.sm,
    backgroundColor: Colors.ev,
  },
  navText: {
    fontWeight: 700,
    color: Colors.onEv,
  },
});
