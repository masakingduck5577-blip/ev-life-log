import { Screen } from '@/components/screen';
import { PriceForm } from '@/components/settings-form';
import { useRecording, useRecordingActions } from '@/recording/recording-context';

/** ガソリン代・電気料金を変更する（結果のカードから開く）。自宅の電気料金の選択と、ガソリン代の入力だけ */
export default function PricesScreen() {
  const { settings } = useRecording();
  const actions = useRecordingActions();
  return (
    <Screen title="ガソリン代・電気料金" back>
      <PriceForm plain value={settings} onChange={(p) => void actions.updateSettings(p)} />
    </Screen>
  );
}
