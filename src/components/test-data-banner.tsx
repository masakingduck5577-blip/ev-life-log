import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, Spacing, themed } from '@/constants/theme';
import { useRecording } from '@/recording/recording-context';
import { getScenario } from '@/recording/scenarios';

import { Icon } from './icon';
import { ThemedText } from './themed-text';

/** テストデータのとき、画面の上に出す帯（テストの色：赤ピンクの地に白い文字。本当の記録と見分けやすくする） */
export function TestDataBanner() {
  const { mode, scenarioId, ready, entered } = useRecording();
  const insets = useSafeAreaInsets();
  // はじめの画面（紺）には出さない。「お試しで見る」から記録の画面に進んでから出す
  if (!ready || !entered || mode !== 'test') return null;

  return (
    <View role="status" style={[styles.bar, { paddingTop: insets.top + Spacing.one }]}>
      <Icon sf="flask" md="science" size={18} color={Colors.onEv} />
      <ThemedText type="note" style={styles.text}>
        テストデータを表示中（{scenarioId} {getScenario(scenarioId).title}）
      </ThemedText>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.one + 2,
      paddingBottom: Spacing.one,
      paddingHorizontal: Spacing.three,
      backgroundColor: Colors.ev,
    },
    text: {
      fontWeight: 700,
      color: Colors.onEv,
      flexShrink: 1,
    },
  }),
);
