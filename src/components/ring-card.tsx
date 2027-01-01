import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Colors, Radius, Spacing, themed } from '@/constants/theme';

import { DayRing } from './day-ring';
import { ThemedText } from './themed-text';

/** リングのカード：左に日数のリング、右に走った距離と運転の回数（見本 v5） */
export function RingCard({
  days,
  km,
  trips,
  seenKey,
  period,
  still,
  style,
}: {
  days: number;
  km: number;
  trips: number;
  seenKey: string;
  /** 下に出す期間（相談メモ） */
  period?: string;
  /** 伸びる動きをつけない（画像にするとき） */
  still?: boolean;
  style?: object;
}) {
  const { width, fontScale } = useWindowDimensions();
  // 相談メモを画像にするときは、端末の幅によらずA4の配置を保つ。
  const stacked = !still && width / fontScale < 440;
  return (
    <View style={[styles.card, style]}>
      <DayRing days={days} seenKey={seenKey} still={still} size={still || width < 360 ? 116 : undefined} />
      <View style={styles.right}>
        <Row label="走った距離" value={String(Math.round(km))} unit="km" stacked={stacked} />
        <View style={styles.divider} />
        <Row label="運転の回数" value={String(trips)} unit="回" stacked={stacked} />
        {period ? (
          <>
            <View style={styles.divider} />
            <ThemedText type="note" color="sub" style={{ paddingTop: Spacing.two }}>
              {period}
            </ThemedText>
          </>
        ) : null}
      </View>
    </View>
  );
}

function Row({ label, value, unit, stacked }: { label: string; value: string; unit: string; stacked: boolean }) {
  return (
    <View style={[styles.row, stacked && styles.stacked]} accessible accessibilityLabel={`${label} ${value}${unit}`}>
      <ThemedText color="sub" style={{ flexShrink: 1 }}>
        {label}
      </ThemedText>
      <View style={styles.value}>
        <ThemedText style={styles.num}>{value}</ThemedText>
        <ThemedText color="sub">{unit}</ThemedText>
      </View>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.three,
      backgroundColor: Colors.panel,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: Colors.line,
      padding: Spacing.three,
    },
    right: {
      flex: 1,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.two,
      minHeight: 52,
    },
    stacked: {
      flexDirection: 'column',
      alignItems: 'flex-start',
      gap: 0,
      paddingVertical: Spacing.one,
    },
    divider: {
      height: 1,
      backgroundColor: Colors.line,
    },
    value: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 2,
    },
    num: {
      fontSize: 30,
      lineHeight: 36,
      fontWeight: 800,
      color: Colors.navy,
    },
  }),
);
