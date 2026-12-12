/**
 * 相談メモの A4 縦1枚（794×1123）。画面には出さず、画像にするときだけ描く。
 * 見出し（相談メモ・比べたEV・記録した期間・作成日）→ ①〜⑦を2列 → いちばん下に注意書き。
 */
import type { ComponentRef, Ref } from 'react';
import { StyleSheet, View } from 'react-native';

import { Colors, themed } from '@/constants/theme';
import { A4 } from '@/lib/a4-image';
import { estimateFits, fitMemo, periodText, slashDate, type MemoData, type MemoState } from '@/lib/memo-data';

import { A4_NOTE_BOX, AsksCard, CostCard, DailyChart, HomeChargeCard, NoteCardA4, UsedValuesCard } from './memo-parts';
import { RingCard } from './ring-card';
import { ThemedText } from './themed-text';

const PAD = 36;
const GAP = 12;
const CARD_PAD = 14;
const CONTENT_W = A4.width - PAD * 2;

export function MemoA4({ m, memo, ringDays, createdAt, ref }: { m: MemoData; memo: MemoState; ringDays: number; createdAt: number; ref?: Ref<ComponentRef<typeof View>> }) {
  // メモが枠に入らなければ、文字を小さくし（13px→11px）、それでも入らなければ切る
  const note = fitMemo(memo.note.trim() || '（なし）', estimateFits(A4_NOTE_BOX.width, A4_NOTE_BOX.height));
  return (
    <View ref={ref} collapsable={false} style={styles.page}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <ThemedText type="bold" style={{ color: Colors.ev, fontSize: 14, lineHeight: 20 }}>
            EVライフログ
          </ThemedText>
          <ThemedText style={styles.title} numberOfLines={2}>
            相談メモ　{m.evName.split('（')[0]}
            {m.ownEv ? '' : 'だったら'}
          </ThemedText>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <ThemedText color="sub" style={styles.meta}>
            記録した期間　{periodText(m, true)}
          </ThemedText>
          <ThemedText color="sub" style={styles.meta}>
            作成日　{slashDate(createdAt)}
          </ThemedText>
        </View>
      </View>
      <View style={styles.rule} />

      <View style={styles.row}>
        <RingCard days={ringDays} km={m.km} trips={m.trips} seenKey="memo" period={periodText(m)} still style={styles.half} />
        <View style={styles.half}>
          <CostCard m={m} a4 />
        </View>
      </View>
      <DailyChart daily={m.daily} a4 width={CONTENT_W - CARD_PAD * 2} battery={m.cost.show} />
      <View style={styles.row}>
        <View style={styles.half}>
          <HomeChargeCard m={m} a4 />
        </View>
        <View style={styles.half}>
          <AsksCard memo={memo} a4 />
        </View>
      </View>
      <View style={[styles.row, { flex: 1 }]}>
        <View style={styles.half}>
          <NoteCardA4 text={note.text} size={note.size} />
        </View>
        <View style={styles.half}>
          <UsedValuesCard m={m} a4 />
        </View>
      </View>

      <ThemedText color="sub" style={styles.foot}>
        燃料代は試算です（車両価格・設備の工事費・基本料金は含みません）。位置や通った道は含みません。　EVライフログ 試作版
      </ThemedText>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    page: {
      width: A4.width,
      height: A4.height,
      padding: PAD,
      paddingBottom: 24,
      gap: GAP,
      backgroundColor: '#FFFFFF',
      overflow: 'hidden',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 16,
    },
    title: {
      fontSize: 28,
      lineHeight: 38,
      fontWeight: 800,
      color: Colors.ink,
    },
    meta: {
      fontSize: 12,
      lineHeight: 20,
    },
    rule: {
      height: 3,
      marginTop: -4,
      backgroundColor: Colors.navy,
    },
    row: {
      flexDirection: 'row',
      gap: GAP,
    },
    half: {
      flex: 1,
      flexBasis: 0,
    },
    foot: {
      fontSize: 11,
      lineHeight: 16,
    },
  }),
);
