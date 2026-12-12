import { router } from 'expo-router';
import { Alert, Platform, View } from 'react-native';

import { Button, Choice } from '@/components/button';
import { CityPicker } from '@/components/city-picker';
import { LinkRow } from '@/components/link-row';
import { PermissionRows } from '@/components/permission-rows';
import { Screen, Section } from '@/components/screen';
import { SettingsForm } from '@/components/settings-form';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { usePermissions } from '@/lib/use-permissions';
import type { CarType } from '@/recording/engine';
import { useRecording, useRecordingActions } from '@/recording/recording-context';

/**
 * 記録を止める・再開する（スマホの記録だけ）。止める前に確認を出す。
 * 止めても、それまでの記録は消さない。再開すると続きから記録する（止めていた日は日数に数えない）。
 */
function StopRecording() {
  const { mode, startedAt, stoppedAt } = useRecording();
  const actions = useRecordingActions();
  const canStop = mode === 'device' && startedAt != null && stoppedAt == null;
  const canResume = mode === 'device' && startedAt != null && stoppedAt != null;
  const stop = () => actions.stopDeviceRecording();
  const resume = () => actions.resumeDeviceRecording();
  const ask = () => {
    const title = '記録を止めますか？';
    const message = 'これまでの記録は残ります。もう一度始めると、続きから記録します。';
    if (Platform.OS === 'web') {
      if (window.confirm(`${title}\n${message}`)) void stop();
      return;
    }
    Alert.alert(title, message, [
      { text: 'やめる', style: 'cancel' },
      { text: '止める', style: 'destructive', onPress: () => void stop() },
    ]);
  };
  if (canStop) return <Button label="記録を止める" variant="secondary" onPress={ask} />;
  if (canResume)
    return (
      <View style={{ gap: Spacing.one }}>
        <Button label="記録を再開する" onPress={() => void resume()} />
        <ThemedText type="note" color="sub">
          それまでの記録は残ります。止めていた日は日数に数えません。
        </ThemedText>
      </View>
    );
  return null;
}

const CAR_TYPES: { value: CarType; title: string }[] = [
  { value: 'gas', title: 'ガソリン車' },
  { value: 'ownEv', title: 'EV' },
];

/** 設定：位置とお知らせの許可、車と住まい（初期設定と同じ内容） */
export default function SettingsScreen() {
  const { settings, carType, answers } = useRecording();
  const actions = useRecordingActions();
  const { location, notification } = usePermissions();
  // 代車・レンタカーのEV（前の版で選べた）は、ガソリン車と同じ扱いで出す
  const car: CarType = carType === 'ownEv' ? 'ownEv' : 'gas';

  return (
    <Screen title="設定" back>
      <Section title="位置情報とお知らせ" icon={{ sf: 'location', md: 'location_on' }}>
        <PermissionRows location={location} notification={notification} hideBody />
        <StopRecording />
      </Section>
      <Section title="どの車で記録しますか" icon={{ sf: 'car', md: 'directions_car' }}>
        <View style={{ gap: Spacing.two }} role="radiogroup" aria-label="どの車で記録しますか">
          {CAR_TYPES.map((c) => (
            <Choice key={c.value} title={c.title} selected={car === c.value} onPress={() => void actions.setCarType(c.value)} />
          ))}
        </View>
      </Section>
      <Section title="家の場所" icon={{ sf: 'house', md: 'home' }}>
        <ThemedText color="sub">
          {answers.homeConfirmed === true
            ? '家の場所は決まっています（固定）。'
            : answers.homeConfirmed === false
              ? '家の場所は「家はない」にしています。'
              : 'まだ決めていません（夜に長くいた場所を候補にしています）。'}
        </ThemedText>
        <Button label="地図で選ぶ" variant="secondary" onPress={() => router.push('/home-picker')} />
        {answers.homeConfirmed != null ? (
          <Button
            label="候補から選び直す"
            variant="secondary"
            onPress={() => {
              void actions.answerHome(null);
              router.navigate('/');
            }}
          />
        ) : null}
      </Section>
      <CityPicker value={settings.city} onChange={(city) => void actions.updateSettings({ city })} />
      <SettingsForm carType={car} value={settings} onChange={(p) => void actions.updateSettings(p)} />
      <Section title="このアプリについて" icon={{ sf: 'info.circle', md: 'info' }}>
        <LinkRow title="計算のしかた" description="式と前提の数値（試しに変えられる）" onPress={() => router.push('/calc')} />
        <LinkRow title="データについて" description="出典と確認日" onPress={() => router.push('/data-sources')} />
      </Section>
    </Screen>
  );
}
