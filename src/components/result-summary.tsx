import { router } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { formatKm, formatTimes, TANK_L, type VerdictLevel } from '@/analysis/ev';
import { Section } from '@/components/screen';
import { Colors, Radius, Spacing, themed } from '@/constants/theme';
import { co2Reduction } from '@/data/co2';
import { EVS } from '@/data/simulator';
import { formatChargeGap, formatChargeTime } from '@/lib/charge-gap';
import { formatFuelEconomy, formatNumber, formatShortDate, formatYen, jstMidnight } from '@/lib/format';
import { fuelComparison } from '@/lib/memo-data';
import { getProgress, useNow, useRecording, useRecordingActions } from '@/recording/recording-context';
import { usingTrial } from '@/recording/settings';
import type { AnalysisResult } from '@/recording/use-analysis';

import { Icon } from './icon';
import { LinkRow } from './link-row';
import { Select } from './select';
import { SocChart } from './soc-chart';
import { ThemedText } from './themed-text';

/**
 * 結果（記録タブにそのまま並べる）。記録した日数は何日でもよい。
 * 結果のカード（EVだったら）・あなたの充電代・電池の残り・CO2・ほかの結果への入口
 */

type IconName = { sf: Parameters<typeof Icon>[0]['sf']; md: Parameters<typeof Icon>[0]['md'] };

const EV_OPTIONS = Object.entries(EVS).map(([key, e]) => ({ value: key, label: e.name, image: e.photo }));

/** 名前（左）と数字（右）の1行。数字が長くても、名前の列はずれない */
function ResultRow({ label, value, sub, icon }: { label: string; value: string; sub?: string; icon?: IconName }) {
  return (
    <View style={styles.row}>
      {icon ? <Icon sf={icon.sf} md={icon.md} size={20} color={Colors.sub} /> : null}
      <ThemedText style={styles.rowLabel}>{label}</ThemedText>
      <View style={styles.rowValue}>
        <ThemedText type="bold" style={styles.rowValueText}>
          {value}
        </ThemedText>
        {sub ? (
          <ThemedText type="note" color="sub" style={styles.rowValueText}>
            {sub}
          </ThemedText>
        ) : null}
      </View>
    </View>
  );
}

/** 「○○だったら」の見出し。車はプルダウンで変えられる。日数は改行して青で出す */
function EvHeader({ result, own }: { result: AnalysisResult; own?: boolean }) {
  const actions = useRecordingActions();
  const ev = result.analysis.ev;
  return (
    <View style={{ gap: Spacing.one }}>
      <Select
        large
        label={own ? '乗っているEV' : 'どのEVで計算しますか'}
        value={ev.evKey}
        options={EV_OPTIONS}
        valueSuffix={own ? undefined : 'だったら'}
        onChange={(evKey) => void actions.updateSettings({ evKey })}
      />
      <ThemedText type="bold" color="ev">
        記録した{ev.days}日間
      </ThemedText>
    </View>
  );
}

/**
 * 結果のカード（EVだったら。ガソリン車・ハイブリッド車の人）：
 * 車の選択 → 判定の1行 → 燃料代の差（数えた日数） → 今の車と EV を2段で比べる（棒・金額・給油や充電の回数）
 */
export function EvResultCard({ result }: { result: AnalysisResult }) {
  const actions = useRecordingActions();
  const ev = result.analysis.ev;
  const { diff, direction, annual, annualNote, hybrid, show, shortKm } = fuelComparison(ev);
  const max = Math.max(ev.cost.gas, ev.cost.ev, 1);
  const gasEvery = everyDays(ev.days, ev.cost.gasLiters / TANK_L);
  const gapTime = show && shortKm > 0 ? formatChargeTime(ev.normal.shortKwh, result.evInput.calc?.homeKw) : '';

  return (
    <View style={styles.card}>
      <Select
        label="どのEVで計算しますか"
        value={ev.evKey}
        options={EV_OPTIONS}
        valueSuffix="だったら"
        onChange={(evKey) => void actions.updateSettings({ evKey })}
      />
      {hybrid ? (
        <ThemedText type="note" color="sub">
          {ev.gasFeSource === 'default'
            ? `今のHVの燃費は、${ev.gasName}を参考に${formatFuelEconomy(ev.gasKmPerL)}で試算しています。`
            : `今のHVの燃費は、入力した${ev.gasFeSource === 'real' ? '実燃費' : 'カタログ値を補正した値'}（${formatFuelEconomy(ev.gasKmPerL)}）を使っています。`}
        </ThemedText>
      ) : null}
      <Verdict level={ev.verdict.level} text={ev.verdict.text} gapTime={gapTime} />

      {/* 家で充電できない人には、燃料代と電池のグラフを出さない */}
      {show ? (
        <>
          <View style={styles.diff}>
            <ThemedText type="note" color="sub">
              燃料代の差（{ev.days}日間）
            </ThemedText>
            <View style={styles.diffRow}>
              <ThemedText style={styles.diffNum}>{formatNumber(Math.abs(diff))}</ThemedText>
              <ThemedText type="bold" style={{ color: Colors.navy }}>
                円 {direction}
              </ThemedText>
            </View>
            {ev.days > 0 ? (
              <View style={styles.annual}>
                <ThemedText type="bold" style={{ textAlign: 'center', color: Colors.navy }}>{annual}</ThemedText>
                <ThemedText type="note" color="sub" style={{ textAlign: 'center' }}>
                  {annualNote}
                  {shortKm > 0 ? `不足した約${formatKm(shortKm)}km分は両方の費用から除いています。` : ''}
                </ThemedText>
              </View>
            ) : null}
          </View>

          <View style={styles.compare}>
            <CompareRow
              title={hybrid ? '今のHV' : '今の車'}
              sub="ガソリン"
              yen={ev.cost.gas}
              share={ev.cost.gas / max}
              barColor="#B9C2D0"
              notes={[{ icon: { sf: 'fuelpump', md: 'local_gas_station' }, label: '給油', value: gasEvery ?? '行かない' }]}
            />
            <View style={styles.compareDivider} />
            <CompareRow
              title="EV"
              sub="電気"
              yen={ev.cost.ev}
              share={ev.cost.ev / max}
              barColor={Colors.ev}
              // 家の充電だけで足りる人には回数を出さない（「週に○回も充電が要る」と思われないように）。
              // 足りない人には、外での充電が必要だった日を出す（外での充電は計算に入れないので、回数ではなく日数）
              notes={
                ev.normal.shortDays > 0
                  ? [{ icon: { sf: 'ev.charger', md: 'ev_station' }, label: '外での充電が必要だった日', value: `${ev.normal.shortDays}日` }]
                  : []
              }
            />
          </View>
          <CalcLinks />
        </>
      ) : null}
    </View>
  );
}

/** 判定の1行。足りる＝薄い緑、ぎりぎり＝薄い黄、足りない＝薄い赤（印と文でも伝える） */
function Verdict({ level, text, gapTime }: { level: VerdictLevel; text: string; gapTime: string }) {
  const tone =
    level === 'ok'
      ? { bg: Colors.okTint, fg: Colors.ok }
      : level === 'tight'
        ? { bg: Colors.warnTint, fg: Colors.warn }
        : level === 'short'
          ? { bg: Colors.emptyTint, fg: Colors.empty }
          : { bg: Colors.evTint, fg: Colors.navy };
  const icon: IconName =
    level === 'ok' ? { sf: 'checkmark', md: 'check' } : level === 'noHome' ? { sf: 'house', md: 'home' } : { sf: 'exclamationmark.circle', md: 'error' };
  return (
    <View style={[styles.verdictBox, { backgroundColor: tone.bg }]}>
      <Icon sf={icon.sf} md={icon.md} size={22} color={tone.fg} />
      <View style={{ flexShrink: 1, gap: Spacing.one }}>
        <ThemedText type="bold" style={[styles.verdictText, { color: tone.fg }]}>
          {text}
        </ThemedText>
        {gapTime ? (
          <ThemedText type="note" style={[styles.verdictText, { color: tone.fg }]}>
            不足分は自宅の普通充電で合計{gapTime}
          </ThemedText>
        ) : null}
      </View>
    </View>
  );
}

/** 金額の近くに出す入口：ガソリン代・電気料金を変更する */
function CalcLinks() {
  return (
    <View style={styles.calcLinks}>
      <LinkRow title="ガソリン代・電気料金" onPress={() => router.push('/prices')} />
    </View>
  );
}

/** 結果のカードの下に小さく出す「計算のしかたを見る」。試しに変えた値を使っているときは、そのことも出す */
export function CalcLink() {
  const { settings } = useRecording();
  const trial = usingTrial(settings);
  return (
    <View style={{ gap: Spacing.half }}>
      {trial ? (
        <ThemedText type="note" color="sub">
          「計算のしかた」で試しに変えた値で計算しています。
        </ThemedText>
      ) : null}
      <Pressable
        role="link"
        onPress={() => router.push('/calc')}
        style={({ pressed }) => [styles.smallLink, pressed && { opacity: 0.7 }]}>
        <ThemedText type="note" style={styles.smallLinkText}>
          計算のしかたを見る
        </ThemedText>
        <Icon sf="chevron.right" md="chevron_right" size={16} color={Colors.navy} />
      </Pressable>
    </View>
  );
}

/** 比べる1段：名前・棒（ガソリン代に対する割合）・金額、その下に回数 */
function CompareRow({
  title,
  sub,
  yen,
  share,
  barColor,
  notes,
}: {
  title: string;
  sub: string;
  yen: number;
  share: number;
  barColor: string;
  notes: { icon: IconName; label: string; value: string }[];
}) {
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 440;
  // 狭い画面では棒を別の段に置き、金額と目盛り両方の幅を確保する。
  const bar = (
    <View style={[styles.barTrack, !compact && { flex: 1 }]}>
      <View style={[styles.bar, { width: `${Math.max(2, Math.min(100, share * 100))}%`, backgroundColor: barColor }]} />
    </View>
  );
  return (
    <View style={{ gap: Spacing.one }} accessible accessibilityLabel={`${title}（${sub}）${formatYen(yen)}。${notes.map((n) => `${n.label} ${n.value}`).join('、')}`}>
      <View style={styles.compareHead}>
        <View style={compact ? styles.compactName : styles.compareName}>
          <ThemedText type="bold">{title}</ThemedText>
          <ThemedText type="note" color="sub">
            {sub}
          </ThemedText>
        </View>
        {!compact ? bar : null}
        <ThemedText type="bold" style={styles.compareYen}>
          {formatYen(yen)}
        </ThemedText>
      </View>
      {compact ? bar : null}
      <View style={[styles.notes, !compact && styles.indentedNotes]}>
        {notes.map((n) => (
          <View key={n.label} style={styles.note}>
            <Icon sf={n.icon.sf} md={n.icon.md} size={16} color={Colors.navy} />
            <ThemedText type="note" color="sub" style={{ flexShrink: 1 }}>
              {n.label}
            </ThemedText>
            <ThemedText type="note" style={{ fontWeight: 700, color: Colors.ink, flexShrink: 1 }}>
              {n.value}
            </ThemedText>
          </View>
        ))}
      </View>
    </View>
  );
}

/** 1. あなたの充電代（EVに乗っている人） */
export function OwnCostSection({ result }: { result: AnalysisResult }) {
  const { own } = result;
  const { shortKm } = result.analysis.ev.normal;
  return (
    <Section title="あなたの充電代" icon={{ sf: 'yensign.circle', md: 'currency_yen' }}>
      <EvHeader result={result} own />
      <View>
        <ResultRow label="充電代" value={formatYen(own.totalYen)} icon={{ sf: 'bolt', md: 'bolt' }} />
        <ResultRow label="1kmあたり" value={`${own.perKmYen.toFixed(1)}円`} icon={{ sf: 'road.lanes', md: 'route' }} />
      </View>
      {shortKm > 0 ? (
        <ThemedText type="note" color="sub">不足した約{formatKm(shortKm)}km分は充電代から除いています。</ThemedText>
      ) : null}
      <LinkRow title="あなたの充電代をくわしく" onPress={() => router.push('/result/charge-cost')} />
      <CalcLinks />
    </Section>
  );
}

/** 2. 電池の残り（グラフと、その下の3つ。見本 v4 の B） */
export function BatterySection({ result }: { result: AnalysisResult }) {
  const snapshot = useRecording();
  const now = useNow(snapshot.clock);
  const recording = getProgress(snapshot, now).status === 'recording';
  const { ev } = result.analysis;
  const { normal } = ev;
  const low = normal.days.reduce((m, d) => (d.minSoc < m.minSoc ? d : m), normal.days[0]);

  return (
    <Section title="電池の残り" icon={{ sf: 'battery.75percent', md: 'battery_5_bar' }}>
      <View style={styles.evLine}>
        <ThemedText type="bold">EVだったら</ThemedText>
        <ThemedText type="note" color="sub">
          {ev.ev.name}
        </ThemedText>
      </View>
      <SocChart
        start={jstMidnight(normal.days[0].dayStart)}
        days={normal.days.length}
        normal={normal.trace}
        empties={normal.empties}
        now={recording ? now : null}
      />
      {/* グラフの大事な数字は、文字でも出す（色だけで伝えない） */}
      <View>
        <ResultRow label="最も減ったとき" value={`${Math.round(low.minSoc)}%`} sub={formatShortDate(low.dayStart)} />
        {/* 家の充電の回数は出さない。足りない人にだけ、外での充電が必要だった日を出す */}
        {normal.shortDays > 0 ? (
          <ResultRow label="外での充電が必要だった日" value={`${normal.shortDays}日`} sub={`あと約${formatKm(normal.shortKm)}km分`} />
        ) : null}
      </View>
      {/* 不足した日の距離と、設定した出力での普通充電時間 */}
      {normal.days.filter((d) => d.shortKm > 0).map((d) => (
        <View key={d.dayStart} style={styles.emptyRow}>
          <EmptyMark />
          <View style={{ flex: 1 }}>
            <ThemedText type="bold" style={{ color: Colors.empty }}>
              {formatShortDate(d.dayStart)}　自宅充電だけでは足りませんでした
            </ThemedText>
            <ThemedText type="note">{formatChargeGap(d, result.evInput.calc?.homeKw)}</ThemedText>
          </View>
        </View>
      ))}
    </Section>
  );
}

/** 電池が0%になった印（赤い丸に「!」） */
export function EmptyMark({ size = 18 }: { size?: number }) {
  return (
    <View style={[styles.emptyMark, { width: size, height: size, borderRadius: size / 2 }]} aria-hidden>
      <ThemedText style={{ color: '#FFFFFF', fontSize: 13, lineHeight: size - 2, fontWeight: 800 }}>!</ThemedText>
    </View>
  );
}

/** 「約○日に1回」。回数が0なら null。1か月（30日）より間があくときは「月に1回より少ない」 */
function everyDays(days: number, count: number): string | null {
  if (count <= 0) return null;
  const d = days / count;
  if (d > 30) return '月に1回より少ない';
  return d < 1 ? `1日に約${formatTimes(count / days)}` : `約${Math.round(d)}日に1回`;
}

/** CO2：ガソリン車と比べて減らせる量（小さなカード）。全国平均の電気で計算した概算 */
export function Co2Section({ result }: { result: AnalysisResult }) {
  const { ev } = result.analysis;
  // 燃費は費用の計算と同じ（計算に使った燃費）。全国平均の電気で計算した概算（出典は「データについて」）
  // 燃料代と同じく、EVで走れた距離（0%になる前）で比べる
  const { reduction } = co2Reduction(ev.evKm, ev.normal.usedKwh, ev.gasKmPerL);
  const perYear = (reduction / ev.days) * 365;
  const kg = (n: number) => (Math.abs(n) >= 100 ? formatNumber(Math.round(n)) : n.toFixed(1));
  return (
    <Section title="CO2（EVで減らせる量）" icon={{ sf: 'leaf', md: 'eco' }}>
      <View>
        <ResultRow label={`${ev.days}日間`} value={`${kg(Math.max(0, reduction))}kg`} />
        <ResultRow label="1年あたり" value={`約${kg(Math.max(0, perYear))}kg`} />
      </View>
    </Section>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      minHeight: 48,
      paddingVertical: Spacing.two,
      borderBottomWidth: 1,
      borderColor: Colors.line,
    },
    rowLabel: {
      flex: 1,
    },
    rowValue: {
      alignItems: 'flex-end',
    },
    rowValueText: {
      textAlign: 'right',
    },
    card: {
      backgroundColor: Colors.panel,
      borderWidth: 1,
      borderColor: Colors.line,
      borderRadius: Radius.md,
      padding: Spacing.three,
      gap: Spacing.three,
    },
    emptyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      paddingVertical: Spacing.two,
    },
    emptyMark: {
      backgroundColor: Colors.empty,
      alignItems: 'center',
      justifyContent: 'center',
    },
    verdictBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.two,
      paddingVertical: Spacing.three,
      paddingHorizontal: Spacing.three,
      borderRadius: Radius.sm,
      backgroundColor: Colors.evTint,
    },
    verdictText: {
      color: Colors.navy,
      flexShrink: 1,
      textAlign: 'center',
    },
    diff: {
      alignItems: 'center',
    },
    annual: {
      marginTop: Spacing.two,
      gap: Spacing.one,
    },
    diffRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      alignItems: 'baseline',
      gap: Spacing.one,
    },
    diffNum: {
      fontSize: 40,
      lineHeight: 48,
      fontWeight: 800,
      color: Colors.navy,
    },
    compare: {
      backgroundColor: '#F4F7FC',
      borderRadius: Radius.sm,
      padding: Spacing.three,
      gap: Spacing.three,
    },
    compareDivider: {
      height: 1,
      borderTopWidth: 1,
      borderStyle: 'dashed',
      borderColor: Colors.line,
    },
    compareHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
    },
    compareName: {
      width: 72,
    },
    compactName: {
      flex: 1,
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'baseline',
      columnGap: Spacing.one,
    },
    barTrack: {
      height: 10,
      borderRadius: 5,
      backgroundColor: '#E7EDF6',
      overflow: 'hidden',
    },
    bar: {
      height: 10,
      borderRadius: 5,
    },
    compareYen: {
      minWidth: 72,
      textAlign: 'right',
    },
    notes: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: Spacing.three,
      rowGap: Spacing.one,
      flexShrink: 1,
    },
    indentedNotes: {
      paddingLeft: 72 + Spacing.two,
    },
    note: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: Spacing.one,
      flexShrink: 1,
      maxWidth: '100%',
    },
    calcLinks: {},
    smallLink: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-end',
      gap: Spacing.half,
      minHeight: 44,
      paddingHorizontal: Spacing.one,
    },
    smallLinkText: {
      color: Colors.navy,
      fontWeight: 700,
      textDecorationLine: 'underline',
    },
    evLine: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      gap: Spacing.two,
    },
  }),
);
