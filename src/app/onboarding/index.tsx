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
import { Colors, Radius, Spacing } from '@/constants/theme';
import { usePermissions } from '@/lib/use-permissions';
import { useRecording } from '@/recording/recording-context';

const IS_WEB = Platform.OS === 'web';

const STEPS: { sf: SFSymbol; md: AndroidSymbol; text: string }[] = [
  { sf: 'iphone', md: 'smartphone', text: 'スマホを持って、いつも通り過ごすだけ' },
  { sf: 'car', md: 'directions_car', text: '車での移動だけを自動で記録' },
  { sf: 'chart.bar', md: 'bar_chart', text: 'EVだったら、電池の残りと費用がどうなるかを表示' },
];

/** 1. はじめに：許可（いちばん上）・アプリの短い説明 */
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
      title="EV Life Log"
      lead="あなたの毎日がEVだったらどうなるかを、あなたの数字で見せます。"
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
            「はじめる」から設定を確かめて、記録へ進めます。記録は消えません。
          </InfoBox>
        ) : (
          <InfoBox title="記録を止めています">
            「はじめる」で、続きから記録します。それまでの記録は消えません。
          </InfoBox>
        )
      ) : null}

      <Section title="使う機能の許可">
        {IS_WEB ? (
          <InfoBox title="ブラウザではテストデータを使います">許可はいりません。</InfoBox>
        ) : null}
        <PermissionRows location={location} notification={notification} />
        {!IS_WEB && !allowed ? <Button label="許可する" disabled={asking} onPress={() => void ask()} /> : null}
      </Section>

      <Section title="使い方">
        <View style={{ gap: Spacing.two }}>
          {STEPS.map((s) => (
            <View key={s.text} style={styles.step}>
              <View style={styles.stepIcon}>
                <Icon sf={s.sf} md={s.md} size={22} color={Colors.navy} />
              </View>
              <ThemedText style={styles.stepText}>{s.text}</ThemedText>
            </View>
          ))}
        </View>
        <ThemedText type="note" color="sub">
          登録はいりません。位置はスマホの中だけで計算し、外に送りません。
        </ThemedText>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  step: {
    flexDirection: 'row',
    gap: Spacing.three,
    alignItems: 'center',
  },
  stepIcon: {
    width: 40,
    height: 40,
    borderRadius: Radius.sm,
    backgroundColor: Colors.evTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    flex: 1,
  },
});
