import { StyleSheet, View } from 'react-native';

import type { Trip } from '@/analysis/trips';
import { Colors, Radius, Spacing, themed } from '@/constants/theme';

import { Button } from './button';
import { Icon } from './icon';
import { ThemedText } from './themed-text';

type Props = {
  trip: Trip;
  /** 本人が「車だった」に直したか */
  corrected: boolean;
  onChange: (value: 'car' | 'transit' | null) => void;
};

/**
 * 車ではないと判断した移動（電車・自転車など）。判断した理由を出し（電車は出さない）、本人が「車だった」に直せる。
 * 「車ではない（このまま）」で確かめたら、この説明は出さない（src/app/day.tsx）。
 * 聞く画面（確かめてほしい移動）には出さない。
 */
export function TripOverride({ trip: t, corrected, onChange }: Props) {
  return (
    <View style={styles.box}>
      <View style={styles.head}>
        <Icon sf="info.circle" md="info" size={20} color={Colors.navy} />
        <ThemedText style={{ flex: 1 }}>
          {corrected ? '「車だった」に直しました。計算に入れています。' : t.guess === 'train' ? '計算に入れていません。' : `${t.reason ?? '車ではないと判断しました'}。計算に入れていません。`}
        </ThemedText>
      </View>
      {corrected ? (
        <Button label="元に戻す" variant="secondary" onPress={() => onChange(null)} />
      ) : (
        <>
          <Button label="車ではない（このまま）" variant="secondary" onPress={() => onChange('transit')} />
          <Button label="車だった（計算に入れる）" variant="secondary" onPress={() => onChange('car')} />
        </>
      )}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    box: {
      gap: Spacing.two,
      padding: Spacing.three,
      borderRadius: Radius.md,
      backgroundColor: Colors.evTint,
    },
    head: {
      flexDirection: 'row',
      gap: Spacing.two,
      alignItems: 'flex-start',
    },
  }),
);
