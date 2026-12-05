import { router } from 'expo-router';
import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { dayNeedsCheck } from '@/analysis/alive';
import { Button } from '@/components/button';
import { BigNumber, DayList } from '@/components/day-cards';
import { DayRing } from '@/components/day-ring';
import { HomeQuestion } from '@/components/home-question';
import { RecordingBadge } from '@/components/recording-badge';
import { InfoBox } from '@/components/info-box';
import {
  BatterySection,
  Co2Section,
  DifferenceSection,
  EvVerdictSection,
  MoreResultsSection,
  OwnCostSection,
} from '@/components/result-summary';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { jstDayNumber } from '@/lib/format';
import { getProgress, useNow, useRecording, useRecordingActions } from '@/recording/recording-context';
import { useAnalysis } from '@/recording/use-analysis';

/**
 * 記録タブ：7日間のリング → 記録中（走った距離と運転の回数）→ 毎日の記録 → 結果（下へスクロールで見る）
 */
export default function RecordScreen() {
  const snapshot = useRecording();
  const actions = useRecordingActions();
  const now = useNow(snapshot.clock);
  const progress = getProgress(snapshot, now);
  const result = useAnalysis();
  const openDevSettings = useHiddenTap(() => router.push('/dev'));
  const { answers, carType } = snapshot;
  const ownEv = carType === 'ownEv';
  const a = result?.analysis;
  const recording = progress.status === 'recording';
  const seenKey = snapshot.mode === 'test' ? `test-${snapshot.scenarioId}` : 'device';

  // 数えた日だけ並べる（古い日から。一覧では新しい日を上に出す）
  const cards = (a?.days ?? [])
    .map((d, i) => ({ d, battery: a?.ev.normal.days[i] }))
    .filter(({ d }) => d.counted)
    .map(({ d, battery }) => ({
      dayStart: d.dayStart,
      km: d.carKm,
      minSoc: battery && Number.isFinite(battery.minSoc) ? Math.round(battery.minSoc) : null,
      today: recording && jstDayNumber(d.dayStart) === jstDayNumber(now),
      needsCheck: dayNeedsCheck(d, answers),
    }));

  return (
    <Screen
      title="EVライフログ"
      tabs
      onTitlePress={openDevSettings}
      headerRight={snapshot.ready ? <RecordingBadge status={progress.status} /> : null}>
      {!snapshot.ready ? (
        <ThemedText color="sub">読み込んでいます</ThemedText>
      ) : progress.status === 'notStarted' ? (
        <Section title="記録中の状態">
          <ThemedText>まだ記録していません。</ThemedText>
        </Section>
      ) : (
        <>
          <View style={styles.panel}>
            <DayRing days={progress.days} seenKey={seenKey} />
          </View>

          <Section title={recording ? '記録中' : '記録を止めました'} icon={{ sf: 'record.circle', md: 'radio_button_checked' }}>
            <View style={styles.totals}>
              <BigNumber label="走った距離" value={String(Math.round(a?.carKm ?? 0))} unit="km" />
              <BigNumber label="運転の回数" value={String(a?.carTripCount ?? 0)} unit="回" />
            </View>
            {snapshot.error ? (
              <InfoBox tone="warn" title="うまく動いていません">
                {snapshot.error}
              </InfoBox>
            ) : null}
          </Section>

          {cards.length ? (
            <Section title="毎日の記録" icon={{ sf: 'calendar', md: 'calendar_today' }}>
              <DayList days={cards} />
            </Section>
          ) : null}

          {/* 結果（下へスクロールで見る） */}
          {result && result.analysis.carTripCount > 0 ? (
            <>
              {ownEv ? <OwnCostSection result={result} /> : <EvVerdictSection result={result} />}
              <BatterySection result={result} />
            </>
          ) : (
            <InfoBox>車での移動が記録されると、ここに結果が出ます。</InfoBox>
          )}

          {/* 本人に確かめること（結果に関わる） */}
          {a && answers.homeConfirmed == null ? <HomeQuestion candidates={a.homeCandidates} /> : null}
          {answers.homeConfirmed === false ? (
            <InfoBox tone="warn" title="家の場所が分からないので、家での充電を計算していません">
              <Button label="家の場所を選び直す" variant="secondary" onPress={() => void actions.answerHome(null)} />
            </InfoBox>
          ) : null}

          {result && result.analysis.carTripCount > 0 ? (
            <>
              {!ownEv ? <DifferenceSection result={result} /> : null}
              <Co2Section result={result} />
              <MoreResultsSection result={result} ownEv={ownEv} />
            </>
          ) : null}
        </>
      )}

      <Button label="設定を変える" variant="secondary" onPress={() => router.push('/settings')} />
      {snapshot.mode === 'device' && recording ? (
        <Button label="記録を止める" variant="secondary" onPress={() => void actions.stopDeviceRecording()} />
      ) : null}
      {snapshot.mode === 'device' && progress.status === 'stopped' ? (
        <>
          <Button label="記録を再開する" onPress={() => void actions.resumeDeviceRecording()} />
          <ThemedText type="note" color="sub">
            それまでの記録は残ります。止めていた日は日数に数えません。
          </ThemedText>
        </>
      ) : null}
      {__DEV__ ? <Button label="開発用の設定" variant="secondary" onPress={() => router.push('/dev')} /> : null}
    </Screen>
  );
}

/** 5回続けて押すと開く（最終報告会のデモ用のビルドで、開発用の設定を開くため） */
function useHiddenTap(onOpen: () => void) {
  const taps = useRef<number[]>([]);
  return () => {
    const t = Date.now();
    taps.current = [...taps.current.filter((x) => t - x < 3000), t];
    if (taps.current.length >= 5) {
      taps.current = [];
      onOpen();
    }
  };
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: Colors.panel,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
    padding: Spacing.four,
    alignItems: 'center',
  },
  totals: {
    flexDirection: 'row',
  },
});
