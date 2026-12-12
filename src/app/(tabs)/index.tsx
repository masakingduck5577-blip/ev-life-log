import { router } from 'expo-router';
import { useRef } from 'react';

import { dayNeedsCheck } from '@/analysis/alive';
import { Button } from '@/components/button';
import { DayList } from '@/components/day-cards';
import { HomeQuestion } from '@/components/home-question';
import { RecordingBadge } from '@/components/recording-badge';
import { RingCard } from '@/components/ring-card';
import { ScenarioSelect } from '@/components/scenario-select';
import { InfoBox } from '@/components/info-box';
import {
  BatterySection,
  CalcLink,
  Co2Section,
  EvResultCard,
  MoreResultsSection,
  OwnCostSection,
} from '@/components/result-summary';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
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
  // 設定は、くわしい設定の画面で直す（戻ると記録タブ）
  const openSettings = () => router.push('/settings');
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
          <RingCard days={progress.days} km={a?.carKm ?? 0} trips={a?.carTripCount ?? 0} seenKey={seenKey} />
          {snapshot.error ? (
            <InfoBox tone="warn" title="うまく動いていません">
              {snapshot.error}
            </InfoBox>
          ) : null}

          <ScenarioSelect />

          {result && result.analysis.carTripCount > 0 ? (
            <>
              {ownEv ? <OwnCostSection result={result} /> : <EvResultCard result={result} />}
              <CalcLink />
            </>
          ) : (
            <InfoBox>車での移動が記録されると、ここに結果が出ます。</InfoBox>
          )}

          {cards.length ? (
            <Section title="毎日の記録" icon={{ sf: 'calendar', md: 'calendar_today' }}>
              <DayList days={cards} />
            </Section>
          ) : null}

          {/* 見本にない項目（あとで残すか決める） */}
          {result && result.analysis.carTripCount > 0 ? <BatterySection result={result} /> : null}

          {/* 本人に確かめること（結果に関わる） */}
          {a && answers.homeConfirmed == null ? <HomeQuestion candidates={a.homeCandidates} /> : null}
          {answers.homeConfirmed === false ? (
            <InfoBox tone="warn" title="家の場所が分からないので、家での充電を計算していません">
              <Button label="地図で選ぶ" variant="secondary" onPress={() => router.push('/home-picker')} />
              <Button label="候補から選び直す" variant="secondary" onPress={() => void actions.answerHome(null)} />
            </InfoBox>
          ) : null}

          {result && result.analysis.carTripCount > 0 ? (
            <>
              <Co2Section result={result} />
              <MoreResultsSection result={result} ownEv={ownEv} />
            </>
          ) : null}
        </>
      )}

      <Button label="設定を変える" variant="secondary" onPress={openSettings} />
      <Button label="データの出典を確認する" variant="secondary" onPress={() => router.push('/data-sources')} />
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
