import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';

import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { InfoBox } from '@/components/info-box';
import { PermissionRows } from '@/components/permission-rows';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Colors, Radius, Spacing, themed } from '@/constants/theme';
import { usePermissions } from '@/lib/use-permissions';
import { useRecording } from '@/recording/recording-context';

const IS_WEB = Platform.OS === 'web';

/** アプリの説明（要点だけ） */
const POINTS: { sf: SFSymbol; md: AndroidSymbol; text: string }[] = [
  { sf: 'car', md: 'directions_car', text: 'ふだんの運転を自動で記録' },
  { sf: 'bolt.car', md: 'electric_car', text: 'EVだったら：電池の残り・費用がわかる' },
  { sf: 'yensign.circle', md: 'currency_yen', text: 'EVに乗っている人：充電代がわかる' },
  { sf: 'lock', md: 'lock', text: '登録なし。位置はスマホの外に送らない' },
];

/** 使い方（3つの手順） */
const STEPS = ['許可して「はじめる」', 'スマホを持って、いつも通り過ごす', '記録タブで結果を見る'];

/** 1. はじめに：アプリの説明 → 位置情報・お知らせの許可 → 使い方（どれも要点だけ） */
export default function WelcomeScreen() {
  const { onboarded, startedAt, stoppedAt } = useRecording();
  const { location, notification, askAll } = usePermissions();
  const [asking, setAsking] = useState(false);
  const allowed = location === 'always' && notification === 'granted';

  const ask = async () => {
    setAsking(true);
    try {
      await askAll();
    } finally {
      setAsking(false);
    }
  };

  // 「はじめる」：まだ許可していなければ、確認の画面を出してから入力へ
  const start = async () => {
    if (!IS_WEB && !allowed) await ask();
    router.push('/onboarding/setup');
  };

  return (
    <Screen
      title="EVライフログ"
      footer={
        <>
          <Button label="はじめる" disabled={asking} onPress={() => void start()} />
          <Button
            label="お試しで見る（架空の7日間）"
            variant="secondary"
            onPress={() => router.push({ pathname: '/onboarding/setup', params: { trial: '1' } })}
          />
        </>
      }>
      {onboarded && startedAt != null ? (
        stoppedAt == null ? (
          <InfoBox tone="ok" title="記録は続いています">
            「はじめる」から記録へ進めます。記録は消えません。
          </InfoBox>
        ) : (
          <InfoBox title="記録を止めています">「はじめる」で続きから記録します。記録は消えません。</InfoBox>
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

      <Section title="位置情報・お知らせの許可">
        {IS_WEB ? (
          <ThemedText type="note" color="sub">
            ブラウザではテストデータを使うので、許可はいりません。
          </ThemedText>
        ) : null}
        <PermissionRows location={location} notification={notification} />
        {!IS_WEB && !allowed ? <Button label="許可する" disabled={asking} onPress={() => void ask()} /> : null}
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
