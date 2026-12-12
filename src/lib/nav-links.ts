/**
 * 充電施設から地図アプリの経路画面を開く（charger-pipeline の app/nav-links.js と同じ決まり）。
 * 目的地は座標ではなく「施設名 住所」で渡す。住所のないもの（OpenStreetMap のテスラ）だけ座標。
 */
import { Platform } from 'react-native';

export function buildNavUrls(navQuery: string) {
  const isCoord = /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(navQuery);
  const q = isCoord ? navQuery : encodeURIComponent(navQuery);
  return {
    google: `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`,
    apple: `https://maps.apple.com/directions?destination=${q}&mode=driving`, // iOS 18.4以降
    appleLegacy: `https://maps.apple.com/?daddr=${q}&dirflg=d`, // それより前のiOS向け
  };
}

/** 目的地の文字：決まっていればそれ、なければ「施設名 住所」、住所がなければ座標 */
export function navQueryOf(c: { name: string; lat: number; lng: number; nav?: string; address?: string }): string {
  if (c.nav) return c.nav;
  if (c.address && !c.address.includes('住所なし')) return `${c.name} ${c.address}`;
  return `${c.lat},${c.lng}`;
}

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
