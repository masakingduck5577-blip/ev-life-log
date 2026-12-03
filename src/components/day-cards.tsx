import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { dateKey, formatShortDate } from '@/lib/format';

import { Icon } from './icon';
import { ThemedText } from './themed-text';

export type DayCard = {
  dayStart: number;
  km: number;
  today: boolean;
  needsCheck: boolean;
};

const CARD_W = 112;
const GAP = Spacing.two;

/**
 * 1日ごとのカード（横にスクロール）。日付（曜日）と走った距離だけ。
 * 今日のカードは枠を青くし、最初に見える位置に置く。確認が必要な日は「! 確認」。押すとその日の「1日の記録」。
 */
export function DayCards({ days }: { days: DayCard[] }) {
  const scroll = useRef<ScrollViewInstance>(null);
  const [width, setWidth] = useState(0);
  const todayIndex = days.findIndex((d) => d.today);
  const target = todayIndex >= 0 ? todayIndex : days.length - 1;

  // 今日（なければ最後の日）が右の端に見えるように送る
  const scrollToToday = () => {
    if (width <= 0 || target < 0) return;
    const right = (target + 1) * (CARD_W + GAP);
    scroll.current?.scrollTo({ x: Math.max(0, right - width), animated: false });
  };
  // 幅が分かったとき・日が増えたときにも送る
  useEffect(scrollToToday, [width, target]);

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: GAP, paddingTop: Spacing.three, paddingBottom: Spacing.one }}
        onContentSizeChange={scrollToToday}
        role="list">
        {days.map((d) => (
          <Pressable
            key={d.dayStart}
            role="listitem"
            aria-label={`${formatShortDate(d.dayStart)}、${d.km.toFixed(0)}km${d.today ? '、今日' : ''}${d.needsCheck ? '、確認が必要' : ''}`}
            onPress={() => router.push({ pathname: '/day', params: { date: dateKey(d.dayStart) } })}
            style={({ pressed }) => [styles.card, d.today && styles.today, pressed && { opacity: 0.7 }]}>
            {d.today ? (
              <View style={styles.badge}>
                <ThemedText type="note" style={styles.badgeText}>
                  今日
                </ThemedText>
              </View>
            ) : null}
            <ThemedText type="note" style={styles.date} numberOfLines={1}>
              {formatShortDate(d.dayStart)}
            </ThemedText>
            <View style={styles.kmRow}>
              <ThemedText style={styles.km}>{Math.round(d.km)}</ThemedText>
              <ThemedText type="note" color="sub">
                km
              </ThemedText>
            </View>
            <View style={styles.foot}>
              {d.needsCheck ? (
                <View style={styles.check}>
                  <View style={styles.checkMark}>
                    <ThemedText style={styles.checkMarkText}>!</ThemedText>
                  </View>
                  <ThemedText type="note" style={{ fontWeight: 700, color: Colors.navy }}>
                    確認
                  </ThemedText>
                </View>
              ) : (
                <View />
              )}
              <Icon sf="chevron.right" md="chevron_right" size={16} color={Colors.sub} />
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/** 数字を大きく、単位を小さく（248km） */
export function BigNumber({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <View style={styles.big} accessible accessibilityLabel={`${label} ${value}${unit}`}>
      <ThemedText type="note" color="sub">
        {label}
      </ThemedText>
      <View style={styles.kmRow}>
        <ThemedText style={styles.bigNum}>{value}</ThemedText>
        <ThemedText color="sub">{unit}</ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: CARD_W,
    minHeight: 104,
    padding: Spacing.two,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.panel,
    justifyContent: 'space-between',
  },
  today: {
    borderWidth: 2,
    borderColor: Colors.ev,
  },
  date: {
    fontWeight: 700,
    color: Colors.ink,
  },
  // 今日の印は、カードの上の縁に重ねる
  badge: {
    position: 'absolute',
    top: -12,
    right: Spacing.two,
    backgroundColor: Colors.ev,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.two,
  },
  badgeText: {
    color: Colors.onEv,
    fontWeight: 700,
  },
  kmRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 2,
  },
  km: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: 800,
    color: Colors.navy,
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  check: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  checkMark: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.ev,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMarkText: {
    color: Colors.onEv,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: 800,
  },
  big: {
    flex: 1,
    alignItems: 'center',
    gap: Spacing.half,
  },
  bigNum: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: 800,
    color: Colors.navy,
  },
});
