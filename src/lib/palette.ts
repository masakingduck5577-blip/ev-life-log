/**
 * 記録の種類（本当の記録／テストデータ）と画面の色をそろえる。
 * 色は起動のときに決まるので、違っていたら覚えなおして、アプリを読み込み直す（スマホだけ。ブラウザはいつもテストの色）。
 */
import * as Updates from 'expo-updates';
import { DevSettings, Platform } from 'react-native';

import { TEST_PALETTE, writeTestPalette } from '@/constants/test-palette';

export function syncPalette(mode: 'device' | 'test') {
  if (Platform.OS === 'web') return;
  const want = mode === 'test';
  if (want === TEST_PALETTE) return;
  writeTestPalette(want);
  if (__DEV__) DevSettings.reload();
  else void Updates.reloadAsync().catch(() => undefined);
}
