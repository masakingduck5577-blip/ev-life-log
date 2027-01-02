import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Image, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { InfoBox } from '@/components/info-box';
import { MemoA4 } from '@/components/memo-a4';
import { AsksCard, CostCard, DailyChart, HomeChargeCard, NoteCard, UsedValuesCard } from '@/components/memo-parts';
import { RingCard } from '@/components/ring-card';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Colors, MinTouch, PreviewToolbarInset, Radius, Spacing, themed } from '@/constants/theme';
import { A4, CAN_SHARE, captureA4, saveA4, shareA4 } from '@/lib/a4-image';
import { buildMemoData, periodText, type MemoState } from '@/lib/memo-data';
import { getProgress, useNow, useRecording } from '@/recording/recording-context';
import { useAnalysis } from '@/recording/use-analysis';
import { getStore } from '@/storage/store';

const MEMO_KEY = 'memo';

type Phase = { kind: 'idle' } | { kind: 'making' } | { kind: 'preview'; uri: string };

/**
 * 相談メモのタブ：記録の結果を1画面にまとめる（①計測 ②毎日の距離と電池 ③家での充電 ④燃料代 ⑤気になること ⑥メモ ⑦計算に使った値）。
 * 「共有」で A4 縦1枚の画像を作って見せ、もう一度「保存」を押したときだけ写真に保存する（自動では送らない）。
 */
export default function MemoScreen() {
  const snapshot = useRecording();
  const { carType, settings, mode, scenarioId } = snapshot;
  const now = useNow(snapshot.clock);
  const progress = getProgress(snapshot, now);
  const result = useAnalysis();
  const [memo, setMemo] = useState<MemoState>({ asks: {}, note: '' });
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [msg, setMsg] = useState<string | null>(null);
  const a4Ref = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    void getStore()
      .getSetting<MemoState>(MEMO_KEY)
      .then((m) => m && setMemo({ asks: m.asks ?? {}, note: m.note ?? '' }));
  }, []);
  const save = (next: MemoState) => {
    setMemo(next);
    void getStore().setSetting(MEMO_KEY, next);
  };

  const a = result?.analysis;
  const ownEv = carType === 'ownEv';
  const m = result && a && a.carTripCount > 0 ? buildMemoData({ analysis: a, settings, ownEv, own: ownEv ? result.own : null }) : null;
  const seenKey = mode === 'test' ? `test-${scenarioId}` : 'device';

  // 画像を作る：画面に出さない A4 を描いてから、少し待って画像にする
  const make = () => {
    if (!m) return;
    setMsg(null);
    setPhase({ kind: 'making' });
  };
  useEffect(() => {
    if (phase.kind !== 'making') return;
    let cancelled = false;
    const t = setTimeout(() => {
      void captureA4(a4Ref)
        .then((uri) => !cancelled && setPhase({ kind: 'preview', uri }))
        .catch(() => {
          if (cancelled) return;
          setPhase({ kind: 'idle' });
          setMsg('画像を作れませんでした。もう一度お試しください。');
        });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [phase.kind]);

  const onSave = async (uri: string) => {
    try {
      setMsg(await saveA4(uri));
    } catch {
      setMsg('保存できませんでした。');
    }
  };
  const onShare = async (uri: string) => {
    try {
      await shareA4(uri);
    } catch {
      setMsg('共有の画面を開けませんでした。');
    }
  };
  const close = () => {
    setMsg(null);
    setPhase({ kind: 'idle' });
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen
        title="相談メモ"
        tabs
        headerRight={
          m ? (
            <Pressable
              role="button"
              aria-label="結果を共有する"
              onPress={make}
              hitSlop={6}
              style={({ pressed }) => [styles.headBtn, pressed && { opacity: 0.7 }]}>
              <Icon sf="square.and.arrow.up" md="ios_share" size={20} color={Colors.ev} />
              <ThemedText type="bold" style={{ color: Colors.ev }}>
                共有
              </ThemedText>
            </Pressable>
          ) : null
        }>
        {!m ? (
          <InfoBox>記録が進むと、ここに結果がまとまります。</InfoBox>
        ) : (
          <>
            <RingCard days={progress.days} km={m.km} trips={m.trips} seenKey={seenKey} period={periodText(m)} />
            <DailyChart daily={m.daily} battery={m.cost.show} />
            <HomeChargeCard m={m} />
            <CostCard m={m} />
            <AsksCard memo={memo} onToggle={(id) => save({ ...memo, asks: { ...memo.asks, [id]: !memo.asks[id] } })} />
            <NoteCard note={memo.note} onChange={(note) => save({ ...memo, note })} />
            <UsedValuesCard m={m} />
            <Button
              label={phase.kind === 'making' ? '画像を作っています' : '結果を共有する'}
              disabled={phase.kind === 'making'}
              onPress={make}
            />
            <ThemedText type="note" color="sub" style={{ textAlign: 'center' }}>
              位置や通った道は、共有する画像に入りません
            </ThemedText>
            {msg && phase.kind !== 'preview' ? (
              <ThemedText type="note" role="status">
                {msg}
              </ThemedText>
            ) : null}
          </>
        )}
      </Screen>

      {/* 画像にするための A4（画面の外に置く。作るときだけ描く） */}
      {m && phase.kind === 'making' ? (
        <View pointerEvents="none" style={styles.offscreen} aria-hidden>
          <MemoA4 ref={a4Ref} m={m} memo={memo} ringDays={progress.days} createdAt={now} />
        </View>
      ) : null}

      {/* 作った画像を見せる。もう一度「保存」を押したときだけ保存する */}
      <Modal visible={phase.kind === 'preview'} animationType="slide" onRequestClose={close}>
        {phase.kind === 'preview' ? (
          <View style={styles.modal}>
            <View style={styles.modalHead}>
              <ThemedText type="heading">相談メモの画像（A4）</ThemedText>
              <Pressable role="button" aria-label="閉じる" onPress={close} hitSlop={6} style={styles.headBtn}>
                <Icon sf="xmark" md="close" size={22} color={Colors.ev} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.modalBody}>
              <Image source={{ uri: phase.uri }} style={styles.image} resizeMode="contain" accessibilityLabel="相談メモの画像" />
              <ThemedText type="note" color="sub">
                位置や通った道は、この画像に入っていません。
              </ThemedText>
            </ScrollView>
            <View style={styles.modalFoot}>
              {msg ? (
                <ThemedText type="note" role="status">
                  {msg}
                </ThemedText>
              ) : null}
              <Button label={Platform.OS === 'web' ? '保存（新しいタブで開く）' : '保存'} onPress={() => void onSave(phase.uri)} />
              {CAN_SHARE ? <Button label="共有" variant="secondary" onPress={() => void onShare(phase.uri)} /> : null}
              <Button label="閉じる" variant="secondary" onPress={close} />
            </View>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    headBtn: {
      minHeight: MinTouch,
      minWidth: MinTouch,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.one,
      paddingHorizontal: Spacing.two,
    },
    offscreen: Platform.select({
      // ブラウザ：画面の後ろに置く（html2canvas は重なりに関係なく、その部品だけを描く）
      web: { position: 'fixed' as 'absolute', left: 0, top: 0, zIndex: -1, width: A4.width, height: A4.height },
      default: { position: 'absolute', left: -A4.width * 3, top: 0, width: A4.width, height: A4.height },
    }),
    modal: {
      flex: 1,
      backgroundColor: Colors.bg,
      paddingTop: Platform.OS === 'ios' ? 56 : Spacing.three,
    },
    modalHead: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: Spacing.three,
    },
    modalBody: {
      padding: Spacing.three,
      gap: Spacing.two,
      alignItems: 'center',
    },
    image: {
      width: '100%',
      maxWidth: 560,
      aspectRatio: A4.width / A4.height,
      borderRadius: Radius.sm,
      borderWidth: 1,
      borderColor: Colors.line,
      backgroundColor: '#FFFFFF',
    },
    modalFoot: {
      gap: Spacing.two,
      padding: Spacing.three,
      paddingBottom: Math.max(PreviewToolbarInset, Spacing.five),
      borderTopWidth: 1,
      borderColor: Colors.line,
      backgroundColor: Colors.panel,
    },
  }),
);
