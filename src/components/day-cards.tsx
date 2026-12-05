import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { dateKey, formatShortDate } from '@/lib/format';

import { Icon } from './icon';
import { ThemedText } from './themed-text';

export type DayCard = {
  dayStart: number;
  km: number;
  /** その日の電池の残りがいちばん減ったとき（%）。分からなければ null */
  minSoc: number | null;
  today: boolean;
  needsCheck: boolean;
};

/** 一度に見せる日数（これより多いと、枠の中をスクロールして見る） */
const VISIBLE_ROWS = 7;
const ROW_H = 64;

/**
 * 毎日の記録（縦の一覧）。1日1行の横長の枠に、日付（曜日）・走った距離・電池の残りの最小（いちばん減ったとき）。
 * 新しい日を上に並べ、最初は今日が見える。7日より多い分は枠の中をスクロールして見る。
 * 確認が必要な日は「! 確認」。押すとその日の「1日の記録」。
 */
export function DayList({ days }: { days: DayCard[] }) {
  const rows = [...days].reverse();
  const list = rows.map((d) => <DayRow key={d.dayStart} day={d} />);
  if (rows.length <= VISIBLE_ROWS) {
    return (
      <View role="list" style={styles.list}>
        {list}
      </View>
    );
  }
  return (
    <ScrollView
      role="list"
      style={{ maxHeight: VISIBLE_ROWS * (ROW_H + Spacing.two) - Spacing.two }}
      contentContainerStyle={styles.list}
      nestedScrollEnabled
      showsVerticalScrollIndicator>
      {list}
    </ScrollView>
  );
}

function DayRow({ day: d }: { day: DayCard }) {
  const km = d.km < 10 ? d.km.toFixed(1) : String(Math.round(d.km));
  return (
    <Pressable
      role="listitem"
      aria-label={`${formatShortDate(d.dayStart)}${d.today ? '、今日' : ''}、${km}km${d.minSoc != null ? `、電池の残りの最小${d.minSoc}%` : ''}${d.needsCheck ? '、確認が必要' : ''}`}
      onPress={() => router.push({ pathname: '/day', params: { date: dateKey(d.dayStart) } })}
      style={({ pressed }) => [styles.row, d.today && styles.today, pressed && { opacity: 0.7 }]}>
      <View style={styles.date}>
        <ThemedText type="bold">{formatShortDate(d.dayStart)}</ThemedText>
        {d.today || d.needsCheck ? (
          <View style={styles.marks}>
        {d.today ? (
          <View style={styles.badge}>
            <ThemedText type="note" style={styles.badgeText}>
              今日
            </ThemedText>
          </View>
        ) : null}
        {d.needsCheck ? (
          <View style={styles.check}>
            <View style={styles.checkMark}>
              <ThemedText style={styles.checkMarkText}>!</ThemedText>
            </View>
            <ThemedText type="note" style={{ fontWeight: 700, color: Colors.navy }}>
              確認
            </ThemedText>
          </View>
        ) : null}
          </View>
        ) : null}
      </View>
      <View style={[styles.value, { width: 84 }]}>
        <View style={styles.numRow}>
          <ThemedText style={styles.num}>{km}</ThemedText>
          <ThemedText type="note" color="sub">
            km
          </ThemedText>
        </View>
      </View>
      <View style={[styles.value, { width: 76 }]}>
        <ThemedText type="note" color="sub" numberOfLines={1}>
          最小の残り
        </ThemedText>
        <ThemedText type="bold">{d.minSoc != null ? `${d.minSoc}%` : '―'}</ThemedText>
      </View>
      <Icon sf="chevron.right" md="chevron_right" size={18} color={Colors.sub} />
    </Pressable>
  );
}

/** 数字を大きく、単位を小さく（248km） */
export function BigNumber({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <View style={styles.big} accessible accessibilityLabel={`${label} ${value}${unit}`}>
      <ThemedText type="note" color="sub">
        {label}
      </ThemedText>
      <View style={styles.numRow}>
        <ThemedText style={styles.bigNum}>{value}</ThemedText>
        <ThemedText color="sub">{unit}</ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: Spacing.two,
  },
  row: {
    minHeight: ROW_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.panel,
  },
  today: {
    borderWidth: 2,
    borderColor: Colors.ev,
  },
  date: {
    flex: 1,
    gap: Spacing.half,
    alignItems: 'flex-start',
  },
  marks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.two,
  },
  badge: {
    backgroundColor: Colors.ev,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.two,
  },
  badgeText: {
    color: Colors.onEv,
    fontWeight: 700,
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
  value: {
    alignItems: 'flex-end',
  },
  numRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 2,
  },
  num: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: 800,
    color: Colors.navy,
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
