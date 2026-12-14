import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { Spacing } from '@/constants/theme';

import { LINE, pinSvg } from './map-style';
import type { MapMarker } from './route-map.types';
import { ThemedText } from './themed-text';

const ITEMS: { kind: MapMarker['kind']; label: string }[] = [
  { kind: 'quick', label: '急速充電' },
  { kind: 'normal', label: '普通充電' },
  { kind: 'home', label: '家のあたり' },
];

/** 地図の印の説明（地図の下）。地図と同じ印を出す */
export function MapLegend({ here }: { here?: boolean }) {
  const items = here ? [...ITEMS, { kind: 'here' as const, label: '今いる場所' }] : ITEMS;
  return (
    <View style={styles.row}>
      {/* 車で通った道の線（地図と同じ色。お試しデータのときは色が変わるので、色の名前は書かない） */}
      <View style={styles.item}>
        <View aria-hidden style={[styles.line, { backgroundColor: LINE.car.color }]} />
        <ThemedText type="note">車で通った道</ThemedText>
      </View>
      {items.map((it) => (
        <View key={it.kind} style={styles.item}>
          <View aria-hidden>
            <SvgXml xml={pinSvg(it.kind, 28)} width={28} height={28} />
          </View>
          <ThemedText type="note">{it.label}</ThemedText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: Spacing.three,
    rowGap: Spacing.one,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    minHeight: 28,
  },
  line: {
    width: 28,
    height: 4,
    borderRadius: 2,
  },
});
