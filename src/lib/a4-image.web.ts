/**
 * 相談メモの A4 の画像（ブラウザ）：画面に出さない部品を画像にし、新しいタブで開く（画像として保存・印刷できる）。
 */
import renderCanvas from 'html2canvas-pro';
import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';

export const A4 = { width: 794, height: 1123, scale: 2 };

/** ブラウザでは共有の画面を使わない（新しいタブで保存・印刷する） */
export const CAN_SHARE = false;

export async function captureA4(ref: RefObject<ComponentRef<typeof View> | null>): Promise<string> {
  const el = ref.current as unknown as HTMLElement | null;
  if (!el) throw new Error('no view');
  const canvas = await renderCanvas(el, { scale: A4.scale, backgroundColor: '#FFFFFF', useCORS: true, width: A4.width, height: A4.height, foreignObjectRendering: true });
  return canvas.toDataURL('image/png');
}

/** 新しいタブで A4 の画像を開く（長押し・右クリックで保存、または印刷） */
export async function saveA4(uri: string): Promise<string> {
  const w = window.open('', '_blank');
  if (!w) return '新しいタブを開けませんでした。ポップアップを許可してください。';
  w.document.title = '相談メモ（EVライフログ）';
  w.document.body.innerHTML = `
    <style>
      body{margin:0;background:#F2F5F9;font-family:sans-serif;color:#0F1726}
      .bar{display:flex;gap:12px;align-items:center;justify-content:center;padding:12px;flex-wrap:wrap}
      .bar button,.bar a{min-height:44px;padding:0 20px;border-radius:10px;border:0;background:#0A2540;color:#fff;font-size:16px;font-weight:700;display:inline-flex;align-items:center;text-decoration:none;cursor:pointer}
      .bar p{margin:0;font-size:14px;color:#5B6370;width:100%;text-align:center}
      img{display:block;margin:0 auto 24px;width:min(794px,100%);height:auto;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.15)}
      @page{size:A4 portrait;margin:0}
      @media print{.bar{display:none}body{background:#fff}img{width:100%;margin:0;box-shadow:none}}
    </style>
    <div class="bar">
      <a download="相談メモ.png" href="${uri}">画像を保存</a>
      <button onclick="window.print()">印刷する</button>
      <p>位置や通った道は、この画像に入っていません。</p>
    </div>
    <img alt="相談メモ（A4）" src="${uri}">`;
  return '新しいタブで開きました。画像として保存するか、印刷できます。';
}

export async function shareA4(): Promise<void> {}
