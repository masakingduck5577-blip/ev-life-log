import { Tabs, TabList, TabTrigger, TabSlot, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, FontSize, MaxContentWidth, MinTouch, PreviewToolbarInset, Spacing, themed } from '@/constants/theme';
import { TABS } from '@/constants/tabs';

import { Icon } from './icon';
import { ThemedText } from './themed-text';

/** ブラウザ用のタブ。iPhone と同じく下に並べる。 */
export default function AppTabs() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      <TabList style={[styles.list, {
        paddingBottom: Math.max(PreviewToolbarInset, insets.bottom),
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }]}>
        {TABS.map((tab) => (
          <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
            <TabButton tab={tab}>{tab.label}</TabButton>
          </TabTrigger>
        ))}
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = TabTriggerSlotProps & { tab: (typeof TABS)[number] };

function TabButton({ children, isFocused, tab, ref: _ref, ...props }: TabButtonProps) {
  const color = isFocused ? Colors.ev : Colors.sub;
  return (
    <Pressable
      {...props}
      role="tab"
      aria-selected={isFocused}
      style={({ pressed }) => [
        styles.button,
        // 長いタブ名に必要な幅を先に確保し、残りを他のタブに分ける。
        { minWidth: Math.max(MinTouch, tab.label.length * FontSize.note + 6) },
        pressed && styles.pressed,
      ]}>
      <Icon sf={tab.sf} md={tab.md} size={23} color={color} />
      <ThemedText
        type="note"
        style={[styles.label, { color, fontWeight: isFocused ? 700 : 400 }]}
        numberOfLines={1}>
        {children}
      </ThemedText>
      <View style={[styles.indicator, isFocused && styles.indicatorOn]} />
    </Pressable>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: Colors.bg,
    },
    slot: {
      flex: 1,
    },
    list: {
      flexDirection: 'row',
      alignSelf: 'center',
      width: '100%',
      maxWidth: MaxContentWidth,
      backgroundColor: Colors.panel,
      borderTopWidth: 1,
      borderColor: Colors.line,
    },
    button: {
      flex: 1,
      minHeight: MinTouch + Spacing.three,
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.half,
      paddingTop: Spacing.one,
    },
    label: {
      fontSize: FontSize.note,
    },
    indicator: {
      height: 3,
      width: 32,
      borderRadius: 2,
      marginTop: Spacing.half,
    },
    indicatorOn: {
      backgroundColor: Colors.ev,
    },
    pressed: {
      opacity: 0.7,
    },
  }),
);
