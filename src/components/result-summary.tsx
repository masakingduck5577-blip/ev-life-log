import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { formatTimes, TANK_L } from '@/analysis/ev';
import { Section } from '@/components/screen';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { co2Analogies, co2Reduction } from '@/data/co2';
import { EVS, PARAMS } from '@/data/simulator';
import { formatNumber, formatShortDate, formatYen, jstMidnight } from '@/lib/format';
import { getProgress, useNow, useRecording, useRecordingActions } from '@/recording/recording-context';
import type { AnalysisResult } from '@/recording/use-analysis';

import { Icon } from './icon';
import { LinkRow } from './link-row';
import { Select } from './select';
import { SocChart } from './soc-chart';
import { ThemedText } from './themed-text';

/**
 * 結果（記録タブにそのまま並べる）。記録した日数は何日でもよい。
 * 1. EVだったら 2. EVのバッテリー残量 3. 給油と出先の充電 4. ほかの結果への入口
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

/** 1. EVだったら（ガソリン車・代車の人） */
export function EvVerdictSection({ result }: { result: AnalysisResult }) {
  const ev = result.analysis.ev;
  const homeCharge = result.evInput.homeEnv !== 'none';
  const diff = ev.cost.gas - ev.cost.ev;
  const level =
    ev.verdict.level === 'ok'
      ? ({ sf: 'checkmark.circle', md: 'check_circle', color: Colors.ok, bg: Colors.okTint } as const)
      : ({ sf: 'exclamationmark.triangle', md: 'warning', color: Colors.warn, bg: Colors.warnTint } as const);

  return (
    <Section title="EVだったら" icon={{ sf: 'bolt.car', md: 'electric_car' }}>
      <EvHeader result={result} />
      <View style={[styles.verdict, { backgroundColor: level.bg }]}>
        <Icon sf={level.sf} md={level.md} size={26} color={level.color} />
        <ThemedText type="heading" style={{ flex: 1, color: level.color }}>
          {ev.verdict.text}
        </ThemedText>
      </View>
      <View>
        {homeCharge ? (
          <ResultRow label="家で充電する回数" value={`${ev.normal.homeCharges}回`} icon={{ sf: 'house', md: 'home' }} />
        ) : null}
        <ResultRow label="ガソリン代" value={formatYen(ev.cost.gas)} icon={{ sf: 'fuelpump', md: 'local_gas_station' }} />
        <ResultRow label="電気代（EV）" value={formatYen(ev.cost.ev)} icon={{ sf: 'bolt', md: 'bolt' }} />
        <ResultRow
          label="燃料代の差"
          value={diff >= 0 ? `${formatYen(diff)} 安い` : `${formatYen(-diff)} 高い`}
          icon={{ sf: 'yensign.circle', md: 'currency_yen' }}
        />
      </View>
    </Section>
  );
}

/**
 * 結果のカード（EVだったら。ガソリン車・代車の人。見本 v5）：
 * 車の選択 → 判定の1行 → 燃料代の差（数えた日数） → 今の車と EV を2段で比べる（棒・金額・給油や充電の回数）
 */
export function EvResultCard({ result }: { result: AnalysisResult }) {
  const actions = useRecordingActions();
  const ev = result.analysis.ev;
  const homeCharge = result.evInput.homeEnv !== 'none';
  const diff = ev.cost.gas - ev.cost.ev;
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
          <ThemedText style={styles.diffNum}>{formatNumber(Math.round(Math.abs(diff)))}</ThemedText>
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
            <ThemedText type="note" style={{ fontWeight: 700, color: Colors.ink }}>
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

/** 3. 給油と出先の充電：ガソリンスタンドに行く間隔と、EVで出先の充電スポットに行く回数 */
export function DifferenceSection({ result }: { result: AnalysisResult }) {
  const { ev } = result.analysis;
  // 満タン（30L）にするとして、何日に1回ガソリンスタンドに行くか
  const gasEvery = everyDays(ev.days, ev.cost.gasLiters / TANK_L);
  const homeCharge = result.evInput.homeEnv !== 'none';
  const outCount = homeCharge ? ev.normal.publicCharges : ev.publicCount;
  return (
    <Section title="給油と出先の充電" icon={{ sf: 'fuelpump', md: 'local_gas_station' }}>
      <View>
        <ResultRow label="ガソリンスタンド（今の車）" value={gasEvery ?? '行かない'} icon={{ sf: 'fuelpump', md: 'local_gas_station' }} />
        <ResultRow
          label="出先の充電スポット（EV）"
          value={outCount > 0 ? `${ev.days}日間で${homeCharge ? '' : '約'}${formatTimes(outCount)}` : '自宅充電のみでOK'}
          sub={outCount > 0 ? (everyDays(ev.days, outCount) ?? undefined) : undefined}
          icon={{ sf: 'ev.charger', md: 'ev_station' }}
        />
      </View>
    </Section>
  );
}

/** CO2：ガソリン車と比べて減らせる量（小さなカード）。全国平均の電気で計算した概算 */
export function Co2Section({ result }: { result: AnalysisResult }) {
  const { carKm, ev } = result.analysis;
  // 燃費は費用の計算と同じ（カタログの燃費 × 実際の走りの係数）
  const { reduction } = co2Reduction(carKm, ev.normal.usedKwh, ev.gasKmPerL * PARAMS.gasRealFactor);
  const analogies = co2Analogies(reduction).slice(0, 2);
  const perYear = (reduction / ev.days) * 365;
  const kg = (n: number) => (n >= 100 ? formatNumber(Math.round(n)) : n.toFixed(1));
  return (
    <Section title="CO2" icon={{ sf: 'leaf', md: 'eco' }}>
      {reduction > 0 ? (
        <>
          <ThemedText>
            EVなら、{ev.days}日間で約<ThemedText type="bold">{kg(reduction)}kg</ThemedText>のCO2を減らせます（1年なら約{kg(perYear)}kg）。
          </ThemedText>
          {analogies.map((a) => (
            <ThemedText key={a.key} color="sub">
              ・{a.text}
            </ThemedText>
          ))}
        </>
      ) : (
        <ThemedText>この記録では、EVにしてもCO2はほとんど減りません。</ThemedText>
      )}
      <ThemedText type="note" color="sub">
        全国平均の電気で計算した概算です。比べるガソリン車は
        {result.evInput.gasKmPerL ? `燃費${ev.gasKmPerL}km/L` : `${ev.gasName}（燃費${ev.gasKmPerL}km/L）`}
        で、費用と同じく実際の走りに合わせて計算しています。
      </ThemedText>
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
  verdict: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.md,
  },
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
  },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
  },
  evLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
});
