import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { seasonCompare } from '@/analysis/analyze';
import { averageKmPerKwh, formatTimes, HOME_CHARGE_KW, HOME_MIN_PARK_MIN, PUBLIC_TARGET_SOC, SAFE_SOC, type EvResult } from '@/analysis/ev';
import { A, MODEL_VERSION } from '@/analysis/model';
import { Button } from '@/components/button';
import { LinkRow } from '@/components/link-row';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { MODEL } from '@/data/simulator';
import { formatDate, formatNumber, formatYen, roundYen } from '@/lib/format';
import { useAnalysis } from '@/recording/use-analysis';

const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString('ja-JP');
const n2 = (v: number) => (Math.round(v * 100) / 100).toLocaleString('ja-JP');
const n3 = (v: number) => v.toFixed(3);
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

const FE_SOURCE: Record<EvResult['gasFeSource'], string> = {
  real: 'ふだんの実燃費（入力）',
  catalog: 'カタログ燃費（入力）× 0.85',
  default: '比べる車のカタログ燃費 × 0.85',
};

/** 計算の詳細：その人の値を式に入れて見せる。下に「同じ走り方で季節を変える」 */
export default function CalcScreen() {
  const result = useAnalysis();
  const seasons = useMemo(() => (result ? seasonCompare(result.analysis, result.evInput) : []), [result]);
  if (!result) {
    return (
      <Screen title="計算の詳細" back>
        <ThemedText color="sub">まだ記録がありません。</ThemedText>
      </Screen>
    );
  }
  const a = result.analysis;
  const ev = a.ev;
  const input = result.evInput;
  const { cost, normal } = ev;
  const homeCharge = input.homeEnv !== 'none';
  const avg = averageKmPerKwh(ev.totalKm, normal.usedKwh);
  const last = a.days[a.days.length - 1];

  return (
    <Screen title="計算の詳細" lead="この画面の金額は、車両の価格や電気の基本料金を含まない、走った分の費用の試算です。" back>
      <Section title="計算した条件">
        <Row label="期間" value={a.days.length ? `${formatDate(a.days[0].dayStart)}〜${formatDate(last.dayStart)}` : '―'} sub={`数えた日 ${ev.days}日`} />
        <Row label="車で走った距離" value={`${n1(ev.totalKm)}km`} sub="車と判定した移動だけ" />
        <Row label="EV" value={ev.ev.name} sub={`WLTC ${ev.ev.whPerKm}Wh/km・一充電 ${ev.ev.rangeKm}km（Honda 公表値）`} />
        <Row label="比べる車" value={ev.gasName} sub={`カタログ燃費 ${ev.gasCatalogKmPerL}km/L`} />
      </Section>

      <Section title="ガソリン">
        <Row label="計算に使う燃費" value={`${n2(ev.gasKmPerL)}km/L`} sub={FE_SOURCE[ev.gasFeSource]} />
        <Formula>
          {`${n1(ev.totalKm)}km ÷ ${n2(ev.gasKmPerL)}km/L ＝ ${n2(cost.gasLiters)}L\n${n2(cost.gasLiters)}L × ${input.gasPrice}円/L ＝ ${formatNumber(Math.round(cost.gas))}円`}
        </Formula>
      </Section>

      <Section title="電気（走った月ごと）">
        <ThemedText color="sub">
          補正後の電力量（Wh/km）＝ カタログ {ev.ev.whPerKm}Wh/km ÷ その月の総合電費係数 F
        </ThemedText>
        {normal.months.length ? (
          normal.months.map((m) => (
            <Row
              key={`${m.ym}-${m.month}`}
              label={`${m.ym ? `${Math.floor(m.ym / 100)}年` : ''}${m.month}月`}
              value={`${n3(m.kwh)}kWh`}
              sub={`${n1(m.km)}km × ${n1(ev.ev.whPerKm / m.factor)}Wh/km（F ${pct(m.factor)}）`}
            />
          ))
        ) : (
          <ThemedText>記録なし</ThemedText>
        )}
        <Row label="合計" value={`${n3(normal.usedKwh)}kWh`} sub={avg != null ? `平均 ${n2(avg)}km/kWh（総距離 ÷ 総電力量）` : '記録なし'} />
      </Section>

      <Section title="電気代">
        <Formula>
          {homeCharge
            ? `家 ${n3(cost.homeKwh)}kWh × ${input.homePrice}円 ＝ ${formatNumber(Math.round(cost.evHome))}円\n外 ${n3(cost.publicKwh)}kWh × ${input.publicPrice}円 ＝ ${formatNumber(Math.round(cost.evPublic))}円`
            : `家で充電できないので、全部外で充電\n外 ${n3(cost.publicKwh)}kWh × ${input.publicPrice}円 ＝ ${formatNumber(Math.round(cost.evPublic))}円（家の分は0円）`}
        </Formula>
        <ThemedText type="note" color="sub">
          走った分の電力量を、外で補った割合（外で足した電池 ÷ 走って減った電池）で外と家に分けています。始めに入っていた電気を使った分も、あとで補う前提です。交流電力量消費率は充電のロスを含むので、ロスは足していません。
        </ThemedText>
      </Section>

      <Section title="差額">
        <Formula>
          {`ガソリン代 ${formatYen(cost.gas)} − 電気代 ${formatYen(cost.ev)} ＝ ${formatYen(roundYen(cost.gas) - roundYen(cost.ev))}`}
        </Formula>
        <ThemedText type="note" color="sub">
          計算は1円より細かく行い、画面では10円単位に丸めています。差額は丸めた2つの金額から出しています。
        </ThemedText>
      </Section>

      <Section title="電池の残りの仮定">
        <ThemedText type="note" color="sub">
          {`・推定航続距離 ＝ 一充電走行距離 ${ev.ev.rangeKm}km × その月の F。走って減る残り ＝ 距離 ÷ 推定航続距離 × 100（費用のための F を航続距離にも当てはめた仮説で、残りの実測値ではありません）\n・始めは100%。家に${HOME_MIN_PARK_MIN}分以上止めたら、${HOME_CHARGE_KW}kW（コンセント側）で100%まで充電。コンセント側の電力量は、0→100%に入る量（電費 × 一充電走行距離 ＝ ${n1((ev.ev.whPerKm * ev.ev.rangeKm) / 1000)}kWh）で割って電池の%にします\n・外出中に${SAFE_SOC}%まで減ったら、外で${PUBLIC_TARGET_SOC}%まで充電したことにします。必要な回数の推定で、その場所に充電器があるとは限りません`}
        </ThemedText>
      </Section>

      <Section title="同じ走り方で季節を変える">
        <ThemedText color="sub">
          同じ運転の順・距離・駐車時間・充電環境・始めの残り・料金のまま、全部の運転を代表月の係数で計算し直しました（季節の平均ではありません）。ガソリンの燃費は変えていません。
        </ThemedText>
        <SeasonCard title="記録した月（実際）" ev={ev} />
        {seasons.map((s) => (
          <SeasonCard key={s.month} title={s.label} ev={s.ev} />
        ))}
      </Section>

      <Section title="このモデルについて">
        <ThemedText type="note" color="sub">
          {`総合電費係数 F ＝ A（1/1.15 ≒ ${Math.round(A * 100)}%）× 月別係数 S。萌芽チームが研究を参考に作った実証用の推定モデルで、国や Honda が指定した係数・宇都宮での実測・車両の性能保証ではありません。モデル ${MODEL_VERSION}。料金は${MODEL.elec.refLabel}（${MODEL.elec.area}）。`}
        </ThemedText>
        <LinkRow title="データの出典" description="メーカー公表値・電力会社の料金・研究" onPress={() => router.push('/data-sources')} />
        <Button label="料金を変更する" variant="secondary" onPress={() => router.push('/prices')} />
      </Section>
    </Screen>
  );
}

function SeasonCard({ title, ev }: { title: string; ev: EvResult }) {
  const avg = averageKmPerKwh(ev.totalKm, ev.normal.usedKwh);
  const homeCharge = ev.input.homeEnv !== 'none';
  const diff = roundYen(ev.cost.gas) - roundYen(ev.cost.ev);
  const homeOnly = homeCharge && ev.normal.publicCharges === 0;
  return (
    <View style={styles.season}>
      <ThemedText type="bold">{title}</ThemedText>
      <Row label="電費" value={avg != null ? `${n2(avg)}km/kWh` : '算出できません'} />
      <Row label="電力量" value={`${n1(ev.normal.usedKwh)}kWh`} />
      <Row label="電気代" value={formatYen(ev.cost.ev)} />
      <Row label="ガソリン代との差" value={`${formatYen(Math.abs(diff))} ${diff >= 0 ? '安い' : '高い'}`} />
      <Row
        label="充電の回数"
        value={homeCharge ? `家 ${ev.normal.homeCharges}回・外 ${ev.normal.publicCharges}回` : `外 約${formatTimes(ev.publicCount)}`}
      />
      <Row label="最も減ったとき" value={Number.isFinite(ev.normal.minSoc) ? `${Math.round(ev.normal.minSoc)}%` : '算出できません'} />
      <Row label="家の充電だけで足りるか" value={!homeCharge ? '家で充電できない' : homeOnly ? '足りる' : '足りない'} />
    </View>
  );
}

function Row({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={styles.row}>
      <ThemedText style={styles.rowLabel}>{label}</ThemedText>
      <View style={styles.rowValue}>
        <ThemedText type="bold" style={styles.right}>
          {value}
        </ThemedText>
        {sub ? (
          <ThemedText type="note" color="sub" style={styles.right}>
            {sub}
          </ThemedText>
        ) : null}
      </View>
    </View>
  );
}

function Formula({ children }: { children: string }) {
  return (
    <View style={styles.formula}>
      <ThemedText>{children}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: Spacing.two,
    minHeight: 44,
    paddingVertical: Spacing.two,
    borderBottomWidth: 1,
    borderColor: Colors.line,
  },
  rowLabel: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 96,
  },
  rowValue: {
    flexShrink: 1,
    alignItems: 'flex-end',
    marginLeft: 'auto',
  },
  right: {
    textAlign: 'right',
  },
  formula: {
    backgroundColor: Colors.evTint,
    borderRadius: Radius.sm,
    padding: Spacing.three,
  },
  season: {
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radius.md,
    padding: Spacing.three,
    gap: Spacing.one,
  },
});
