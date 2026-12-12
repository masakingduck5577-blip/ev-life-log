import { Screen } from '@/components/screen';
import { PriceForm } from '@/components/settings-form';
import { ThemedText } from '@/components/themed-text';
import { useRecording, useRecordingActions } from '@/recording/recording-context';

/** 料金を変更する（結果の金額の近くから開く）。料金だけを変えても、電力量・電池の残り・回数は変わらない */
export default function PricesScreen() {
  const { settings } = useRecording();
  const actions = useRecordingActions();
  return (
    <Screen title="料金を変更する" lead="変えると、これまでの記録もその料金で計算し直します。" back>
      <PriceForm value={settings} onChange={(p) => void actions.updateSettings(p)} />
      <ThemedText type="note" color="sub">
        車両の価格や電気の基本料金は含まない、走った分の費用の試算です。
      </ThemedText>
    </Screen>
  );
}
