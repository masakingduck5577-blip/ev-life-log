// 887 × 1774 の原画上で、文字やボタンがない余白を境に区切る。
export const welcomeBands = {
  scene: [0, 996],
  heading: [996, 1240],
  description: [1240, 1390],
  privacy: [1456, 1527],
  start: [1564, 1706],
} as const;

export const ART_WIDTH = 887;
export const ART_HEIGHT = 1774;

/** 絵と文字を引き伸ばさず、上下の余白と空・路面で高さを合わせる。 */
export function welcomeLayout(width: number, height: number, top: number, insetBottom: number) {
  const { scene, heading, description, privacy, start } = welcomeBands;
  const scale = width / ART_WIDTH;
  const bottom = Math.max(insetBottom, (ART_HEIGHT - start[1]) * scale);
  const spare = height - bottom - start[1] * scale;
  const gap1 = (privacy[0] - description[1]) * scale;
  const gap2 = (start[0] - privacy[1]) * scale;

  // ロゴの上端は原画の137px、タイヤの下端は878px。切れる手前で止める。
  const sky = Math.max(0, 137 * scale - Math.max(12, top + 4));
  const road = (scene[1] - 895) * scale;
  const shrink = Math.max(0, scale - Math.max(316 / ART_WIDTH, scale * 0.86));
  const flexible = sky + road + gap1 + gap2 - 6 + (description[1] - heading[0]) * shrink;
  const compact = Math.max(0, Math.min(1, -spare / Math.max(1, flexible)));
  const extra = Math.max(0, spare);

  return {
    scale,
    cropTop: sky * compact,
    cropBottom: road * compact,
    textScale: scale - shrink * compact,
    beforePrivacy: gap1 * (1 - compact) + compact * 3 + extra * 0.45,
    beforeStart: gap2 * (1 - compact) + compact * 3 + extra * 0.25,
    bottom: bottom + extra * 0.30,
  };
}
