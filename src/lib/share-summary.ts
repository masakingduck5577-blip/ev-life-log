/**
 * 相談メモの「結果を共有する」で送る文。集計だけを入れる（位置・通った道・家の場所・時刻は入れない）。
 * 最後に集計用の1行（#EVLL v1 …）をつける。画面や端末に関係しない（テストから読める）。
 */
import type { Analysis } from '@/analysis/analyze';
import { formatTimes, TANK_L, type EvInput } from '@/analysis/ev';
import { DEFAULT_CALC, MODEL_VERSION } from '@/analysis/model';
import { formatDate, formatKm, formatShortDate, formatYen, roundYen } from './format';

export const SHARE_FORMAT = 'v1';

export type ShareInput = {
  analysis: Analysis;
  evInput: EvInput;
  ownEv: boolean;
  /** EVに乗っている人の充電代（記録した日数の合計、円） */
  ownCostYen?: number | null;
  /** 選んだ「聞きたいこと」の文 */
  asks: string[];
  note: string;
  /** 試しに変えた値を使っているか */
  trial: boolean;
  appVersion: string;
};

const HOME_ENV = { have: 'できる（設備あり）', install: '設備を付ければできる', none: 'できない' } as const;
const r1 = (v: number) => String(Math.round(v * 10) / 10);
const r2 = (v: number) => String(Math.round(v * 100) / 100);
const r3 = (v: number) => v.toFixed(3);

export function buildShareText(x: ShareInput): string {
  const a = x.analysis;
  const ev = a.ev;
  const p = x.evInput.calc ?? DEFAULT_CALC;
  const homeCharge = x.evInput.homeEnv !== 'none';
  const counted = a.days.filter((d) => d.counted);
  const first = counted[0] ?? a.days[0];
  const last = counted[counted.length - 1] ?? a.days[a.days.length - 1];
  const diff = roundYen(ev.cost.gas) - roundYen(ev.cost.ev);
  const refuel = ev.cost.gasLiters / TANK_L;
  const outCount = homeCharge ? ev.normal.publicCharges : ev.publicCount;
  const low = ev.normal.days.reduce((m, d) => (d.minSoc < m.minSoc ? d : m), ev.normal.days[0]);
  const minSoc = low && Number.isFinite(low.minSoc) ? Math.round(low.minSoc) : null;
  const months = [...new Set(ev.normal.months.map((m) => m.month))];

  const lines = [
    'EVライフログ 結果のまとめ',
    `期間：${first ? formatDate(first.dayStart) : '―'}〜${last ? formatDate(last.dayStart) : '―'}（${ev.days}日間）`,
    `車で走った距離：${formatKm(a.carKm)}（運転 ${a.carTripCount}回）`,
    `${x.ownEv ? '乗っているEV' : '検討中のEV'}：${ev.ev.name}`,
    `判定：${ev.verdict.text}`,
    `燃料代の差：${formatYen(Math.abs(diff))} ${diff >= 0 ? '安い' : '高い'}（ガソリン ${formatYen(ev.cost.gas)} → 電気 ${formatYen(ev.cost.ev)}）`,
    ...(x.ownEv && x.ownCostYen != null ? [`あなたの充電代：${formatYen(x.ownCostYen)}`] : []),
    `給油：約${r1(refuel)}回分（タンク${TANK_L}Lで計算）`,
    `充電：家 ${homeCharge ? `${ev.normal.homeCharges}回` : 'できない'}・出先 ${outCount > 0 ? `${homeCharge ? '' : '約'}${formatTimes(outCount)}` : 'なし'}`,
    `一番減った電池：${minSoc != null ? `${minSoc}%（${formatShortDate(low.dayStart)}）` : '―'}`,
    `自宅で充電：${HOME_ENV[x.evInput.homeEnv]}`,
    `使った前提の数値${x.trial ? '（試しに変えた値あり）' : ''}：` +
      [
        `ガソリン ${r2(x.evInput.gasPrice)}円/L`,
        `家の電気 ${r2(x.evInput.homePrice)}円/kWh`,
        `外の充電 ${r2(x.evInput.publicPrice)}円/kWh`,
        `燃費 ${r1(ev.gasKmPerL)}km/L`,
        `燃費の補正 ${r2(p.gasReal)}`,
        `電費の補正 ${r3(p.evA)}`,
        `季節の係数 ${months.map((m) => `${m}月 ${r2(p.season[m - 1])}`).join('・') || '―'}`,
        `家の充電 ${r2(p.homeKw)}kW`,
        `外の充電 ${r2(p.publicFrom)}%→${r2(p.publicTo)}%`,
      ].join('・'),
    `聞きたいこと：${x.asks.length ? x.asks.join('、') : 'なし'}`,
    `メモ：${x.note.trim() ? x.note.trim() : 'なし'}`,
    `毎日の距離：${counted.map((d) => `${formatShortDate(d.dayStart)} ${formatKm(d.carKm)}`).join('、') || '―'}`,
    `アプリの版：${x.appVersion}（計算モデル ${MODEL_VERSION}）`,
    '位置や通った道は含まれていません。',
    '',
    summaryLine(x, { diff: Math.round(ev.cost.gas - ev.cost.ev), refuel, outCount, minSoc }),
  ];
  return lines.join('\n');
}

/** 集計用の1行。項目は「名前=値」を空白で区切る（値に空白を入れない） */
export function summaryLine(
  x: ShareInput,
  v: { diff: number; refuel: number; outCount: number; minSoc: number | null },
): string {
  const a = x.analysis;
  const ev = a.ev;
  const p = x.evInput.calc ?? DEFAULT_CALC;
  const kv: [string, string | number][] = [
    ['日数', ev.days],
    ['距離', Math.round(a.carKm)],
    ['回数', a.carTripCount],
    ['差', v.diff],
    ['ガソリン代', Math.round(ev.cost.gas)],
    ['電気代', Math.round(ev.cost.ev)],
    ['給油', r1(v.refuel)],
    ['家充電', x.evInput.homeEnv === 'none' ? 0 : ev.normal.homeCharges],
    ['外充電', r1(v.outCount)],
    ['最低', v.minSoc ?? '-'],
    ['判定', ev.verdict.level],
    ['EV', ev.evKey],
    ['自宅', x.evInput.homeEnv],
    ['車', x.ownEv ? 'ev' : 'gas'],
    ['ガソリン単価', r2(x.evInput.gasPrice)],
    ['家単価', r2(x.evInput.homePrice)],
    ['外単価', r2(x.evInput.publicPrice)],
    ['燃費', r1(ev.gasKmPerL)],
    ['燃費補正', r2(p.gasReal)],
    ['電費補正', r3(p.evA)],
    ['家kW', r2(p.homeKw)],
    ['外充電%', `${r2(p.publicFrom)}-${r2(p.publicTo)}`],
    ['試し', x.trial ? 1 : 0],
    ['聞きたい', x.asks.length],
    ['毎日', a.days.filter((d) => d.counted).map((d) => Math.round(d.carKm)).join(',') || '-'],
    ['版', x.appVersion.replace(/\s+/g, '')],
    ['モデル', MODEL_VERSION.replace(/\s+/g, '')],
  ];
  return `#EVLL ${SHARE_FORMAT} ${kv.map(([k, val]) => `${k}=${val}`).join(' ')}`;
}
