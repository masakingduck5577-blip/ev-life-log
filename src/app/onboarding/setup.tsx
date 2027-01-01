import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { LinkRow } from '@/components/link-row';
import { Segmented } from '@/components/segmented';
import { Screen } from '@/components/screen';
import { SettingsForm } from '@/components/settings-form';
import { ThemedText } from '@/components/themed-text';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { DEFAULT_EV, EVS } from '@/data/simulator';
import type { CarType } from '@/recording/engine';
import { useRecording, useRecordingActions } from '@/recording/recording-context';
import { CAR_TYPES, initialSetupCar } from '@/recording/settings';

// 2行×2列の原画を端末内で切り替え、選択のたびに写真を取りに行かない。
const artwork = require('@/assets/images/ev-models.png');
const tiles: Record<string, readonly [number, number]> = {
  'n-one-e': [0, 0],
  'super-one': [1, 0],
  insight: [0, 1],
  'n-van-e': [1, 1],
};

function VehicleArt({ evKey }: { evKey: string }) {
  const tile = tiles[evKey];
  if (!tile) return null;
  const [column, row] = tile;
  return (
    <View style={styles.art} pointerEvents="none" accessible accessibilityRole="image" accessibilityLabel={EVS[evKey].name}>
      <Image
        source={artwork}
        accessible={false}
        fadeDuration={0}
        style={[styles.sheet, { left: column ? '-100%' : 0, top: row ? '-100%' : 0 }]}
      />
    </View>
  );
}

export default function SetupScreen() {
  const { trial, edit } = useLocalSearchParams<{ trial?: string; edit?: string }>();
  const isTrial = trial === '1';
  // 記録タブの「設定を変える」「入力画面に戻る」から：記録はそのままで、入力だけ直す
  const isEdit = edit === '1';
  const { settings, carType: savedCar, startedAt, stoppedAt, mode } = useRecording();
  const evKey = Object.hasOwn(EVS, settings.evKey) ? settings.evKey : DEFAULT_EV;
  const actions = useRecordingActions();
  const [picked, setCar] = useState<CarType | null>(null);
  const car = picked ?? initialSetupCar(savedCar, { isEdit, isTrial, mode, startedAt });
  const [busy, setBusy] = useState(false);
  // すでにスマホで記録している（ブラウザはテストデータを続ける）なら、記録を消さずに記録タブへ
  const continuing =
    savedCar != null && startedAt != null && stoppedAt == null && (Platform.OS === 'web' || mode === 'device');

  const save = async () => {
    await actions.setCarType(car);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const start = async () => {
    setBusy(true);
    try {
      // 「お試しで見る」から来たときはテストデータ、「はじめる」からはスマホの記録（ブラウザは常にテストデータ）
      await actions.setMode(isTrial ? 'test' : 'device');
      await actions.completeOnboarding(car);
      // スマホの本番用のアプリでお試しするときは、7日間の終わりまで進めて、すぐ結果を見せる
      if (isTrial && !__DEV__ && Platform.OS !== 'web') await actions.jumpToEnd();
      router.replace('/');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      title="あなたの車"
      headerArt={<VehicleArt evKey={evKey} />}
      back
      footer={
        isEdit ? (
          <Button label="記録へ戻る" onPress={() => void save()} />
        ) : (
          <Button
            label={isTrial ? 'お試しで見る' : continuing ? '記録へ' : '記録を始める'}
            disabled={busy}
            onPress={() => void start()}
          />
        )
      }>
      <SettingsForm
        compact
        carType={car}
        value={evKey === settings.evKey ? settings : { ...settings, evKey }}
        onChange={(p) => void actions.updateSettings(p)}
        currentCarField={
          <View style={styles.carGroup}>
            <ThemedText type="bold" color="navy">乗っている車</ThemedText>
            <Segmented vertical label="乗っている車" options={CAR_TYPES} value={car} onChange={setCar} />
          </View>
        }
      />

      {!isEdit ? (
        <View style={styles.notice}>
          <View style={styles.noticeHeader}>
            <View aria-hidden style={styles.badge}>
              <ThemedText type="bold" color="panel" style={styles.badgeText}>!</ThemedText>
            </View>
            <ThemedText type="heading" color="warn">記録中のご注意</ThemedText>
          </View>
          <ThemedText style={styles.noticeText}>
            アプリを上にスワイプして終了すると、<ThemedText type="bold" style={styles.noticeText}>記録が止まることがあります。</ThemedText>
          </ThemedText>
          <ThemedText style={styles.noticeText}>
            位置情報は「常に」に設定してください。
          </ThemedText>
        </View>
      ) : null}

      {isEdit ? (
        <LinkRow
          title="くわしい設定"
          description="家の場所・EVの車種・電気料金"
          onPress={() => router.push('/settings')}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  art: {
    width: '47%',
    maxWidth: 200,
    flexShrink: 1,
    marginLeft: 'auto',
    aspectRatio: 1.5,
    overflow: 'hidden',
  },
  sheet: { position: 'absolute', width: '200%', height: '200%' },
  carGroup: { gap: Spacing.one },
  notice: {
    padding: 12,
    gap: Spacing.half,
    borderRadius: Radius.md,
    backgroundColor: Colors.warnTint,
  },
  noticeText: { lineHeight: 22 },
  noticeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginBottom: Spacing.one,
  },
  badge: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: Colors.warn,
  },
  badgeText: { lineHeight: 22 },
});
