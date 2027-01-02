import { router } from 'expo-router';
import { useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Colors, MinTouch, PreviewToolbarInset, Radius, Spacing, themed } from '@/constants/theme';
import { usePermissions } from '@/lib/use-permissions';

const IS_WEB = Platform.OS === 'web';
const webNote = 'Web版ではテストデータを使います';
const artwork = require('@/assets/images/choose-cards.png');

// 同じ原画から絵の部分だけを表示。背の低い画面では空と手前の余白を減らす。
const scenes = {
  drive: { full: [287, 777], short: [344, 762], wide: [349, 763] },
  sample: { full: [1003, 1405], short: [1030, 1370], wide: [1000, 1405] },
} as const;

type CardLayout = keyof typeof scenes.drive;

function Illustration({ scene, layout }: { scene: keyof typeof scenes; layout: CardLayout }) {
  const [top, bottom] = scenes[scene][layout];
  const height = bottom - top;
  const width = 830;
  return (
    <View aria-hidden pointerEvents="none" style={[styles.frame, { aspectRatio: width / height }]}>
      <Image
        accessible={false}
        source={artwork}
        fadeDuration={0}
        style={{
          position: 'absolute',
          width: `${(887 / width) * 100}%`,
          height: `${(1774 / height) * 100}%`,
          left: `${(-28 / width) * 100}%`,
          top: `${(-top / height) * 100}%`,
        }}
      />
    </View>
  );
}

/** 実測は位置とお知らせの許可を確認。テストデータでは許可を求めない。 */
export default function ChooseScreen() {
  const { location, notification, askAll } = usePermissions();
  const [asking, setAsking] = useState(false);
  const allowed = location === 'always' && notification === 'granted';
  const insets = useSafeAreaInsets();
  // Web の初回表示でも、ブラウザのバーや端末の向きで変わる実際の表示領域に合わせる。
  const [{ width, height }, setViewport] = useState({ width: 390, height: 844 });
  const bottom = Math.max(PreviewToolbarInset, insets.bottom);
  const usable = height - insets.top - bottom;
  const wide = width >= 600 && width > height * 1.25;
  const compact = wide || width < 350 || usable < Math.max(730, Math.min(width, 460) * 1.85);
  const layout: CardLayout = wide ? 'wide' : compact ? 'short' : 'full';
  const maxWidth = wide
    ? Math.min(860, Math.max(600, usable * 2))
    : Math.min(460, Math.max(320, usable * (compact ? 0.63 : 0.51)));

  const measure = async () => {
    setAsking(true);
    try {
      if (!IS_WEB && !allowed) await askAll();
    } finally {
      setAsking(false);
    }
    router.push('/onboarding/setup');
  };

  return (
    <ScrollView
      style={styles.screen}
      onLayout={({ nativeEvent: { layout: next } }) => {
        if (next.width > 0 && next.height > 0 && (next.width !== width || next.height !== height)) {
          setViewport({ width: next.width, height: next.height });
        }
      }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{
        alignItems: 'center',
        paddingTop: insets.top,
        paddingLeft: insets.left,
        paddingRight: insets.right,
        paddingBottom: bottom,
      }}>
      <View style={[styles.column, { maxWidth }, compact && styles.compact]}>
        <View style={(wide || usable < 590) && styles.headerRow}>
          <Pressable
            role="button"
            aria-label="戻る"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/onboarding'))}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
            <Icon sf="chevron.left" md="chevron_left" size={22} color={Colors.navy} />
            <ThemedText type="bold" color="navy" style={styles.backLabel}>戻る</ThemedText>
          </Pressable>
          <ThemedText type="title" color="navy" style={[styles.title, compact && styles.smallTitle]}>
            始め方を選ぶ
          </ThemedText>
        </View>
        <View style={[styles.options, compact && styles.tight, wide && styles.row]}>
          <Option
            scene="drive"
            layout={layout}
            title="実測する"
            body="あなたの運転を1週間記録します"
            disabled={asking}
            onPress={() => void measure()}
          />
          <Option
            scene="sample"
            layout={layout}
            title="テストデータで試す"
            body="架空の7日間で結果を確認できます"
            onPress={() => router.push({ pathname: '/onboarding/setup', params: { trial: '1' } })}
          />
        </View>
        <View style={styles.note}>
          <Icon sf="mappin.and.ellipse" md="location_on" size={21} color={Colors.navy} />
          <ThemedText type="bold" color="navy" style={[styles.noteText, compact && styles.smallNote]}>
            {IS_WEB ? webNote : '実測時は位置情報を「常に」に設定'}
          </ThemedText>
        </View>
      </View>
    </ScrollView>
  );
}

function Option({ scene, layout, title, body, disabled, onPress }: {
  scene: keyof typeof scenes;
  layout: CardLayout;
  title: string;
  body: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const compact = layout !== 'full';
  const main = scene === 'drive';
  const color = main ? 'onEv' : 'navy';
  return (
    <Pressable
      role="button"
      aria-label={`${title}。${body}${IS_WEB && main ? `。${webNote}` : ''}`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        layout === 'wide' && styles.half,
        main ? styles.main : styles.sub,
        (pressed || disabled) && styles.pressed,
      ]}>
      <Illustration scene={scene} layout={layout} />
      <View style={[styles.copy, compact && styles.smallCopy]}>
        <ThemedText type="bold" color={color} style={[styles.label, compact && styles.smallLabel]}>
          {title}
        </ThemedText>
        <ThemedText color={color} style={styles.body}>{body}</ThemedText>
      </View>
    </Pressable>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: Colors.panel },
    column: { width: '100%', paddingHorizontal: 12, paddingTop: 5, paddingBottom: 16, gap: Spacing.three },
    compact: { paddingTop: 0, paddingBottom: Spacing.one, gap: Spacing.two },
    back: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', minHeight: MinTouch, paddingRight: Spacing.three },
    backLabel: { fontSize: 18 },
    title: { marginLeft: Spacing.one, marginTop: Spacing.two, fontWeight: 800, fontSize: 38, lineHeight: 50 },
    smallTitle: { marginTop: 0, fontSize: 30, lineHeight: 39 },
    headerRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
    options: { gap: Spacing.three },
    tight: { gap: Spacing.two },
    row: { flexDirection: 'row' },
    half: { flex: 1 },
    card: { borderRadius: Radius.md, overflow: 'hidden' },
    main: { backgroundColor: Colors.navy },
    sub: { backgroundColor: Colors.panel, borderWidth: 1, borderColor: Colors.evLight },
    pressed: { opacity: 0.75 },
    frame: { width: '100%', overflow: 'hidden', backgroundColor: Colors.evTint },
    copy: { paddingHorizontal: Spacing.three, paddingVertical: 10, gap: 3 },
    smallCopy: { paddingHorizontal: 12, paddingVertical: 6, gap: 2 },
    label: { fontSize: 30, lineHeight: 38, fontWeight: 800 },
    smallLabel: { fontSize: 25, lineHeight: 32 },
    body: { fontWeight: 600, lineHeight: 22 },
    note: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.one },
    noteText: { flexShrink: 1, lineHeight: 24 },
    smallNote: { fontSize: 14, lineHeight: 22 },
  }),
);
