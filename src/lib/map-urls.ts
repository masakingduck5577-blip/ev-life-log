/**
 * 地図アプリの URL（画面や端末に関係しない。テストから読める）。
 * 経路は charger-pipeline の app/nav-links.js と同じ決まり：目的地は座標ではなく「施設名 住所」。住所のないものだけ座標。
 */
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

/**
 * Apple マップで施設を開く URL（経路ではなく場所）。q に「施設名 住所」、位置が確かなときは ll に座標を入れて印を立てる。
 * 渡すのは施設の名前と位置だけ（今いる場所は入れない）。
 */
export function appleMapsPlaceUrl(c: { name: string; lat: number; lng: number; nav?: string; address?: string; precision?: string }): string {
  const q = encodeURIComponent(navQueryOf(c));
  const rough = c.precision?.includes('目安');
  return rough ? `https://maps.apple.com/?q=${q}` : `https://maps.apple.com/?q=${q}&ll=${c.lat},${c.lng}`;
}
