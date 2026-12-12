import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { seasonCompare } from '@/analysis/analyze';
import { formatTimes, TANK_L } from '@/analysis/ev';
import { Section } from '@/components/screen';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { co2Reduction } from '@/data/co2';
import { EVS } from '@/data/simulator';
import { formatNumber, formatShortDate, formatYen, jstMidnight, roundYen } from '@/lib/format';
import { getProgress, useNow, useRecording, useRecordingActions } from '@/recording/recording-context';
import { usingTrial } from '@/recording/settings';
import type { AnalysisResult } from '@/recording/use-analysis';

import { Icon } from './icon';
import { LinkRow } from './link-row';
import { Segmented } from './segmented';
import { Select } from './select';
import { SocChart } from './soc-chart';
import { ThemedText } from './themed-text';

/**
 * 結果（記録タブにそのまま並べる）。記録した日数は何日でもよい。
 * 結果のカード（EVだったら）・あなたの充電代・電池の残り・CO2・ほかの結果への入口
 */

type SeasonKey = 'actual' | `${number}`;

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
 * 結果のカード（EVだったら。ガソリン車・代車の人。見本 v5）：
 * 車の選択 → 判定の1行 → 燃料代の差（数えた日数） → 今の車と EV を2段で比べる（棒・金額・給油や充電の回数）
 */
export function EvResultCard({ result }: { result: AnalysisResult }) {
  const actions = useRecordingActions();
  // 季節を選ぶと、同じ走り方を代表月（春5月・夏8月・冬1月）の係数で計算し直した結果を出す
  const [season, setSeason] = useState<SeasonKey>('actual');
  const seasons = useMemo(() => seasonCompare(result.analysis, result.evInput), [result]);
  const picked = season === 'actual' ? null : seasons.find((s) => String(s.month) === season);
  const ev = picked?.ev ?? result.analysis.ev;
  const homeCharge = result.evInput.homeEnv !== 'none';
  // 差は、画面に出す2つの金額（10円単位）から出す（見かけの10円のずれを出さない）
  const diff = roundYen(ev.cost.gas) - roundYen(ev.cost.ev);
  const max = Math.max(ev.cost.gas, ev.cost.ev, 1);
  const gasEvery = everyDays(ev.days, ev.cost.gasLiters / TANK_L);
  const outCount = homeCharge ? ev.normal.publicCharges : ev.publicCount;
  const ok = ev.verdict.level === 'ok';

  return (
    <View style={styles.card}>
      <Select
        label="どのEVで計算しますか"
        value={ev.evKey}
        options={EV_OPTIONS}
        valueSuffix="だったら"
        onChange={(evKey) => void actions.updateSettings({ evKey })}
      />
      <Segmented<SeasonKey>
        label="季節"
        options={[{ value: 'actual', title: '記録' }, ...seasons.map((s) => ({ value: String(s.month) as SeasonKey, title: s.label.replace(/（(\d+)月）/, '$1月') }))]}
        value={season}
        onChange={setSeason}
      />
      {picked ? (
        <ThemedText type="note" color="sub">
          同じ走り方で、全部の運転を{picked.month}月の電費で計算し直しました（ガソリンの燃費は同じ）。
        </ThemedText>
      ) : null}
      <View style={styles.verdictBox}>
        <Icon sf={ok ? 'checkmark' : 'exclamationmark.circle'} md={ok ? 'check' : 'error'} size={22} color={Colors.navy} />
        <ThemedText type="bold" style={styles.verdictText}>
          {ev.verdict.text}
        </ThemedText>
      </View>

      <View style={styles.diff} accessible accessibilityLabel={`燃料代の差（${ev.days}日間）${formatYen(Math.abs(diff))}${diff >= 0 ? '安い' : '高い'}`}>
        <ThemedText type="note" color="sub">
          燃料代の差（{ev.days}日間）
        </ThemedText>
        <View style={styles.diffRow}>
          <ThemedText style={styles.diffNum}>{formatNumber(Math.abs(diff))}</ThemedText>
          <ThemedText type="bold" style={{ color: Colors.navy }}>
            円 {diff >= 0 ? '安い' : '高い'}
          </ThemedText>
        </View>
      </View>

      <View style={styles.compare}>
        <CompareRow
          title="今の車"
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
          notes={[
            { icon: { sf: 'house', md: 'home' }, label: '家で充電', value: homeCharge ? `${ev.normal.homeCharges}回` : 'できない' },
            {
              icon: { sf: 'powerplug', md: 'power' },
              label: '出先の充電',
              value: outCount > 0 ? `${homeCharge ? '' : '約'}${formatTimes(outCount)}` : 'なし',
            },
          ]}
        />
      </View>
      <CalcLinks />
    </View>
  );
}

/** 金額の近くに出す入口：ガソリン代・電気料金を変更する */
function CalcLinks() {
  return (
    <View style={styles.calcLinks}>
      <LinkRow title="ガソリン代・電気料金を変更する" onPress={() => router.push('/prices')} />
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
  return (
    <View style={{ gap: Spacing.one }} accessible accessibilityLabel={`${title}（${sub}）${formatYen(yen)}。${notes.map((n) => `${n.label} ${n.value}`).join('、')}`}>
      <View style={styles.compareHead}>
        <View style={styles.compareName}>
          <ThemedText type="bold">{title}</ThemedText>
          <ThemedText type="note" color="sub">
            {sub}
          </ThemedText>
        </View>
        <View style={styles.barTrack}>
          <View style={[styles.bar, { width: `${Math.max(2, Math.min(100, share * 100))}%`, backgroundColor: barColor }]} />
        </View>
        <ThemedText type="bold" style={styles.compareYen}>
          {formatYen(yen)}
        </ThemedText>
      </View>
      <View style={styles.notes}>
        {notes.map((n) => (
          <View key={n.label} style={styles.note}>
            <Icon sf={n.icon.sf} md={n.icon.md} size={16} color={Colors.navy} />
            <ThemedText type="note" color="sub">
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
  return (
    <Section title="あなたの充電代" icon={{ sf: 'yensign.circle', md: 'currency_yen' }}>
      <EvHeader result={result} own />
      <View>
        <ResultRow label="充電代" value={formatYen(own.totalYen)} icon={{ sf: 'bolt', md: 'bolt' }} />
        <ResultRow label="1kmあたり" value={`${own.perKmYen.toFixed(1)}円`} icon={{ sf: 'road.lanes', md: 'route' }} />
      </View>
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
        charges={normal.charges}
        now={recording ? now : null}
      />
      {/* グラフの大事な数字は、文字でも出す（色だけで伝えない） */}
      <View>
        <ResultRow label="最も減ったとき" value={`${Math.round(low.minSoc)}%`} sub={formatShortDate(low.dayStart)} />
        <ResultRow label="家での充電" value={`${normal.homeCharges}回`} />
        <ResultRow label="外での充電" value={`${normal.publicCharges}回`} sub="外出中に20%まで減ったとき" />
      </View>
    </Section>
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
  const { carKm, ev } = result.analysis;
  // 燃費は費用の計算と同じ（計算に使った燃費）。全国平均の電気で計算した概算（出典は「データについて」）
  const { reduction } = co2Reduction(carKm, ev.normal.usedKwh, ev.gasKmPerL);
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

/** 4. ほかの結果（別の画面） */
export function MoreResultsSection({ result, ownEv }: { result: AnalysisResult; ownEv: boolean }) {
  return (
    <Section title="ほかの結果" icon={{ sf: 'list.bullet', md: 'list' }}>
      <LinkRow
        title="通った道の充電スポット"
        description={`近くに ${result.analysis.spots.length}か所`}
        onPress={() => router.push('/result/spots')}
      />
      {!ownEv ? <LinkRow title="費用・補助金と相談メモ" onPress={() => router.push('/result/cost')} /> : null}
    </Section>
  );
}

const styles = StyleSheet.create({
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
  diffRow: {
    flexDirection: 'row',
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
  barTrack: {
    flex: 1,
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
    paddingLeft: 72 + Spacing.two,
    flexShrink: 1,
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
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
});
