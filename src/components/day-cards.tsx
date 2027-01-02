import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { formatKm } from '@/analysis/ev';
import { Colors, MinTouch, Spacing, themed } from '@/constants/theme';
import { dateKey, formatShortDate } from '@/lib/format';

import { Icon } from './icon';
import { ThemedText } from './themed-text';

export type DayCard = {
  dayStart: number;
  km: number;
  /** その日の電池の残りがいちばん減ったとき（%）。分からなければ null */
  minSoc: number | null;
  /** 0%になったあとに走った距離（0なら足りた日）。0%の日は赤い印と「足りません」 */
  shortKm: number;
  shortTime?: string;
  today: boolean;
  needsCheck: boolean;
};

/** 一度に見せる日数（これより多いと、枠の中をスクロールして見る） */
const VISIBLE_ROWS = 7;
const ROW_H = 60;
const REGULAR = { date: 104, km: 72, compact: false };
const COMPACT = { date: 92, km: 68, compact: true };

/**
 * 毎日の記録（見本 v5）：1枚のカードの中に1日1行。新しい日が上で、最初は今日が見える。
 * 一覧の上に小さく見出し「距離」「最も減った電池」。1行に日付（今日なら下に「今日」）・走った距離・
 * 電池のマーク（中の長さがその日の最も減った%）と%・右端に「›」。確認が必要な日は日付の下に「! 確認」。
 * 7日より多い分は枠の中をスクロールして見る。押すとその日の「1日の記録」。
 */
export function DayList({ days }: { days: DayCard[] }) {
  const { width, fontScale } = useWindowDimensions();
  const columns = width / fontScale < 372 ? COMPACT : REGULAR;
  const rows = [...days].reverse();
  const list = rows.map((d, i) => <DayRow key={d.dayStart} day={d} columns={columns} last={i === rows.length - 1} />);
  return (
    <View>
      <View style={styles.head} aria-hidden>
        <View style={{ width: columns.date }} />
        <ThemedText type="note" color="sub" style={{ width: columns.km }}>
          距離
        </ThemedText>
        <ThemedText type="note" color="sub" style={{ flex: 1 }}>
          {columns.compact ? '最低残量' : '最も減った電池'}
        </ThemedText>
      </View>
      {rows.length <= VISIBLE_ROWS ? (
        <View role="list">{list}</View>
      ) : (
        <ScrollView role="list" style={{ maxHeight: VISIBLE_ROWS * ROW_H }} nestedScrollEnabled showsVerticalScrollIndicator>
          {list}
        </ScrollView>
      )}
    </View>
  );
}

function DayRow({ day: d, columns, last }: { day: DayCard; columns: typeof REGULAR; last: boolean }) {
  const short = d.minSoc != null && d.shortKm > 0;
  const km = d.km < 10 && d.km > 0 ? d.km.toFixed(1) : String(Math.round(d.km));
  return (
    <Pressable
      role="listitem"
      aria-label={`${formatShortDate(d.dayStart)}${d.today ? '、今日' : ''}、${km}km${d.minSoc != null ? `、電池が最も減ったとき${d.minSoc}%` : ''}${d.shortKm > 0 ? `、足りません（あと約${formatKm(d.shortKm)}km分${d.shortTime ? `、自宅充電で${d.shortTime}` : ''}）` : ''}${d.needsCheck ? '、確認が必要' : ''}`}
      onPress={() => router.push({ pathname: '/day', params: { date: dateKey(d.dayStart) } })}
      style={({ pressed }) => [styles.row, !last && styles.rowLine, pressed && { opacity: 0.7 }]}>
      <View style={styles.summary}>
        <View style={{ width: columns.date }}>
          <ThemedText type={columns.compact ? 'note' : 'bold'} style={{ fontWeight: 700 }}>
            {formatShortDate(d.dayStart)}
          </ThemedText>
          {d.today || d.needsCheck ? (
            <View style={styles.marks}>
              {d.today ? (
                <ThemedText type="note" style={styles.today}>
                  今日
                </ThemedText>
              ) : null}
              {d.needsCheck ? (
                <View style={styles.check}>
                  <View style={styles.checkMark}>
                    <ThemedText style={styles.checkMarkText}>!</ThemedText>
                  </View>
                  <ThemedText type="note" style={styles.checkText}>
                    確認
                  </ThemedText>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
        <View style={[styles.km, { width: columns.km }]}>
          <ThemedText style={[styles.kmNum, columns.compact && { fontSize: 18 }]}>{km}</ThemedText>
          <ThemedText type="note" color="sub">
            km
          </ThemedText>
        </View>
        <View style={styles.battery}>
          {d.minSoc != null ? (
            <>
              {!columns.compact ? <BatteryIcon percent={d.minSoc} /> : null}
              <ThemedText type="note" style={short && styles.emptyText}>
                {d.minSoc}%
              </ThemedText>
            </>
          ) : (
            <ThemedText color="sub">―</ThemedText>
          )}
        </View>
        <Icon sf="chevron.right" md="chevron_right" size={18} color={Colors.sub} />
      </View>
      {/* 不足した距離と充電時間は、電池の細い列に詰めず行全体で見せる。 */}
      {short ? (
        <View style={styles.empty}>
          <View style={styles.emptyHead}>
            <View style={styles.emptyMark}>
              <ThemedText style={styles.emptyMarkText}>!</ThemedText>
            </View>
            <ThemedText type="note" style={styles.emptyText}>足りません</ThemedText>
          </View>
          <ThemedText type="note" style={styles.emptyText}>あと約{formatKm(d.shortKm)}km分</ThemedText>
          {d.shortTime ? <ThemedText type="note" style={styles.emptyText}>自宅で{d.shortTime}</ThemedText> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

/** 小さな電池のマーク。中の紺の部分の長さが percent（0〜100） */
function BatteryIcon({ percent }: { percent: number }) {
  const w = 26;
  const h = 14;
  const inner = Math.max(0, Math.min(1, percent / 100)) * (w - 7);
  return (
    <Svg width={w + 3} height={h} aria-hidden>
      <Rect x={0.75} y={0.75} width={w - 1.5} height={h - 1.5} rx={3} fill="#FFFFFF" stroke={Colors.navy} strokeWidth={1.5} />
      <Rect x={w} y={h / 2 - 3} width={2.5} height={6} rx={1} fill={Colors.navy} />
      {inner > 0 ? <Rect x={3.5} y={3.5} width={inner} height={h - 7} rx={1.5} fill={Colors.ev} /> : null}
    </Svg>
  );
}

/** 数字を大きく、単位を小さく（248km） */
export function BigNumber({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <View style={styles.big} accessible accessibilityLabel={`${label} ${value}${unit}`}>
      <ThemedText type="note" color="sub">
        {label}
      </ThemedText>
      <View style={styles.km}>
        <ThemedText style={styles.bigNum}>{value}</ThemedText>
        <ThemedText color="sub">{unit}</ThemedText>
      </View>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    empty: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: Spacing.two,
    },
    emptyHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.one,
    },
    emptyMark: {
      width: 16,
      height: 16,
      borderRadius: 8,
      backgroundColor: Colors.empty,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyMarkText: {
      color: '#FFFFFF',
      fontSize: 12,
      lineHeight: 14,
      fontWeight: 800,
    },
    emptyText: {
      color: Colors.empty,
      fontWeight: 700,
    },
    head: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      paddingBottom: Spacing.one,
      borderBottomWidth: 1,
      borderColor: Colors.line,
      gap: 5,
    },
    row: {
      minHeight: Math.max(MinTouch, ROW_H),
      justifyContent: 'center',
      gap: Spacing.one,
      paddingVertical: Spacing.two,
    },
    summary: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },
    rowLine: {
      borderBottomWidth: 1,
      borderColor: Colors.line,
    },
    today: {
      color: Colors.ev,
      fontWeight: 700,
    },
    marks: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: Spacing.one,
      marginTop: 2,
    },
    km: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'baseline',
      gap: 2,
    },
    kmNum: {
      fontSize: 22,
      lineHeight: 28,
      fontWeight: 800,
      color: Colors.navy,
    },
    battery: {
      flex: 1,
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: Spacing.one,
    },
    check: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: Colors.evTint,
    },
    checkMark: {
      width: 16,
      height: 16,
      borderRadius: 8,
      backgroundColor: Colors.ev,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkMarkText: {
      color: Colors.onEv,
      fontSize: 12,
      lineHeight: 15,
      fontWeight: 800,
    },
    checkText: {
      fontWeight: 700,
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
  }),
);
