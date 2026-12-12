/**
 * 充電施設から地図アプリの経路画面を開く（charger-pipeline の app/nav-links.js と同じ決まり）。
 * 目的地は座標ではなく「施設名 住所」で渡す。住所のないもの（OpenStreetMap のテスラ）だけ座標。
 */
import { Platform } from 'react-native';

import type { buildNavUrls } from './map-urls';

export { appleMapsPlaceUrl, buildNavUrls, navQueryOf } from './map-urls';

const userAgent = () => (typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string' ? navigator.userAgent : '');

/** iPhone/iPad/Mac なら「マップ」のボタンも出す。ほかは Googleマップだけ */
export function showAppleMapsButton(): boolean {
  if (Platform.OS === 'ios') return true;
  if (Platform.OS === 'web') return /iPhone|iPad|Macintosh/.test(userAgent());
  return false;
}

/** iOS 18.4 より前は古い書き方の URL を使う（分からなければ新しい書き方） */
export function appleUrlFor(urls: ReturnType<typeof buildNavUrls>): string {
  let major = 0;
  let minor = 0;
  if (Platform.OS === 'ios') {
    const [a, b] = String(Platform.Version).split('.');
    major = Number(a);
    minor = Number(b ?? 0);
  } else {
    const m = userAgent().match(/OS (\d+)_(\d+)/);
    if (m) {
      major = Number(m[1]);
      minor = Number(m[2]);
    }
  }
  if (major && (major < 18 || (major === 18 && minor < 4))) return urls.appleLegacy;
  return urls.apple;
}

