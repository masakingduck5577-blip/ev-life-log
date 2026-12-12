import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { TestDataBanner } from '@/components/test-data-banner';
import { Colors, setTestPalette } from '@/constants/theme';
// スマホでは、位置のバックグラウンドのタスクをここで登録する（画面を作る前に必要）
import '@/location/source';
import { RecordingProvider, useRecording } from '@/recording/recording-context';

const navTheme = () => ({
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: Colors.ev,
    background: Colors.bg,
    card: Colors.panel,
    text: Colors.ink,
    border: Colors.line,
  },
});

export default function RootLayout() {
  return (
    <RecordingProvider>
      <Palette>
        <View style={styles.root}>
          <TestDataBanner />
          <BelowBanner>
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: Colors.bg },
                // ブラウザでは画面の切り替えにアニメーションを付けない（途中で止まって見えないことがあるため）
                animation: Platform.OS === 'web' ? 'none' : 'default',
              }}
            />
          </BelowBanner>
        </View>
      </Palette>
    </RecordingProvider>
  );
}

/**
 * 色の切り替え：はじめの画面は紺。「お試しで見る」から記録の画面へ進んだら赤ピンク、「はじめる」からは紺のまま。
 * 下の画面を描く前に色を決める（色は src/constants/theme.ts の Colors が、描くときに選ぶ）。
 */
function Palette({ children }: { children: ReactNode }) {
  // 描くたびに色を決め直すので、React Compiler の覚えておく仕組みを使わない
  'use no memo';
  const { mode, ready, entered } = useRecording();
  const test = ready && entered && mode === 'test';
  setTestPalette(test);
  return <ThemeProvider value={navTheme()}>{children}</ThemeProvider>;
}

/** 帯が上の余白（ノッチ）を使うので、その下の画面には上の余白を足さない */
function BelowBanner({ children }: { children: ReactNode }) {
  const { mode, ready, entered } = useRecording();
  const insets = useSafeAreaInsets();
  const bannerShown = ready && entered && mode === 'test';
  return (
    <View style={styles.content}>
      <SafeAreaInsetsContext.Provider value={bannerShown ? { ...insets, top: 0 } : insets}>
        {children}
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  content: {
    flex: 1,
  },
});
