import { router } from 'expo-router';

import { formatChargeGap } from '@/lib/charge-gap';
import { Button } from '@/components/button';
import { InfoBox } from '@/components/info-box';
import { StatRow, StatTile } from '@/components/link-row';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { NIGHT_PLAN_PRICE } from '@/analysis/analyze';
import { formatYen } from '@/lib/format';
import { useAnalysis } from '@/recording/use-analysis';

/** E3：あなたの充電代（EVに乗っている人）。家の充電だけで計算する（外での充電は計算に入れない） */
export default function ChargeCostScreen() {
  const result = useAnalysis();
  if (!result) {
    return (
      <Screen title="あなたの充電代" back>
        <ThemedText color="sub">まだ記録がありません。</ThemedText>
      </Screen>
    );
  }
  const { own, evInput } = result;
  const a = result.analysis;
  const short = a.ev.normal.shortKm;

  return (
    <Screen title="あなたの充電代" lead={`${a.ev.ev.name}で、記録した${a.ev.days}日間に${Math.round(a.carKm)}km走りました。`} back>
      <StatRow>
        <StatTile label={`${a.ev.days}日間（家の充電）`} value={formatYen(own.totalYen)} />
        <StatTile label="1kmあたり" value={`${own.perKmYen.toFixed(1)}円`} />
      </StatRow>
      <ThemedText type="note" color="sub">
        走った距離と電費から使った電気（約{own.homeKwh.toFixed(1)}kWh）を出し、家の電気（{evInput.homePrice}円/kWh）で計算しています。外での充電は入れていません。
      </ThemedText>
      {evInput.homeEnv === 'none' ? (
        <InfoBox tone="warn">家で充電できる環境があると、EVの結果を見られます。</InfoBox>
      ) : short > 0 ? (
        <InfoBox tone="warn">{`${formatChargeGap(a.ev.normal, evInput.calc?.homeKw)}。この分は充電代に含めていません。`}</InfoBox>
      ) : null}

      <Section title="ガソリン車だった場合と比べると">
        <StatRow>
          <StatTile label={`ガソリン車（${a.ev.days}日間）`} value={formatYen(own.gasYen)} note={a.ev.gasName} />
          <StatTile label={`あなたの充電代（${a.ev.days}日間）`} value={formatYen(own.totalYen)} />
        </StatRow>
      </Section>

      <Section title="もっと安くするなら">
        {own.nightPlanYen != null && own.nightPlanYen < own.totalYen ? (
          <ThemedText>
            ・夜間に充電する（{NIGHT_PLAN_PRICE}円/kWh の目安）と、{a.ev.days}日間で約{formatYen(own.totalYen - own.nightPlanYen)}安くなる見込みです。
          </ThemedText>
        ) : null}
        <Button label="ガソリン代・電気料金を変更する" variant="secondary" onPress={() => router.push('/prices')} />
      </Section>
    </Screen>
  );
}
