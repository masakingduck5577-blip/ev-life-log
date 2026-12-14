import * as Location from 'expo-location';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { chargerKindLabel } from '@/components/labels';
import { Button } from '@/components/button';
import { MapLegend } from '@/components/map-legend';
import { Select } from '@/components/select';
import { RouteMap } from '@/components/route-map';
import type { MapMarker, MapView } from '@/components/route-map.types';
import { Screen, Section } from '@/components/screen';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Colors, MinTouch, Radius, Spacing, themed } from '@/constants/theme';
import { GEO_ATTRIBUTION } from '@/analysis/rail';
import {
  CHARGER_ATTRIBUTION,
  CHARGER_BRANDS,
  CHARGER_INDEX,
  chargerBrand,
  chargerById,
  chargerPointsInBox,
  chargersInBox,
  nearestChargers,
  NEAREST_MAX_KM,
  prefsInBox,
  type ChargerBrand,
  type ChargerDetail,
  type ChargerPoint,
} from '@/data/chargers';
import { isHondaCharge, type Charger } from '@/data/simulator';
import { appleMapsPlaceUrl, appleUrlFor, buildNavUrls, navQueryOf, showAppleMapsButton } from '@/lib/nav-links';
import { formatShortDate } from '@/lib/format';
import { useAnalysis } from '@/recording/use-analysis';
import { spotsNearRoute } from '@/analysis/analyze';

type Filter = 'all' | 'quick' | 'normal' | 'honda';
const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'すべて' },
  { value: 'quick', label: '急速' },
  { value: 'normal', label: '普通' },
];

/**
 * 縮尺の決まり（Leaflet のズーム。13で駅のまわり、10で市のまわり、9で県全体くらい）：
 * これより広いと、通った道の近くの充電スポットだけ出す。全国のような広い範囲にたくさんの印を出すと地図が重くなるため
 */
const ZOOM_ALL = 9;
/** 一度に出す印の上限（多すぎると地図が重くなる）。多いときは地図の真ん中に近い順に出す */
const MAX_PINS = 300;

/** 地図の真ん中からの近さ（並べ替えに使うだけなので、緯度・経度の差で大まかに測る） */
const nearCenter = (v: MapView) => {
  const lat = (v.south + v.north) / 2;
  const lng = (v.west + v.east) / 2;
  const k = Math.cos((lat * Math.PI) / 180);
  return (p: { lat: number; lng: number }) => (p.lat - lat) ** 2 + ((p.lng - lng) * k) ** 2;
};

/** お店・施設の絞り込み（施設名から決める。src/data/chargers.ts の CHARGER_BRANDS） */
type BrandFilter = 'all' | ChargerBrand;
const BRAND_OPTIONS: { value: BrandFilter; label: string }[] = [
  { value: 'all', label: 'すべてのお店・施設' },
  ...CHARGER_BRANDS.map((b) => ({ value: b.id as BrandFilter, label: b.label })),
  { value: 'other', label: 'その他' },
];
const matchBrand = (c: { name: string; network?: string | null }, b: BrandFilter) => b === 'all' || chargerBrand(c) === b;

const match = (c: Charger, f: Filter) =>
  f === 'all' ? true : f === 'honda' ? isHondaCharge(c) : !isHondaCharge(c) && c.type === f;
const matchPoint = (p: ChargerPoint, f: Filter) => (f === 'all' ? true : p.kind === f);
const KIND_TITLE: Record<ChargerPoint['kind'], string> = { quick: '急速充電', normal: '普通充電', honda: 'Honda Charge' };
const COVERED = CHARGER_INDEX.prefectures.map((p) => p.pref).join('・');

/** 今いる場所を探した結果。位置は画面の中だけで使い、保存しない */
type Here =
  | { state: 'idle' }
  | { state: 'busy' }
  | { state: 'error'; message: string }
  | { state: 'done'; lat: number; lng: number; key: number; list: ReturnType<typeof nearestChargers> };

const distText = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`);

/** ボタンを押したときだけ、位置を1回取る（追い続けない・保存しない・外に送らない） */
async function getHereOnce(): Promise<{ lat: number; lng: number } | { error: string }> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return { error: '位置の利用が許可されていません。設定で許可すると使えます。' };
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    return { error: '今いる場所が分かりませんでした。電波のよい所で、もう一度押してください。' };
  }
}

/** 充電マップのタブ：充電スポットと、自分が車で通った道 */
export default function MapScreen() {
  const [filter, setFilter] = useState<Filter>('all');
  const [brand, setBrand] = useState<BrandFilter>('all');
  const [view, setView] = useState<MapView | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [here, setHere] = useState<Here>({ state: 'idle' });
  const result = useAnalysis();
  const focus = useMemo(() => (here.state === 'done' ? { lat: here.lat, lng: here.lng, key: here.key } : null), [here]);
  const findHere = async () => {
    setHere({ state: 'busy' });
    const r = await getHereOnce();
    if ('error' in r) setHere({ state: 'error', message: r.error });
    else setHere({ state: 'done', ...r, key: Date.now(), list: nearestChargers(r, 5) });
  };
  const a = result?.analysis;
  // どの日を見るか（null はすべての日）
  const [dayKey, setDayKey] = useState<number | null>(null);
  const days = useMemo(() => (a?.days ?? []).filter((d) => d.counted), [a]);
  const day = dayKey != null ? (days.find((d) => d.dayStart === dayKey) ?? null) : null;
  const carTrips = useMemo(() => (day ? day.carTrips : (a?.trips ?? []).filter((t) => t.kind === 'car')), [a, day]);
  const spots = useMemo(() => (day ? spotsNearRoute(day.carTrips) : (a?.spots ?? [])), [a, day]);
  const nearIds = useMemo(() => new Set(spots.map((s) => s.charger.id)), [spots]);
  // 通った道の近くの充電スポットは、縮尺に関係なく出す
  const nearPins = useMemo<MapMarker[]>(
    () =>
      spots
        .filter((s) => match(s.charger, filter) && matchBrand(s.charger, brand))
        .map(({ charger: c }) => {
          const kind = isHondaCharge(c) ? 'honda' : c.type;
          return { id: c.id, lat: c.lat, lng: c.lng, kind, title: `${KIND_TITLE[kind]}（通った道の近く）` };
        }),
    [spots, filter, brand],
  );

  // 見えている範囲と縮尺に合わせて、出す印を決める（範囲の県のファイルだけ読む）
  const shown = useMemo(() => {
    if (!view) return { pins: nearPins, state: 'wait' as const, total: 0 };
    // 日を選んだときは、その日に通った道の近くだけ
    if (dayKey != null) return { pins: nearPins, state: 'day' as const, total: 0 };
    // 広い範囲では、通った道の近くだけ（ほかは出さない）
    if (view.zoom < ZOOM_ALL) return { pins: nearPins, state: 'far' as const, total: 0 };
    if (!prefsInBox(view).length) return { pins: nearPins, state: 'nodata' as const, total: 0 };
    // 通った道の近く（nearPins）は別に出すので、ここでは除く。お店・施設で絞るときは施設名が要るので詳細から選ぶ
    const list: ChargerPoint[] =
      brand === 'all'
        ? chargerPointsInBox(view).filter((p) => matchPoint(p, filter) && !nearIds.has(p.id))
        : chargersInBox(view)
            .filter((c) => match(c, filter) && matchBrand(c, brand) && !nearIds.has(c.id))
            .map((c) => ({ id: c.id, lat: c.lat, lng: c.lng, kind: isHondaCharge(c) ? 'honda' : c.type }));
    // 多いときは、地図の真ん中に近いものから出す
    const d = nearCenter(view);
    const picked = list.length > MAX_PINS ? [...list].sort((a, b) => d(a) - d(b)).slice(0, MAX_PINS) : list;
    const pins: MapMarker[] = [
      ...nearPins,
      ...picked.map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, kind: p.kind, title: KIND_TITLE[p.kind] })),
    ];
    return { pins, state: 'all' as const, total: list.length };
  }, [view, filter, brand, nearIds, nearPins, dayKey]);

  const detail = useMemo(() => {
    if (!selected) return null;
    const center = view ? { lat: (view.south + view.north) / 2, lng: (view.west + view.east) / 2 } : undefined;
    return chargerById(selected, center);
  }, [selected, view]);

  // 選んだ施設の吹き出し（施設名と Googleマップ）
  const popup = useMemo(
    () =>
      detail
        ? {
            id: detail.id,
            lat: detail.lat,
            lng: detail.lng,
            title: detail.name,
            url: buildNavUrls(navQueryOf({ name: detail.name, lat: detail.lat, lng: detail.lng, nav: detail.detail?.nav, address: detail.detail?.address })).google,
            linkLabel: 'Googleマップで開く',
          }
        : null,
    [detail],
  );
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  /** 一覧から選んだとき：地図で選び、上の地図まで戻る */
  const pickOnMap = (id: string) => {
    setSelected(id);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const fixedMarkers = useMemo<MapMarker[]>(
    () => (a?.home ? [{ id: 'home', kind: 'home', lat: a.home.lat, lng: a.home.lng, title: '家' }] : []),
    [a],
  );
  const paths = useMemo(() => carTrips.map((t) => ({ points: t.path, kind: 'car' as const })), [carTrips]);

  const hint =
    shown.state === 'day'
      ? 'この日に車で通った道と、その近く（500m以内）の充電スポットです。印を押すと、地図の下に詳しく出ます。'
      : shown.state === 'far'
      ? 'とても広い範囲なので、通った道の近くの充電スポットだけ出しています。県くらいまで拡大すると、ほかも出ます。'
      : shown.state === 'nodata'
          ? `この範囲の充電スポットは、まだ載っていません（今は${COVERED}）。`
          : shown.total > MAX_PINS
            ? `多いので、地図の真ん中に近い${MAX_PINS}か所まで出しています（この範囲に${shown.total}か所）。拡大するとすべて出ます。`
            : '印を押すと、地図の下に詳しく出ます。';

  return (
    <Screen title="充電マップ" tabs lead="充電スポットと、あなたが車で通った道。" scrollRef={scrollRef}>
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
      <Select
        label="お店・施設"
        value={brand}
        options={BRAND_OPTIONS}
        onChange={(v) => {
          setBrand(v as BrandFilter);
          setSelected(null);
        }}
      />
      <ThemedText type="note" color="sub">
        施設の名前から分けています。
      </ThemedText>
      {days.length ? (
        <Select
          label="見る日"
          value={dayKey != null ? String(dayKey) : 'all'}
          options={[{ value: 'all', label: 'すべての日' }, ...days.map((d) => ({ value: String(d.dayStart), label: formatShortDate(d.dayStart) }))]}
          onChange={(v) => {
            setDayKey(v === 'all' ? null : Number(v));
            setSelected(null);
          }}
        />
      ) : null}
      <RouteMap
        label="充電スポットの地図"
        fitKey={a ? (dayKey != null ? `day-${dayKey}` : 'route') : 'all'}
        height={380}
        paths={paths}
        markers={fixedMarkers}
        layerMarkers={shown.pins}
        onViewChange={setView}
        onSelectMarker={setSelected}
        focus={focus}
        popup={popup}
      />
      <Button
        label={here.state === 'busy' ? '今いる場所を調べています' : '今いる場所の近くを探す'}
        variant="secondary"
        disabled={here.state === 'busy'}
        icon={<Icon sf="location" md="my_location" size={20} color={Colors.navy} />}
        onPress={() => void findHere()}
      />
      <HereResult here={here} onSelect={pickOnMap} />
      <ThemedText type="note" color="sub" role="status">
        {hint}
      </ThemedText>
      {detail ? <ChargerPanel c={detail} near={nearIds.has(detail.id)} onClose={() => setSelected(null)} /> : null}
      <MapLegend here={here.state === 'done'} />
      <ThemedText type="note" color="sub">
        太い線は、あなたが車で通った道です。
      </ThemedText>
      <ThemedText type="note" color="sub">
        {CHARGER_ATTRIBUTION}
      </ThemedText>
      <Section title={`${day ? `${formatShortDate(day.dayStart)}に` : ''}通った道の近く（500m以内）：${spots.filter((s) => match(s.charger, filter) && matchBrand(s.charger, brand)).length}か所`}>
        {day && day.carTrips.length === 0 ? <ThemedText color="sub">この日は車での移動がありません。</ThemedText> : null}
        {spots
          .filter((s) => match(s.charger, filter) && matchBrand(s.charger, brand))
          .slice(0, 10)
          .map(({ charger: c }) => (
            <Pressable key={c.id} onPress={() => pickOnMap(c.id)} style={styles.row} role="button" aria-label={`${c.name}の詳しい情報`}>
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

/** 今いる場所から近い順の5か所。各施設を地図アプリ（Apple マップ）で開ける */
function HereResult({ here, onSelect }: { here: Here; onSelect: (id: string) => void }) {
  if (here.state === 'idle' || here.state === 'busy') {
    return (
      <ThemedText type="note" color="sub">
        位置は、ボタンを押したときに1回だけ使います。保存も送信もしません。
      </ThemedText>
    );
  }
  if (here.state === 'error') {
    return (
      <ThemedText type="note" color="warn" role="alert">
        {here.message}
      </ThemedText>
    );
  }
  return (
    <View style={styles.panel} aria-live="polite">
      <ThemedText type="bold">今いる場所から近い充電スポット</ThemedText>
      {here.list.length === 0 ? (
        <ThemedText>この近くの充電スポットのデータはまだありません。</ThemedText>
      ) : (
        here.list.map(({ charger: c, distanceM }, i) => (
          <View key={c.id} style={styles.nearRow}>
            <Pressable
              onPress={() => onSelect(c.id)}
              role="button"
              aria-label={`${i + 1}番目に近い ${c.name}、${distText(distanceM)}。詳しい情報を見る`}
              style={styles.nearMain}>
              <ThemedText type="bold" style={styles.nearDist}>
                {distText(distanceM)}
              </ThemedText>
              <View style={{ flex: 1 }}>
                <ThemedText>{c.name}</ThemedText>
                <ThemedText type="note" color="sub">
                  {chargerKindLabel(c)}
                  {c.kw ? ` ${c.kw}kW` : ''}
                </ThemedText>
              </View>
            </Pressable>
            <Pressable
              style={styles.navBtn}
              role="link"
              onPress={() =>
                void Linking.openURL(
                  appleMapsPlaceUrl({ name: c.name, lat: c.lat, lng: c.lng, nav: c.detail?.nav, address: c.detail?.address, precision: c.detail?.precision }),
                )
              }
              aria-label={`${c.name}を地図アプリで開く`}>
              <ThemedText type="note" style={styles.navText}>
                地図アプリで開く
              </ThemedText>
            </Pressable>
          </View>
        ))
      )}
      <ThemedText type="note" color="sub">
        {here.list.length
          ? `まっすぐ測った距離です（${NEAREST_MAX_KM}km以内）。道のりは地図アプリで確かめてください。今いる場所は保存していません。`
          : `今は${COVERED}の充電スポットを載せています（${NEAREST_MAX_KM}km以内を探しました）。今いる場所は保存していません。`}
      </ThemedText>
    </View>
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

const styles = themed(() =>
  StyleSheet.create({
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
    nearRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: Spacing.two,
      paddingVertical: Spacing.two,
      borderBottomWidth: 1,
      borderColor: Colors.line,
    },
    nearMain: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      flexGrow: 1,
      flexBasis: 200,
      minHeight: MinTouch,
    },
    nearDist: {
      minWidth: 64,
    },
  }),
);
