import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';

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
  OwnCostSection,
} from '@/components/result-summary';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { formatChargeTime } from '@/lib/charge-gap';
import { jstDayNumber } from '@/lib/format';
import { getProgress, useNow, useRecording, useRecordingActions } from '@/recording/recording-context';
import { useAnalysis } from '@/recording/use-analysis';
import { RENTAL_URL } from '@/constants/links';

/**
 * 記録タブ：7日間のリング → 記録中（走った距離と運転の回数）→ 毎日の記録 → 結果（下へスクロールで見る）
 */
export default function RecordScreen() {
  const snapshot = useRecording();
  const actions = useRecordingActions();
  const now = useNow(snapshot.clock);
  const progress = getProgress(snapshot, now);
  const result = useAnalysis();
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
      // 家で充電できない人には電池を出さない
      minSoc: battery && Number.isFinite(battery.minSoc) && a?.ev.verdict.level !== 'noHome' ? Math.round(battery.minSoc) : null,
      shortKm: a?.ev.verdict.level !== 'noHome' ? (battery?.shortKm ?? 0) : 0,
      shortTime: battery?.shortKwh ? formatChargeTime(battery.shortKwh, result?.evInput.calc?.homeKw) : '',
      today: recording && jstDayNumber(d.dayStart) === jstDayNumber(now),
      needsCheck: dayNeedsCheck(d, answers),
    }));

  return (
    <Screen
      title="EVライフログ"
      tabs
      // スタート画面へ（色は紺に戻る。src/app/_layout.tsx の paletteFor）。実測とテストデータを選び直せる
      backLabel="スタート画面に戻る"
      onBack={() => router.dismissTo('/onboarding')}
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
          {/* 家で充電できない人には、電池のグラフを出さない */}
          {result && result.analysis.carTripCount > 0 && result.analysis.ev.verdict.level !== 'noHome' ? <BatterySection result={result} /> : null}

          {/* 本人に確かめること（結果に関わる） */}
          {a && answers.homeConfirmed == null ? <HomeQuestion candidates={a.homeCandidates} /> : null}
          {answers.homeConfirmed === false ? (
            <InfoBox tone="warn" title="家の場所が分からないので、家での充電を計算していません">
              <Button label="地図で選ぶ" variant="secondary" onPress={() => router.push('/home-picker')} />
              <Button label="候補から選び直す" variant="secondary" onPress={() => void actions.answerHome(null)} />
            </InfoBox>
          ) : null}

          {result && result.analysis.carTripCount > 0 && result.analysis.ev.verdict.level !== 'noHome' ? <Co2Section result={result} /> : null}

          {/* 結果を見たあと、チームのEVレンタカー（EVトライアル）で実際に乗ってみる。EVに乗っている人には出さない */}
          {result && result.analysis.carTripCount > 0 && !ownEv ? (
            <Section title="実際にEVに乗ってみる" icon={{ sf: 'car', md: 'directions_car' }}>
              <ThemedText color="sub">EVのレンタカーを予約して、ふだんの道を走ってみられます。</ThemedText>
              <Button label="EVのレンタカーを見る" onPress={() => void WebBrowser.openBrowserAsync(RENTAL_URL)} />
            </Section>
          ) : null}
        </>
      )}

      <Button label="設定を変える" variant="secondary" onPress={openSettings} />
      <Button label="データの出典を確認する" variant="secondary" onPress={() => router.push('/data-sources')} />
      {snapshot.mode === 'device' && progress.status === 'stopped' ? (
        <>
          <Button label="記録を再開する" onPress={() => void actions.resumeDeviceRecording()} />
          <ThemedText type="note" color="sub">
            それまでの記録は残ります。止めていた日は日数に数えません。
          </ThemedText>
        </>
      ) : null}
    </Screen>
  );
}
