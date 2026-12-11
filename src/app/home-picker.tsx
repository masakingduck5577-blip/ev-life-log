import { router } from 'expo-router';
import { useState } from 'react';

import type { LatLng } from '@/analysis/geo';
import { Button } from '@/components/button';
import { RouteMap } from '@/components/route-map';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { useRecording, useRecordingActions } from '@/recording/recording-context';
import { useAnalysis } from '@/recording/use-analysis';

/** 家の場所を地図で選ぶ。地図を押した所を家にする（一度決めたら固定） */
export default function HomePickerScreen() {
  const { answers } = useRecording();
  const actions = useRecordingActions();
  const result = useAnalysis();
  const a = result?.analysis;
  // はじめは、今の家（決めてあれば）か、いちばんの候補
  const start = answers.homeAt ?? a?.home ?? (a?.homeCandidates[0] ? { lat: a.homeCandidates[0].lat, lng: a.homeCandidates[0].lng } : null);
  const [picked, setPicked] = useState<LatLng | null>(null);
  const spot = picked ?? start;

  const save = async () => {
    if (!spot) return;
    await actions.answerHome(true, spot);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <Screen title="家の場所を選ぶ" back footer={<Button label="ここを家にする" disabled={!spot} onPress={() => void save()} />}>
      <ThemedText color="sub">地図を押した所を家にします。</ThemedText>
      <RouteMap height={440} label="家の場所を選ぶ地図" fitKey="home-picker" pick={{ initial: start, onPick: setPicked }} />
    </Screen>
  );
}
