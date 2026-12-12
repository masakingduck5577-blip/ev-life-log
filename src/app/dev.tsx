import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Share, View } from 'react-native';

import { Button, Choice } from '@/components/button';
import { DayList } from '@/components/day-cards';
import { RingCard } from '@/components/ring-card';
import { InfoBox } from '@/components/info-box';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/theme';
import { formatDuration, formatKm, formatShortDate, formatTime } from '@/lib/format';
import { batteryLogCsv, clearBatteryLog, readBatteryLog, type BatteryLogRow } from '@/recording/battery-log';
import { useRecording, useRecordingActions } from '@/recording/recording-context';
import { SCENARIOS } from '@/recording/scenarios';
import { useAnalysis } from '@/recording/use-analysis';

const IS_WEB = Platform.OS === 'web';

/**
 * 開発用の設定。
 * 開発用ビルドでは記録タブのボタンから、デモ用のビルドでは「記録」の見出しを5回押すと開く。
 */
export default function DevSettingsScreen() {
  const { mode, scenarioId, answers, devTools } = useRecording();
  const actions = useRecordingActions();
  const result = useAnalysis();
  const trips = result?.analysis.trips ?? [];
  const excluded = trips.filter((t) => t.guess !== 'car');

  return (
    <Screen
      title="開発用の設定"
      lead="試すときと、最終報告会のデモのための設定です。"
      footer={<Button label="戻る" variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}>
      <Section title="位置の取り方">
        {IS_WEB ? (
          <InfoBox>ブラウザでは、いつもテストデータで表示します。</InfoBox>
        ) : (
          <View style={{ gap: Spacing.two }} role="radiogroup" aria-label="位置の取り方">
            <Choice
              title="スマホの位置で記録する"
              description="ふだんの使い方。画面を閉じていても記録します。"
              selected={mode === 'device'}
              onPress={() => void actions.setMode('device')}
            />
            <Choice
              title="テストデータで試す"
              description="宇都宮市周辺の架空の7日間を流します。早送りもできます。スマホの記録は消えません。"
              selected={mode === 'test'}
              onPress={() => void actions.setMode('test')}
            />
          </View>
        )}
      </Section>

      {!IS_WEB && !__DEV__ ? (
        <Section title="テスト操作の欄">
          <View style={{ gap: Spacing.two }} role="radiogroup" aria-label="テスト操作の欄">
            <Choice title="出さない（お店・一般の人向け）" selected={!devTools} onPress={() => void actions.setDevTools(false)} />
            <Choice title="出す（日付へ・早送り・結果へ）" selected={devTools} onPress={() => void actions.setDevTools(true)} />
          </View>
        </Section>
      ) : null}

      {mode === 'test' ? (
        <Section title="シナリオ">
          <View style={{ gap: Spacing.two }} role="radiogroup" aria-label="シナリオ">
            {SCENARIOS.map((s) => (
              <Choice
                key={s.id}
                title={`${s.id}：${s.title}`}
                description={s.description}
                selected={s.id === scenarioId}
                disabled={!s.available}
                badge={s.available ? undefined : '準備中'}
                onPress={() => void actions.setScenario(s.id)}
              />
            ))}
          </View>
        </Section>
      ) : null}

      {/* 動作確認（バスや電車に乗って確かめるとき用）：車ではないと判断した移動と、その理由 */}
      <Section title={`動作確認：車ではないと判断した移動（${excluded.length}件）`}>
        <ThemedText type="note" color="sub">
          見つけた移動 {trips.length}件のうち、車 {trips.length - excluded.length}件。
        </ThemedText>
        {excluded.map((t) => (
          <View key={t.id} style={{ gap: Spacing.half, paddingVertical: Spacing.two, borderBottomWidth: 1, borderColor: Colors.line }}>
            <ThemedText type="bold">
              {formatShortDate(t.start)} {formatTime(t.start)}〜{formatTime(t.end)}・{formatKm(t.distanceKm)}・最高 時速{Math.round(t.maxSpeedKmh)}km
            </ThemedText>
            <ThemedText>
              {t.reason ?? '（理由なし）'}
              {answers.trips?.[t.id] === 'car' ? '（本人が「車だった」に直した）' : ''}
            </ThemedText>
            {t.waitMin > 0 ? (
              <ThemedText type="note" color="sub">
                止まって待っていた時間 {formatDuration(t.waitMin)}
              </ThemedText>
            ) : null}
          </View>
        ))}
      </Section>

      {__DEV__ ? (
        <Section
          title="記録を書き出す"
          description="保存している位置の点と「記録が動いていた」印を JSON で共有します（開発用のビルドだけ）。新幹線や山手線に乗った本物の記録を、判定のテストデータにするためです。">
          <InfoBox tone="warn" title="位置がそのまま入っています">
            通った道と時刻が分かるので、チームの中だけで扱ってください。
          </InfoBox>
          <Button label="記録を書き出す" variant="secondary" onPress={() => void exportRecording(actions)} />
        </Section>
      ) : null}

      <Section title="見た目の確認：9日目のリングと、9日分の毎日の記録" description="テストデータは7日分なので、ここで見た目だけ確かめます。">
        <RingCard days={9} km={318} trips={23} seenKey="dev-preview" />
        <DayList
          days={Array.from({ length: 9 }, (_, i) => ({
            dayStart: Date.parse('2026-11-28T00:00:00+09:00') + i * 86400000,
            km: [12, 0, 17, 186, 8, 23, 0, 41, 186][i],
            minSoc: [92, 100, 90, 0, 95, 88, 100, 81, 20][i],
            shortKm: i === 3 ? 12 : 0,
            today: i === 8,
            needsCheck: i === 8 || i === 3,
          }))}
        />
      </Section>

      {!IS_WEB ? <BatteryLogSection /> : null}

      <Section title="はじめからやり直す" description="「はじめに」の画面に戻ります。今の記録は消えます。">
        <Button
          label="はじめの画面へ"
          variant="secondary"
          onPress={async () => {
            await actions.resetOnboarding();
            router.replace('/onboarding');
          }}
        />
      </Section>
    </Screen>
  );
}

/** 電池の残りの記録（1時間ごと）。直す前と後で、電池の減り方を比べるため */
function BatteryLogSection() {
  const [rows, setRows] = useState<BatteryLogRow[]>([]);
  useEffect(() => {
    void readBatteryLog().then(setRows);
  }, []);
  const csv = batteryLogCsv(rows);
  const recent = rows.slice(-24).reverse();
  return (
    <Section title={`電池の残りの記録（${rows.length}件）`} description="位置の取得が動いたときなどに、1時間ごとに残します。待機は、精度を下げて位置を取っている間です。">
      {recent.length === 0 ? (
        <ThemedText color="sub">まだ記録がありません。</ThemedText>
      ) : (
        <View style={{ gap: Spacing.one }}>
          {recent.map((r) => (
            <ThemedText key={r.t} type="note">
              {formatShortDate(r.t)} {formatTime(r.t)}　{Math.round(r.level * 100)}%　{r.mode === 'standby' ? '待機' : '移動中'}
              {r.charging ? '　充電中' : ''}
            </ThemedText>
          ))}
        </View>
      )}
      <Button label="書き出す（CSV）" variant="secondary" disabled={rows.length === 0} onPress={() => void Share.share({ title: '電池の残りの記録', message: csv })} />
      <Button
        label="記録を消す"
        variant="secondary"
        disabled={rows.length === 0}
        onPress={async () => {
          await clearBatteryLog();
          setRows([]);
        }}
      />
    </Section>
  );
}

/** 記録を JSON で共有する（スマホは共有の画面、ブラウザはファイルを保存） */
async function exportRecording(actions: ReturnType<typeof useRecordingActions>) {
  const json = await actions.exportRecording();
  const name = `evlifelog-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}.json`;
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
    return;
  }
  await Share.share({ title: name, message: json });
}
