import { router } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { InfoBox } from '@/components/info-box';
import { ThemedText } from '@/components/themed-text';
import { Colors, PreviewToolbarInset, Radius, Spacing } from '@/constants/theme';
import { ART_HEIGHT, ART_WIDTH, welcomeBands, welcomeLayout } from '@/lib/welcome-layout';
import { useRecording } from '@/recording/recording-context';

const artwork = require('@/assets/images/welcome-n-one.jpg');
const heading = 'あなたの1週間、\nEVで走れる？';
const description = 'ふだんの運転を自動で記録。\n電池の残りと充電代を試算します。';
const privacy = '位置情報はスマホの中だけに保存';

/** 原画の一部分を縦横同じ倍率で表示。見出しと説明は個別に読み上げる。 */
function Artwork({
  part, scale, label, cropTop = 0, cropBottom = 0,
}: {
  part: keyof typeof welcomeBands;
  scale: number;
  label?: string;
  cropTop?: number;
  cropBottom?: number;
}) {
  const [start, end] = welcomeBands[part];
  const height = (end - start) * scale - cropTop - cropBottom;
  return (
    <View
      accessible={!!label}
      accessibilityLabel={label}
      accessibilityRole={part === 'heading' ? 'header' : part === 'scene' ? 'image' : 'text'}
      aria-hidden={!label}
      pointerEvents="none"
      style={[styles.band, { height }]}>
      <Image
        source={artwork}
        accessible={false}
        aria-hidden
        fadeDuration={0}
        style={{
          width: ART_WIDTH * scale,
          height: ART_HEIGHT * scale,
          marginTop: -start * scale - cropTop,
        }}
      />
      {cropBottom > 0 && (
        <View style={[styles.fade, { height: Math.min(72 * scale, (end - 878) * scale - cropBottom) }]}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id="welcomeFade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={Colors.panel} stopOpacity={0} />
                <Stop offset="1" stopColor={Colors.panel} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#welcomeFade)" />
          </Svg>
        </View>
      )}
    </View>
  );
}

export default function WelcomeScreen() {
  const { onboarded, startedAt, stoppedAt, mode } = useRecording();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const [{ width, height }, setViewport] = useState({ width: 390, height: 780 });
  const landscape = height < 520 && width >= 560 && width > 1.22 * height;
  const bottom = Math.max(PreviewToolbarInset, insets.bottom + 6);
  const safeWidth = width - insets.left - insets.right;
  // スマホは画面の端まで。広いブラウザでも原画の縦長の構図を保つ。
  const column = landscape
    ? Math.min(safeWidth * 0.48, height * 0.96)
    : Math.min(safeWidth, Math.max(430, (height - bottom) / 1.86), 620);
  const layout = welcomeLayout(column, height, insets.top, bottom);
  const { scale, textScale } = layout;
  const largeText = fontScale > 1.05;
  const hasRecording = onboarded && startedAt != null && mode === 'device';

  return (
    <ScrollView
      nativeID="welcome-screen"
      style={styles.root}
      onLayout={({ nativeEvent: { layout: next } }) => {
        if (next.width > 0 && next.height > 0) {
          setViewport({ width: next.width, height: next.height });
        }
      }}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={[styles.scroll, landscape && styles.landscape]}>
      <View style={{ width: column, backgroundColor: Colors.panel }}>
        <Artwork
          part="scene"
          label="EVライフログ"
          scale={scale}
          cropTop={landscape ? 0 : layout.cropTop}
          cropBottom={landscape ? Math.max(0, welcomeBands.scene[1] * scale - height) : layout.cropBottom}
        />
      </View>
      <View style={{
        width: column,
        backgroundColor: Colors.panel,
        paddingTop: landscape ? insets.top : 0,
        paddingBottom: landscape ? bottom : layout.bottom,
      }}>
        {largeText ? (
          <View style={styles.readable}>
            <ThemedText type="title" color="navy" style={styles.center}>{heading}</ThemedText>
            <ThemedText color="navy" style={styles.center}>{description}</ThemedText>
          </View>
        ) : (
          <>
            <Artwork part="heading" scale={textScale} label={heading} />
            <Artwork part="description" scale={textScale} label={description} />
          </>
        )}
        {hasRecording && (
          <View style={styles.readable}>
            {stoppedAt == null ? (
              <InfoBox tone="ok" title="記録は続いています">
                「はじめる」→「実測する」で記録へ進めます。記録は消えません。
              </InfoBox>
            ) : (
              <InfoBox title="記録を止めています">「はじめる」→「実測する」で続きから記録します。記録は消えません。</InfoBox>
            )}
          </View>
        )}
        <View style={{ marginTop: landscape ? Spacing.two : layout.beforePrivacy }}>
          {largeText ? (
            <ThemedText type="note" color="navy" style={styles.center}>{privacy}</ThemedText>
          ) : (
            <Artwork part="privacy" scale={scale} label={privacy} />
          )}
        </View>
        <Pressable
          role="button"
          accessibilityLabel="はじめる"
          onPress={() => router.push('/onboarding/choose')}
          style={({ pressed }) => [
            styles.start,
            { marginTop: landscape ? Spacing.two : layout.beforeStart },
            largeText && styles.readableButton,
            pressed && styles.pressed,
          ]}>
          {largeText ? (
            <ThemedText type="bold" color="onEv" style={styles.center}>はじめる</ThemedText>
          ) : (
            <Artwork part="start" scale={scale} />
          )}
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  scroll: { flexGrow: 1, alignItems: 'center' },
  landscape: { flexDirection: 'row', justifyContent: 'center', backgroundColor: Colors.panel },
  band: { width: '100%', alignItems: 'center', overflow: 'hidden' },
  fade: { position: 'absolute', bottom: 0, width: '100%' },
  center: { textAlign: 'center' },
  readable: { padding: Spacing.three, gap: Spacing.two },
  start: { marginHorizontal: '3.5%', minHeight: 48, justifyContent: 'center' },
  readableButton: { padding: Spacing.two, backgroundColor: Colors.navy, borderRadius: Radius.md },
  pressed: { opacity: 0.78 },
});
