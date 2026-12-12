import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Share, StyleSheet, TextInput, View } from 'react-native';

import { formatTimes } from '@/analysis/ev';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { InfoBox } from '@/components/info-box';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Colors, MinTouch, Radius, Spacing, themed } from '@/constants/theme';
import { formatDate, formatKm, formatMan, formatYen } from '@/lib/format';
import { buildShareText } from '@/lib/share-summary';
import { useRecording } from '@/recording/recording-context';
import { usingTrial } from '@/recording/settings';
import { useAnalysis } from '@/recording/use-analysis';
import { useSimulatorUrl } from '@/recording/use-simulator-url';
import { getStore } from '@/storage/store';

const ASKS = [
  { id: 'subsidy', label: '補助金の申請のしかた' },
  { id: 'charger', label: '自宅の充電設備（工事・費用）' },
  { id: 'trial', label: '試乗・EVレンタカーで試したい' },
  { id: 'tradein', label: '今の車の下取り' },
  { id: 'plan', label: '電気料金のプラン' },
  { id: 'winter', label: '冬の電池の減り方' },
];

type MemoState = { asks: Record<string, boolean>; note: string };
const MEMO_KEY = 'memo';
const HOME_LABEL = { have: 'できる（設備あり）', install: '設備を付ければできる', none: 'できない' } as const;

/** 相談メモのタブ：結果を1枚にまとめて、販売店で見せる */
export default function MemoScreen() {
  const result = useAnalysis();
  const { startedAt, carType, settings } = useRecording();
  const simUrl = useSimulatorUrl('cost');
  const [memo, setMemo] = useState<MemoState>({ asks: {}, note: '' });
  // 共有：まず見本を見せ、本人が押したときだけ共有の画面を開く（自動では送らない）
  const [preview, setPreview] = useState(false);
  const [shareMsg, setShareMsg] = useState<string | null>(null);

  useEffect(() => {
    void getStore()
      .getSetting<MemoState>(MEMO_KEY)
      .then((m) => m && setMemo(m));
  }, []);
  const save = (next: MemoState) => {
    setMemo(next);
    void getStore().setSetting(MEMO_KEY, next);
  };

  const a = result?.analysis;
  const ev = a?.ev;
  const ownEv = carType === 'ownEv';
  const shareText =
    result && a && a.carTripCount > 0
      ? buildShareText({
          analysis: a,
          evInput: result.evInput,
          ownEv,
          ownCostYen: ownEv ? result.own.totalYen : null,
          asks: ASKS.filter((q) => memo.asks[q.id]).map((q) => q.label),
          note: memo.note,
          trial: usingTrial(settings),
          appVersion: Constants.expoConfig?.version ?? '不明',
        })
      : null;
  const openShare = async () => {
    if (!shareText) return;
    setShareMsg(null);
    try {
      // ブラウザで共有の画面がないときは、文をコピーする
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && !navigator.share) {
        await navigator.clipboard.writeText(shareText);
        setShareMsg('このブラウザには共有の画面がないので、文をコピーしました。メールなどに貼り付けて送れます。');
        return;
      }
      await Share.share({ message: shareText, title: 'EVライフログ 結果のまとめ' });
    } catch {
      setShareMsg('共有の画面を開けませんでした。');
    }
  };

  return (
    <Screen title="相談メモ" tabs lead="記録の結果を1枚にまとめました。お店でスタッフに見せられます。">
      {!a || !ev || a.carTripCount === 0 ? (
        <InfoBox>記録が進むと、ここに結果がまとまります。</InfoBox>
      ) : (
        <View style={styles.sheet} nativeID="memo-sheet">
          <ThemedText type="heading" color="navy">
            EV相談メモ
          </ThemedText>
          <ThemedText type="note" color="sub">
            {startedAt != null ? `${formatDate(startedAt)}から${ev.days}日間の記録` : ''}・位置や通った道は入っていません
          </ThemedText>
          <Line label={ownEv ? '乗っているEV' : '検討中のEV'} value={ev.ev.name} />
          {!ownEv ? <Line label="判定" value={ev.verdict.text} strong /> : null}
          <Line label={`${ev.days}日間に走った距離`} value={`${formatKm(a.carKm)}（運転 ${a.carTripCount}回・1年で約${formatNumberKm(ev.yearKm)}）`} />
          <Line
            label="EVのバッテリー残量（最も減ったとき）"
            value={`${Math.round(ev.normal.minSoc)}%`}
          />
          <Line label="自宅で充電" value={HOME_LABEL[settings.homeEnv]} />
          {settings.homeEnv === 'none' ? (
            <Line label="外での充電" value={`${ev.days}日間で約${formatTimes(ev.publicCount)}`} />
          ) : null}
          {ownEv && result ? (
            <Line label="あなたの充電代" value={`${ev.days}日間で ${formatYen(result.own.totalYen)}（1kmあたり ${result.own.perKmYen.toFixed(1)}円）`} strong />
          ) : (
            <Line
              label={`燃料代（${ev.days}日間）`}
              value={`ガソリン ${formatYen(ev.cost.gas)} → 電気 ${formatYen(ev.cost.ev)}`}
              strong
            />
          )}
          {!ownEv ? (
            <Line label="国の補助金" value={`${formatMan(ev.ev.subsidy)}（2027年1月以降の登録は${formatMan(ev.ev.subsidy2027)}）`} />
          ) : null}

          <ThemedText type="bold" style={{ marginTop: Spacing.two }}>
            聞きたいこと
          </ThemedText>
          <View style={{ gap: Spacing.one }}>
            {ASKS.map((q) => {
              const on = !!memo.asks[q.id];
              return (
                <Pressable
                  key={q.id}
                  role="checkbox"
                  aria-checked={on}
                  onPress={() => save({ ...memo, asks: { ...memo.asks, [q.id]: !on } })}
                  style={[styles.ask, on && styles.askOn]}>
                  <View style={[styles.box, on && styles.boxOn]}>
                    {on ? <Icon sf="checkmark" md="check" size={16} color={Colors.onEv} /> : null}
                  </View>
                  <ThemedText>{q.label}</ThemedText>
                </Pressable>
              );
            })}
          </View>
          <TextInput
            value={memo.note}
            onChangeText={(note) => save({ ...memo, note })}
            placeholder="ほかに聞きたいこと・メモ"
            placeholderTextColor={Colors.sub}
            multiline
            aria-label="ほかに聞きたいこと・メモ"
            style={styles.note}
          />
        </View>
      )}

      <Section title="お店で見せる">
        {Platform.OS === 'web' ? (
          <Button label="印刷・PDFで保存" onPress={() => window.print()} />
        ) : null}
        <Button label="Web版シミュレーターで詳しく見る" variant="secondary" onPress={() => void Linking.openURL(simUrl)} />
        <Button label="計算のしかたを見る" variant="secondary" onPress={() => router.push('/calc')} />
      </Section>

      {shareText ? (
        <Section title="結果を共有する" icon={{ sf: 'square.and.arrow.up', md: 'share' }}>
          <ThemedText color="sub">メールやメッセージで、結果のまとめを送れます。送る前に中身を確かめられます。</ThemedText>
          {!preview ? (
            <Button label="結果を共有する" onPress={() => setPreview(true)} />
          ) : (
            <>
              <InfoBox title="位置や通った道は含まれません">
                送るのは、下の文だけです（集計した数字と、聞きたいこと・メモ）。
              </InfoBox>
              <ThemedText type="bold">送る内容の見本</ThemedText>
              <View style={styles.preview}>
                <ThemedText type="note" selectable>
                  {shareText}
                </ThemedText>
              </View>
              <ThemedText type="note" color="sub">
                最後の「#EVLL」の行は、集計に使う1行です。
              </ThemedText>
              <Button label="共有の画面を開く" onPress={() => void openShare()} />
              <Button label="やめる" variant="secondary" onPress={() => setPreview(false)} />
              {shareMsg ? (
                <ThemedText type="note" role="status">
                  {shareMsg}
                </ThemedText>
              ) : null}
            </>
          )}
        </Section>
      ) : null}
    </Screen>
  );
}

const formatNumberKm = (km: number) => `${(Math.round(km / 100) * 100).toLocaleString('ja-JP')}km`;

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.line}>
      <ThemedText type="note" color="sub">
        {label}
      </ThemedText>
      <ThemedText type={strong ? 'bold' : 'default'}>{value}</ThemedText>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    sheet: {
      backgroundColor: Colors.panel,
      borderWidth: 1,
      borderColor: Colors.line,
      borderRadius: Radius.md,
      padding: Spacing.three,
      gap: Spacing.two,
    },
    line: {
      gap: Spacing.half,
      paddingBottom: Spacing.two,
      borderBottomWidth: 1,
      borderColor: Colors.line,
    },
    ask: {
      minHeight: MinTouch,
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      paddingHorizontal: Spacing.two,
      borderRadius: Radius.sm,
    },
    askOn: {
      backgroundColor: Colors.evTint,
    },
    box: {
      width: 22,
      height: 22,
      borderRadius: 4,
      borderWidth: 2,
      borderColor: Colors.sub,
      alignItems: 'center',
      justifyContent: 'center',
    },
    boxOn: {
      backgroundColor: Colors.ev,
      borderColor: Colors.ev,
    },
    preview: {
      borderWidth: 1,
      borderColor: Colors.line,
      borderRadius: Radius.sm,
      padding: Spacing.three,
      backgroundColor: Colors.bg,
    },
    note: {
      minHeight: 88,
      borderWidth: 1,
      borderColor: Colors.line,
      borderRadius: Radius.sm,
      padding: Spacing.three,
      fontSize: 16,
      color: Colors.ink,
      textAlignVertical: 'top',
    },
  }),
);
