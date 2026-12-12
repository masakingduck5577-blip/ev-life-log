import { View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useRecording, useRecordingActions } from '@/recording/recording-context';
import { SCENARIOS, type ScenarioId } from '@/recording/scenarios';

import { Select } from './select';
import { ThemedText } from './themed-text';

const OPTIONS = SCENARIOS.filter((s) => s.available).map((s) => ({ value: s.id, label: `${s.id} ${s.title}` }));

/** テストデータのシナリオを選ぶ（記録タブの結果のカードの上。テストデータのときだけ） */
export function ScenarioSelect() {
  const { mode, scenarioId, ready } = useRecording();
  const actions = useRecordingActions();
  if (!ready || mode !== 'test') return null;
  return (
    <View style={{ gap: Spacing.one }}>
      <Select<ScenarioId>
        label="テストデータの種類"
        value={scenarioId}
        options={OPTIONS}
        onChange={(id) => void actions.setScenario(id)}
      />
      <ThemedText type="note" color="sub">
        架空の7日間（今日から遡った日付で出しています）
      </ThemedText>
    </View>
  );
}
