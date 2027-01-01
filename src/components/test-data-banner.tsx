import { useGlobalSearchParams, usePathname } from 'expo-router';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, Spacing, themed } from '@/constants/theme';
import { useRecording } from '@/recording/recording-context';
import { getScenario } from '@/recording/scenarios';

import { Icon } from './icon';
import { ThemedText } from './themed-text';

/** 帯を出すか：テストデータのとき。はじめの画面と「あなたの車」（はじめての入力）には出さない */
export function useBannerShown(): boolean {
  const { mode, ready } = useRecording();
  const pathname = usePathname();
  const { edit } = useGlobalSearchParams<{ edit?: string }>();
  const onStart = pathname.startsWith('/onboarding') && edit !== '1';
  return ready && mode === 'test' && !onStart;
}

/** テストデータのとき、画面の上に出す帯（テストの色：赤ピンクの地に白い文字。本当の記録と見分けやすくする） */
export function TestDataBanner() {
  const { scenarioId } = useRecording();
  const shown = useBannerShown();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  if (!shown) return null;

  return (
    <View role="status" style={[styles.bar, { paddingTop: insets.top + Spacing.one }]}>
      <Icon sf="flask" md="science" size={18} color={Colors.onEv} />
      <ThemedText type="note" style={styles.text}>
        テストデータを表示中（{scenarioId}{width >= 500 ? ' ' + getScenario(scenarioId).title : ''}）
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
