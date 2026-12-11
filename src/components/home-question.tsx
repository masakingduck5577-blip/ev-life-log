import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { HomeCandidate } from '@/analysis/trips';
import { Spacing } from '@/constants/theme';
import { formatDuration } from '@/lib/format';
import { useRecordingActions } from '@/recording/recording-context';

import { Button, Choice } from './button';
import { RouteMap } from './route-map';
import { Section } from './screen';

/**
 * 「家はここですか？」。夜に長くいた場所を出し、ちがうときはほかの候補（夜以外に長く止まった場所も）から選べる。
 * どれでもないときは、家での充電を計算しない。
 */
export function HomeQuestion({ candidates }: { candidates: HomeCandidate[] }) {
  const actions = useRecordingActions();
  const [picking, setPicking] = useState(false);
  // 選んでいる候補。まだ選んでいなければ、2番目（1番目は「ちがう」と答えたので）
  const [picked, setSelected] = useState<number | null>(null);
  if (!candidates.length) return null;
  const selected = Math.min(picked ?? 1, candidates.length - 1);

  const choose = (i: number) => {
    const c = candidates[i];
    // 選んだ場所を家として固定する（あとで候補が入れ替わっても変わらない）
    void actions.answerHome(true, { lat: c.lat, lng: c.lng });
  };

  if (!picking) {
    const c = candidates[0];
    return (
      <Section
        title="家はここですか？"
        icon={{ sf: 'house', md: 'home' }}
        description="夜に長くいた場所を、家と考えました。家に止めていた時間で、家での充電を計算します。">
        <RouteMap
          height={180}
          label="家と考えた場所の地図"
          fitKey="home"
          markers={[{ id: 'home', kind: 'home', lat: c.lat, lng: c.lng, title: '家と考えた場所' }]}
        />
        <View style={styles.row2}>
          <View style={{ flex: 1 }}>
            <Button label="はい" onPress={() => choose(0)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="ちがう"
              variant="secondary"
              onPress={() => (candidates.length > 1 ? setPicking(true) : void actions.answerHome(false))}
            />
          </View>
        </View>
      </Section>
    );
  }

  return (
    <Section title="家はどこですか？" icon={{ sf: 'house', md: 'home' }} description="長くいた場所の候補です。選ぶと地図に出ます。">
      <RouteMap
        height={200}
        label="家の候補の地図"
        fitKey={`home-${selected}`}
        markers={candidates.map((c, i) => ({
          id: `home-${i}`,
          kind: i === selected ? 'home' : 'stop',
          lat: c.lat,
          lng: c.lng,
          title: `候補${i + 1}${i === selected ? '（選んでいる場所）' : ''}`,
        }))}
      />
      <View style={{ gap: Spacing.two }} role="radiogroup" aria-label="家の候補">
        {candidates.map((c, i) => (
          <Choice
            key={i}
            title={`候補${i + 1}`}
            description={c.nights ? `夜にいた日 ${c.nights}日` : `止まっていた時間 計${formatDuration(c.minutes ?? 0)}`}
            selected={i === selected}
            onPress={() => setSelected(i)}
          />
        ))}
      </View>
      <Button label={`候補${selected + 1}を家にする`} onPress={() => choose(selected)} />
      <Button label="地図で選ぶ" variant="secondary" onPress={() => router.push('/home-picker')} />
      <Button label="家はない（家での充電を計算しない）" variant="secondary" onPress={() => void actions.answerHome(false)} />
    </Section>
  );
}

const styles = StyleSheet.create({
  row2: {
    flexDirection: 'row',
    gap: Spacing.two,
  },
});
