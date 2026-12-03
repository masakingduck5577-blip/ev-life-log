import {
  BatterySection,
  Co2Section,
  DifferenceSection,
  EvVerdictSection,
  MoreResultsSection,
  OwnCostSection,
} from '@/components/result-summary';
import { InfoBox } from '@/components/info-box';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useRecording } from '@/recording/recording-context';
import { useAnalysis } from '@/recording/use-analysis';

/** 結果（記録タブの「結果を見る」から）：EVだったら → 電池の残り → 給油と出先の充電 → CO2 → ほかの結果 */
export default function ResultScreen() {
  const result = useAnalysis();
  const { carType } = useRecording();
  const ownEv = carType === 'ownEv';

  if (!result) {
    return (
      <Screen title="結果" back>
        <ThemedText color="sub">読み込んでいます</ThemedText>
      </Screen>
    );
  }
  if (result.analysis.carTripCount === 0) {
    return (
      <Screen title="結果" back>
        <InfoBox>車での移動が記録されると、ここに結果が出ます。</InfoBox>
      </Screen>
    );
  }
  return (
    <Screen title="結果" back>
      {ownEv ? <OwnCostSection result={result} /> : <EvVerdictSection result={result} />}
      <BatterySection result={result} />
      {!ownEv ? <DifferenceSection result={result} /> : null}
      <Co2Section result={result} />
      <MoreResultsSection result={result} ownEv={ownEv} />
    </Screen>
  );
}
