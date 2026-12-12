import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatTimes, HOME_MIN_PARK_MIN, TANK_L, type EvResult } from '@/analysis/ev';
import { DEFAULT_CALC, MODEL_VERSION } from '@/analysis/model';
import { Button } from '@/components/button';
import { InfoBox } from '@/components/info-box';
import { LinkRow } from '@/components/link-row';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { TrialForm } from '@/components/trial-form';
import { Colors, Radius, Spacing, themed } from '@/constants/theme';
import { MODEL, PARAMS } from '@/data/simulator';
import { formatDate, formatShortDate, formatYen, roundYen } from '@/lib/format';
import { useRecording, useRecordingActions } from '@/recording/recording-context';
import { ELEC_PLAN_NAME, ELEC_PLAN_ORDER, usingTrial, type UserSettings } from '@/recording/settings';
import { useAnalysis } from '@/recording/use-analysis';

/** 数字の出どころ（色だけでなく文字で示す） */
type Tag = 'record' | 'input' | 'guide' | 'maker' | 'trial';
const TAG_LABEL: Record<Tag, string> = {
  record: '記録から',
  input: 'あなたの入力',
  guide: '目安',
  maker: 'メーカー公表値',
  trial: '試しに変えた値',
};
type Term = { value: string; tag: Tag; what: string };

const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const n0 = (v: number) => Math.round(v).toLocaleString('ja-JP');
const fx = (v: number, d: number) => v.toFixed(d);
const num = (v: number) => String(Math.round(v * 100) / 100);

/** 計算のしかた：上はあなたの結果の計算（式に実際の数字）、下は前提の数値を試しに変える */
export default function CalcScreen() {
  const result = useAnalysis();
  const { settings } = useRecording();
  const actions = useRecordingActions();
  // ?part=elec などで、はじめに開く計算を決められる
  const params = useLocalSearchParams<{ part?: string }>();
  const [part, setPart] = useState<PartKey>(PARTS.some((x) => x.key === params.part) ? (params.part as PartKey) : 'gas');
  const trial = usingTrial(settings);
  const trialBox = trial ? (
    <InfoBox title="試しに変えた値で計算しています">
      <ThemedText>下の「前提の数値」で変えた値を、記録タブや相談メモの結果にも使っています。</ThemedText>
      <Button label="元に戻す" variant="secondary" onPress={() => void actions.updateSettings({ trial: null })} />
    </InfoBox>
  ) : null;

  const form = (
    <Section title="前提の数値を変えて試す" icon={{ sf: 'slider.horizontal.3', md: 'tune' }}>
      <TrialForm settings={settings} onChange={(t) => void actions.updateSettings({ trial: t })} />
    </Section>
  );

  if (!result || result.analysis.carTripCount === 0) {
    return (
      <Screen title="計算のしかた" back>
        <InfoBox>車での移動が記録されると、あなたの数字を入れた式が出ます。</InfoBox>
        {trialBox}
        {form}
      </Screen>
    );
  }

  const a = result.analysis;
  const ev = a.ev;
  const input = result.evInput;
  const p = input.calc ?? DEFAULT_CALC;
  const { cost, normal } = ev;
  const homeCharge = input.homeEnv !== 'none';
  const tags = tagsOf(settings, ev);
  const last = a.days[a.days.length - 1];
  const km = ev.totalKm;
  const months = normal.months;
  const low = normal.days.reduce((m, d) => (d.minSoc < m.minSoc ? d : m), normal.days[0]);
  const mainMonth = months.length ? months.reduce((m, x) => (x.km > m.km ? x : m), months[0]).month : null;

  // ガソリン代
  const feBase = ev.gasFeSource === 'real' ? ev.gasKmPerL : ev.gasFeSource === 'catalog' ? (settings.gasKmPerL ?? ev.gasKmPerL) : ev.gasCatalogKmPerL;
  const gasFormula =
    ev.gasFeSource === 'real'
      ? `${n1(km)}km ÷ ${fx(feBase, 1)}km/L × ${num(input.gasPrice)}円 ＝ ${formatYen(cost.gas)}`
      : `${n1(km)}km ÷（${fx(feBase, 1)}km/L × ${fx(p.gasReal, 2)}）× ${num(input.gasPrice)}円 ＝ ${formatYen(cost.gas)}`;
  const gasTerms: Term[] = [
    { value: `${n1(km)}km`, tag: 'record', what: '車で走った距離（車と判定した移動だけ）' },
    {
      value: `${fx(feBase, 1)}km/L`,
      tag: ev.gasFeSource === 'default' ? 'guide' : 'input',
      what:
        ev.gasFeSource === 'real'
          ? 'ふだんの実燃費'
          : ev.gasFeSource === 'catalog'
            ? 'カタログ燃費'
            : `${ev.gasName}のカタログ燃費（燃費が分からないとき）`,
    },
    ...(ev.gasFeSource === 'real' ? [] : [{ value: fx(p.gasReal, 2), tag: tags.gasReal, what: '燃費の補正（カタログより実際は少し悪くなる分）' }]),
    { value: `${num(input.gasPrice)}円`, tag: tags.gasPrice, what: 'ガソリン1Lの値段' },
  ];

  // 電気の量（走った月ごと）
  const kwhLines = months.map(
    (m) =>
      `${months.length > 1 ? `${m.month}月 ` : ''}${n1(m.km)}km × ${ev.ev.whPerKm}Wh/km ÷（${fx(p.evA, 3)} × ${fx(m.factor / p.evA, 2)}）＝ ${n1(m.kwh)}kWh`,
  );
  if (months.length > 1) kwhLines.push(`合計 ${n1(normal.usedKwh)}kWh`);
  const kwhTerms: Term[] = [
    { value: `${n1(km)}km`, tag: 'record', what: '車で走った距離' },
    { value: `${ev.ev.whPerKm}Wh/km`, tag: 'maker', what: `${ev.ev.name}のカタログ電費（1km走るのに使う電気）` },
    { value: fx(p.evA, 3), tag: tags.evA, what: '電費の補正（カタログより実際は電気を多く使う分。1年の平均）' },
    ...months.map((m) => ({
      value: fx(m.factor / p.evA, 2),
      tag: tags.season(m.month),
      what: `${m.month}月の季節の係数（1より小さいと、電気を多く使う）`,
    })),
  ];

  // 家と外に分ける
  const share = normal.usedSoc > 0 ? normal.publicSoc / normal.usedSoc : 0;
  const splitLines = homeCharge
    ? [
        ...(normal.publicSoc > 0
          ? [`外の分 ＝ ${n1(normal.usedKwh)}kWh × 外で入れた電池 ${n0(normal.publicSoc)}% ÷ 走って減った電池 ${n0(normal.usedSoc)}% ＝ ${n1(cost.publicKwh)}kWh`]
          : ['外で充電しないので、全部が家の分']),
        `家 ${n1(cost.homeKwh)}kWh × ${num(input.homePrice)}円 ＝ ${formatYen(cost.evHome)}`,
        `外 ${n1(cost.publicKwh)}kWh × ${num(input.publicPrice)}円 ＝ ${formatYen(cost.evPublic)}`,
        `電気代 ${formatYen(cost.evHome)} ＋ ${formatYen(cost.evPublic)} ＝ ${formatYen(cost.ev)}`,
      ]
    : [`家で充電できないので、全部が外の分`, `外 ${n1(cost.publicKwh)}kWh × ${num(input.publicPrice)}円 ＝ ${formatYen(cost.evPublic)}`];
  const priceTerms: Term[] = [
    ...(homeCharge ? [{ value: `${num(input.homePrice)}円`, tag: tags.homePrice, what: '家の電気 1kWhの値段' }] : []),
    { value: `${num(input.publicPrice)}円`, tag: tags.publicPrice, what: '外の充電 1kWhの値段' },
    ...(homeCharge && normal.publicSoc > 0
      ? [{ value: `${Math.round(share * 100)}%`, tag: 'record' as Tag, what: '外で入れた電池の割合（記録した走り方で計算）' }]
      : []),
  ];

  // 充電の回数
  const chargeLines = homeCharge
    ? [
        `家：家に${HOME_MIN_PARK_MIN}分以上止めて、電池が減っていたとき → ${normal.homeCharges}回`,
        `　1回に入る電気 ＝ 止めた時間 × ${num(p.homeKw)}kW（100%まで）`,
        `外：出かけている間に電池が${num(p.publicFrom)}%まで減ったとき（${num(p.publicTo)}%まで入れる）→ ${normal.publicCharges}回`,
      ]
    : [
        `外：走って減った電池 ${n0(normal.usedSoc)}% ÷（${num(p.publicTo)}% − ${num(p.publicFrom)}%）＝ 約${formatTimes(ev.publicCount)}`,
      ];
  const chargeTerms: Term[] = [
    ...(homeCharge ? [{ value: `${num(p.homeKw)}kW`, tag: tags.homeKw, what: '家の充電の速さ（200Vの普通充電）' }] : []),
    { value: `${num(p.publicFrom)}%→${num(p.publicTo)}%`, tag: tags.publicSoc, what: '外で充電する残りと、入れる残り' },
  ];

  // 電池の残り
  const fMain = mainMonth != null ? p.evA * p.season[mainMonth - 1] : p.evA;
  const rangeNow = ev.ev.rangeKm * fMain;
  const socLines = [
    `走れる距離 ＝ ${ev.ev.rangeKm}km × ${fx(p.evA, 3)} × ${fx(fMain / p.evA, 2)} ＝ ${n0(rangeNow)}km${mainMonth != null ? `（${mainMonth}月）` : ''}`,
    `1km走ると減る電池 ＝ 100% ÷ ${n0(rangeNow)}km ＝ ${fx(100 / rangeNow, 2)}%`,
    `始めは100%。一番減ったとき ${Math.round(low.minSoc)}%（${formatShortDate(low.dayStart)}）`,
  ];
  const socTerms: Term[] = [
    { value: `${ev.ev.rangeKm}km`, tag: 'maker', what: `${ev.ev.name}の一充電走行距離（カタログ）` },
    { value: fx(p.evA, 3), tag: tags.evA, what: '電費の補正' },
    ...(mainMonth != null ? [{ value: fx(fMain / p.evA, 2), tag: tags.season(mainMonth), what: `${mainMonth}月の季節の係数` }] : []),
  ];

  const plans = ELEC_PLAN_ORDER.map((k) => `${ELEC_PLAN_NAME[k]} ${MODEL.elec.plans[k].price}円（${MODEL.elec.plans[k].label}。${MODEL.elec.plans[k].note}）`);
  const views: Record<PartKey, React.ReactNode> = {
    gas: <Part title="ガソリン代" lines={[gasFormula]} terms={gasTerms} />,
    kwh: (
      <Part
        title="走るのに使う電気"
        lines={kwhLines}
        terms={kwhTerms}
        note={months.length > 1 ? '走った月ごとに、その月の係数で計算しています。' : undefined}
      />
    ),
    elec: (
      <Part
        title={homeCharge ? '電気代（家と外）' : '電気代（外）'}
        lines={splitLines}
        terms={priceTerms}
        note={[
          homeCharge ? '使った電気を、外で入れた電池の割合で家と外に分けています。' : '',
          `自宅の電気料金の目安（${MODEL.elec.area}・${MODEL.elec.refLabel}。燃料費調整 ${MODEL.elec.fuelAdj}円・再エネ賦課金 ${MODEL.elec.renew}円を含め、整数に丸めた値）：${plans.join('／')}。基本料金は含みません。`,
          `外の充電は ${PARAMS.publicKwhPrice}円/kWh の概算です（各サービスの時間課金の料金ではありません）。`,
        ]
          .filter(Boolean)
          .join('\n')}
      />
    ),
    charge: <Part title="充電の回数" lines={chargeLines} terms={chargeTerms} />,
    soc: <Part title="電池の残り" lines={socLines} terms={socTerms} note="電池の残りは推定です。車に出る残りとは違うことがあります。" />,
    diff: (
      <Part
        title="燃料代の差"
        lines={[`ガソリン代 ${formatYen(cost.gas)} − 電気代 ${formatYen(cost.ev)} ＝ ${formatYen(roundYen(cost.gas) - roundYen(cost.ev))}`]}
        note={`金額は10円単位に丸めています。給油の回数は、${n1(cost.gasLiters)}L ÷ タンク${TANK_L}L で数えています。`}
      />
    ),
    trial: null,
  };

  return (
    <Screen title="計算のしかた" back>
      {trialBox}
      <PartButtons value={part} onChange={setPart} />
      {part === 'trial' ? (
        form
      ) : (
        <Section title={PARTS.find((x) => x.key === part)!.label} icon={{ sf: 'function', md: 'calculate' }}>
          <ThemedText color="sub">
            {a.days.length ? `${formatDate(a.days[0].dayStart)}〜${formatDate(last.dayStart)}・${ev.days}日間・${ev.ev.name}で計算` : ''}
          </ThemedText>
          <Legend />
          {views[part]}
        </Section>
      )}

      <Section title="この計算について" icon={{ sf: 'info.circle', md: 'info' }}>
        <ThemedText type="note" color="sub">
          {`電費の補正と季節の係数は、萌芽チームが研究を参考に作った実証用の目安です（モデル ${MODEL_VERSION}）。国や Honda が決めた係数・宇都宮での実測・車の性能の保証ではありません。車の価格や電気の基本料金は含みません。`}
        </ThemedText>
        <LinkRow title="データの出典" description="メーカー公表値・電力会社の料金・研究" onPress={() => router.push('/data-sources')} />
        <LinkRow title="ガソリン代・電気料金を変更する" onPress={() => router.push('/prices')} />
      </Section>
    </Screen>
  );
}

type PartKey = 'gas' | 'kwh' | 'elec' | 'charge' | 'soc' | 'diff' | 'trial';
const PARTS: { key: PartKey; label: string }[] = [
  { key: 'gas', label: 'ガソリン代' },
  { key: 'kwh', label: '走行電力' },
  { key: 'elec', label: '電気代' },
  { key: 'charge', label: '充電回数' },
  { key: 'soc', label: '電池残量' },
  { key: 'diff', label: '燃料代の差' },
  { key: 'trial', label: '係数変更' },
];

/** どの計算を見るかのボタン（選んでいるものは塗りと ✓ で示す。色だけにしない） */
function PartButtons({ value, onChange }: { value: PartKey; onChange: (v: PartKey) => void }) {
  return (
    <View style={styles.parts} role="radiogroup" aria-label="どの計算を見ますか">
      {PARTS.map((p) => {
        const on = p.key === value;
        return (
          <Pressable key={p.key} role="radio" aria-checked={on} onPress={() => onChange(p.key)} style={[styles.partBtn, on && styles.partOn]}>
            <ThemedText type="bold" style={{ color: on ? Colors.onEv : Colors.ink, textAlign: 'center' }}>
              {on ? '✓ ' : ''}
              {p.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** それぞれの数字の出どころ */
function tagsOf(s: UserSettings, ev: EvResult) {
  const t = s.trial ?? {};
  const p = ev.input.calc ?? DEFAULT_CALC;
  const d = DEFAULT_CALC;
  const changed = (a: number, b: number): Tag => (a !== b ? 'trial' : 'guide');
  return {
    gasPrice: (t.gasPrice != null ? 'trial' : s.gasPrice !== PARAMS.gasPrice ? 'input' : 'guide') as Tag,
    homePrice: (t.homePrice != null
      ? 'trial'
      : s.elecPlan === 'custom' && s.elecPrice != null
        ? 'input'
        : s.elecPlan !== MODEL.elec.defaultPlan
          ? 'input'
          : 'guide') as Tag,
    publicPrice: (t.publicPrice != null ? 'trial' : 'guide') as Tag,
    gasReal: changed(p.gasReal, d.gasReal),
    evA: changed(p.evA, d.evA),
    season: (m: number) => changed(p.season[m - 1], d.season[m - 1]),
    homeKw: changed(p.homeKw, d.homeKw),
    publicSoc: (p.publicFrom !== d.publicFrom || p.publicTo !== d.publicTo ? 'trial' : 'guide') as Tag,
  };
}

/** 印の説明 */
function Legend() {
  return (
    <View style={styles.legend}>
      {(['input', 'guide', 'record', 'maker', 'trial'] as Tag[]).map((t) => (
        <TagChip key={t} tag={t} />
      ))}
    </View>
  );
}

function TagChip({ tag }: { tag: Tag }) {
  const filled = tag === 'input' || tag === 'trial';
  return (
    <View style={[styles.chip, tag === 'input' && styles.chipInput, tag === 'trial' && styles.chipTrial]}>
      <ThemedText type="note" style={{ fontWeight: 700, color: filled && tag === 'input' ? Colors.onEv : Colors.navy }}>
        {TAG_LABEL[tag]}
      </ThemedText>
    </View>
  );
}

/** 計算の1つ：見出し・式（実際の数字）・使った数字と出どころ */
function Part({ title, lines, terms, note }: { title: string; lines: string[]; terms?: Term[]; note?: string }) {
  return (
    <View style={styles.part}>
      <ThemedText type="bold">{title}</ThemedText>
      <View style={styles.formula}>
        {lines.map((l, i) => (
          <ThemedText key={i}>{l}</ThemedText>
        ))}
      </View>
      {terms?.length ? (
        <View>
          {terms.map((t, i) => (
            <View key={i} style={styles.term}>
              <ThemedText type="bold" style={styles.termValue}>
                {t.value}
              </ThemedText>
              <View style={styles.termBody}>
                <TagChip tag={t.tag} />
                <ThemedText type="note" color="sub" style={{ flexShrink: 1 }}>
                  {t.what}
                </ThemedText>
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {note ? (
        <ThemedText type="note" color="sub">
          {note}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    parts: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.two,
    },
    partBtn: {
      flexGrow: 1,
      flexBasis: 100,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: Spacing.two,
      borderRadius: Radius.sm,
      borderWidth: 1,
      borderColor: Colors.line,
      backgroundColor: Colors.panel,
    },
    partOn: {
      backgroundColor: Colors.ev,
      borderColor: Colors.ev,
    },
    legend: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.one,
    },
    chip: {
      alignSelf: 'flex-start',
      paddingHorizontal: Spacing.two,
      paddingVertical: 2,
      borderRadius: Radius.sm,
      borderWidth: 1,
      borderColor: Colors.navy,
      backgroundColor: Colors.panel,
    },
    chipInput: {
      backgroundColor: Colors.navy,
    },
    chipTrial: {
      backgroundColor: Colors.evTint,
      borderStyle: 'dashed',
    },
    part: {
      gap: Spacing.two,
      paddingTop: Spacing.three,
      borderTopWidth: 1,
      borderColor: Colors.line,
    },
    formula: {
      backgroundColor: Colors.evTint,
      borderRadius: Radius.sm,
      padding: Spacing.three,
      gap: Spacing.one,
    },
    term: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: Spacing.two,
      paddingVertical: Spacing.one,
    },
    termValue: {
      minWidth: 88,
    },
    termBody: {
      flex: 1,
      gap: Spacing.half,
    },
    season: {
      borderWidth: 1,
      borderColor: Colors.line,
      borderRadius: Radius.md,
      padding: Spacing.three,
      gap: Spacing.one,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      minHeight: 44,
      borderBottomWidth: 1,
      borderColor: Colors.line,
    },
  }),
);
