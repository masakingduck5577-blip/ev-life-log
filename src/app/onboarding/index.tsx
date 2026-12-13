import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';

import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { InfoBox } from '@/components/info-box';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Colors, Radius, Spacing, themed } from '@/constants/theme';
import { useRecording } from '@/recording/recording-context';

/** アプリの説明（要点だけ） */
const POINTS: { sf: SFSymbol; md: AndroidSymbol; text: string }[] = [
  { sf: 'car', md: 'directions_car', text: 'ふだんの運転を自動で記録' },
  { sf: 'bolt.car', md: 'electric_car', text: 'EVだったら：電池の残り・費用がわかる' },
  { sf: 'yensign.circle', md: 'currency_yen', text: 'EVに乗っている人：充電代がわかる' },
  { sf: 'lock', md: 'lock', text: '登録なし。位置はスマホの外に送らない' },
];

/** 使い方（3つの手順） */
const STEPS = ['「はじめる」から記録を始める', 'スマホを持って、いつも通り過ごす', '記録タブで結果を見る'];

/**
 * 1. スタート画面：アプリの説明 → 使い方。ボタンは「はじめる」だけ（いつも紺）。
 * 「はじめる」で、実測するか・テストデータで試すかを選ぶ画面へ（src/app/onboarding/choose.tsx）。
 */
export default function WelcomeScreen() {
  const { onboarded, startedAt, stoppedAt, mode } = useRecording();

  return (
    <Screen title="EVライフログ" footer={<Button label="はじめる" onPress={() => router.push('/onboarding/choose')} />}>
      {/* お試しデータのときは出さない（本当に記録していると思われないように） */}
      {onboarded && startedAt != null && mode === 'device' ? (
        stoppedAt == null ? (
          <InfoBox tone="ok" title="記録は続いています">
            「はじめる」→「実測する」で記録へ進めます。記録は消えません。
          </InfoBox>
        ) : (
          <InfoBox title="記録を止めています">「はじめる」→「実測する」で続きから記録します。記録は消えません。</InfoBox>
        )
      ) : null}

      <Section title="アプリの説明">
        <View style={{ gap: Spacing.two }}>
          {POINTS.map((p) => (
            <View key={p.text} style={styles.item}>
              <View style={styles.itemIcon}>
                <Icon sf={p.sf} md={p.md} size={20} color={Colors.navy} />
              </View>
              <ThemedText style={styles.itemText}>{p.text}</ThemedText>
            </View>
          ))}
        </View>
      </Section>

      <Section title="使い方">
        <View style={{ gap: Spacing.two }}>
          {STEPS.map((text, i) => (
            <View key={text} style={styles.item}>
              <View style={styles.stepNum}>
                <ThemedText type="bold" style={{ color: Colors.onEv }}>
                  {i + 1}
                </ThemedText>
              </View>
              <ThemedText style={styles.itemText}>{text}</ThemedText>
            </View>
          ))}
        </View>
      </Section>
    </Screen>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    item: {
      flexDirection: 'row',
      gap: Spacing.three,
      alignItems: 'center',
    },
    itemIcon: {
      width: 36,
      height: 36,
      borderRadius: Radius.sm,
      backgroundColor: Colors.evTint,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepNum: {
      width: 28,
      height: 28,
      borderRadius: 14,
      marginHorizontal: 4,
      backgroundColor: Colors.ev,
      alignItems: 'center',
      justifyContent: 'center',
    },
    itemText: {
      flex: 1,
    },
  }),
);
