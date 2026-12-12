/**
 * 相談メモの A4 の画像（スマホ）：画面に出さない部品を画像にし、本人が押したときだけ写真に保存・共有する。自動では送らない。
 */
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

/** A4 縦（794×1123 の比率）。画像は2倍の解像度で作る */
export const A4 = { width: 794, height: 1123, scale: 2 };

export const CAN_SHARE = true;

export async function captureA4(ref: RefObject<ComponentRef<typeof View> | null>): Promise<string> {
  if (!ref.current) throw new Error('no view');
  return captureRef(ref, { format: 'png', quality: 1, width: A4.width * A4.scale, height: A4.height * A4.scale, result: 'tmpfile' });
}

/** 写真に保存する（保存だけの許可を求める）。許可されなければ共有の画面を開く */
export async function saveA4(uri: string): Promise<string> {
  const perm = await requestPermissionsAsync(true);
  if (perm.granted) {
    await Asset.create(uri);
    return '写真に保存しました。';
  }
  await shareA4(uri);
  return '写真への保存が許可されていないので、共有の画面を開きました。「画像を保存」でも保存できます。';
}

/** 共有の画面を開く（送る先は本人が選ぶ） */
export async function shareA4(uri: string): Promise<void> {
  await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: '相談メモ' });
}
