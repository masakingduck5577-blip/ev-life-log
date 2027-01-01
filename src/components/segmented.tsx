import { Pressable, StyleSheet, View } from 'react-native';

import { Colors, MinTouch, Radius, Spacing, themed } from '@/constants/theme';

import { Icon } from './icon';
import { ThemedText } from './themed-text';

/**
 * 横に並べて1つ選ぶボタン（はじめの入力など、短い言葉の選択肢）。
 * 選んだものは紺の地に白い文字とチェックの印（色だけで伝えない）。
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  vertical,
}: {
  label: string;
  /** 縦に並べる（言葉が長いとき） */
  vertical?: boolean;
  options: { value: T; title: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={vertical ? styles.column : styles.row} role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            role="radio"
            aria-checked={on}
            accessibilityState={{ checked: on }}
            onPress={() => onChange(o.value)}
            style={({ pressed }) => [styles.item, vertical && styles.itemVertical, on && styles.on, pressed && { opacity: 0.8 }]}>
            {on ? <Icon sf="checkmark" md="check" size={18} color={Colors.onEv} /> : null}
            <ThemedText type="bold" style={{ color: on ? Colors.onEv : Colors.ink, textAlign: 'center', flexShrink: 1 }}>
              {o.title}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: Spacing.two,
    },
    column: {
      gap: 6,
    },
    itemVertical: {
      flex: 0,
      minHeight: MinTouch,
      borderColor: Colors.evLight,
    },
    item: {
      flex: 1,
      minHeight: Math.max(MinTouch, 52),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.one,
      paddingHorizontal: Spacing.two,
      borderRadius: Radius.sm,
      borderWidth: 1.5,
      borderColor: Colors.line,
      backgroundColor: Colors.panel,
    },
    on: {
      backgroundColor: Colors.ev,
      borderColor: Colors.ev,
    },
  }),
);
