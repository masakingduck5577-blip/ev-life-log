import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';

import { Button } from '@/components/button';
import { LinkRow } from '@/components/link-row';
import { Segmented } from '@/components/segmented';
import { Screen } from '@/components/screen';
import { SettingsForm } from '@/components/settings-form';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import type { CarType } from '@/recording/engine';
import { useRecording, useRecordingActions } from '@/recording/recording-context';

/** 乗っている車は2つから選ぶ（代車・レンタカーのEVは、あとで設定から選べる） */
const CAR_TYPES: { value: CarType; title: string }[] = [
  { value: 'gas', title: 'ガソリン車' },
  { value: 'ownEv', title: 'EV' },
];

/** 2. はじめの入力：乗っている車（ガソリン車／EV）・燃費・自宅の充電 → 記録を始める。文字は少なく */
export default function SetupScreen() {
  const { trial, edit } = useLocalSearchParams<{ trial?: string; edit?: string }>();
  const isTrial = trial === '1';
  // 記録タブの「設定を変える」「入力画面に戻る」から：記録はそのままで、入力だけ直す
  const isEdit = edit === '1';
  const { settings, carType: savedCar, startedAt, stoppedAt, mode, onboarded } = useRecording();
  const actions = useRecordingActions();
  // 選んでいなければ、今の設定の車の種類を出す
  const [picked, setCar] = useState<CarType | null>(null);
  const car: CarType = picked ?? (savedCar === 'ownEv' ? 'ownEv' : 'gas');
  const [busy, setBusy] = useState(false);
  // すでにスマホで記録している（ブラウザはテストデータを続ける）なら、記録を消さずに記録タブへ
  const continuing =
    savedCar != null && startedAt != null && stoppedAt == null && (Platform.OS === 'web' || mode === 'device');

  // はじめて入力するときは、自宅の充電を「できる」から始める
  useEffect(() => {
    if (!onboarded && !isEdit && settings.homeEnv !== 'have') void actions.updateSettings({ homeEnv: 'have' });
    // はじめに開いたときだけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      <View style={{ gap: Spacing.two }}>
        <ThemedText type="heading">乗っている車</ThemedText>
        <Segmented label="乗っている車" options={CAR_TYPES} value={car} onChange={setCar} />
      </View>

      <View style={{ marginTop: Spacing.two }}>
        <SettingsForm compact carType={car} value={settings} onChange={(p) => void actions.updateSettings(p)} />
      </View>

      {isEdit ? (
        <LinkRow
          title="くわしい設定"
          description="家の場所・EVの車種・電気料金・データについて"
          onPress={() => router.push('/settings')}
        />
      ) : null}
    </Screen>
  );
}
