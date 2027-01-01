/**
 * 相談メモにまとめる数字（画面と A4 の画像で同じものを使う）。
 * 集計した数字だけを持つ。位置や通った道・家の場所は入れない。
 */
import type { Analysis } from '@/analysis/analyze';
import { HOME_CHARGE_KW, SAFE_SOC, type EvResult, type VerdictLevel } from '@/analysis/ev';
import { DEFAULT_CALC, resolveCalc } from '@/analysis/model';
import { MODEL, PARAMS } from '@/data/simulator';
import { formatChargeTime } from '@/lib/charge-gap';
import { formatAboutYen, roundYen } from '@/lib/format';
import { basePrices, ELEC_PLAN_NAME, toEvInput, type UserSettings } from '@/recording/settings';

/** 気になること（相談メモのチェック） */
export const ASKS = [
  { id: 'subsidy', label: '補助金の申請' },
  { id: 'charger', label: '自宅の充電設備' },
  { id: 'trial', label: '試乗・レンタカー' },
  { id: 'tradein', label: '今の車の下取り' },
  { id: 'plan', label: '電気料金のプラン' },
  { id: 'winter', label: '冬の電池の減り方' },
] as const;

export type MemoState = { asks: Record<string, boolean>; note: string };

/** shortKm：0%になったあとに走った距離（0なら足りた日） */
export type MemoDay = { dayStart: number; km: number; minSoc: number | null; shortKm: number };

export type UsedValue = { label: string; used: string; base: string };

export type MemoData = {
  evName: string;
  ownEv: boolean;
  /** 数えた日数と、その最初・最後の日（0:00） */
  days: number;
  from: number | null;
  to: number | null;
  km: number;
  trips: number;
  daily: MemoDay[];
  home: {
    /** 判定：足りる／ぎりぎり／足りない／家で充電できない */
    level: VerdictLevel;
    /** 判定の1行（記録タブの結果と同じ言葉） */
    verdict: string;
    /** 設備の有無を尋ねず、今回の試算で想定した条件を示す */
    equipment: string;
    /** 足りなかった電気の量を自宅での普通充電に換算した時間 */
    gapTime: string;
    /** 家の充電だけで足りたか（短く） */
    enough: string;
  };
  /** 燃料代（EVで走れた距離だけで比べる）。shortKm：比べに入れなかった距離。show：家で充電できない人は false */
  cost: ReturnType<typeof fuelComparison>;
  /** EVに乗っている人：ふだんの充電代 */
  own: { totalYen: number; perKmYen: number } | null;
  used: UsedValue[];
  /** 目安のままの係数（表の下に1行で出す） */
  unchangedCoefs: string[];
};

/** 結果と相談メモで共通。表示する2つの金額を10円単位に丸めてから差を出し、記録日だけで年換算する。 */
export function fuelComparison(ev: Pick<EvResult, 'cost' | 'days' | 'gasType' | 'normal' | 'verdict'>) {
  const diff = roundYen(ev.cost.gas) - roundYen(ev.cost.ev);
  const yearDiff = ev.days > 0 ? (diff * 365) / ev.days : 0;
  return {
    gas: ev.cost.gas,
    ev: ev.cost.ev,
    diff,
    yearDiff,
    direction: diff > 0 ? '安い' : diff < 0 ? '高い' : '差なし',
    annual: yearDiff === 0 ? '年間の差はほぼありません' : `年間で約${formatAboutYen(yearDiff)}${yearDiff > 0 ? 'おトク' : '高くなります'}`,
    annualNote: `記録した${ev.days}日間と同じペースで走った場合のガソリン代と電気代の差です。`,
    shortKm: ev.normal.shortKm,
    show: ev.verdict.level !== 'noHome',
    hybrid: ev.gasType === 'hv',
  };
}

const num = (v: number, digits = 2) => String(Number(v.toFixed(digits)));

/** 目安から変えた値だけを「使った値／目安」で並べる */
export function usedValues(s: UserSettings): { used: UsedValue[]; unchangedCoefs: string[] } {
  const used: UsedValue[] = [];
  const p = toEvInput(s);
  const base = basePrices(s);
  const defaultHome = MODEL.elec.plans[MODEL.elec.defaultPlan].price;
  if (p.homePrice !== defaultHome) {
    const how =
      s.trial?.homePrice != null && p.homePrice !== base.homePrice
        ? '試しに変えた値'
        : s.elecPlan === 'custom'
          ? '入力'
          : (ELEC_PLAN_NAME[s.elecPlan as keyof typeof ELEC_PLAN_NAME] ?? '');
    used.push({ label: '家の電気料金', used: `${num(p.homePrice)}円/kWh${how ? `（${how}）` : ''}`, base: `${defaultHome}円` });
  }
  if (p.gasPrice !== PARAMS.gasPrice) used.push({ label: 'ガソリン代', used: `${num(p.gasPrice)}円/L`, base: `${PARAMS.gasPrice}円` });
  if (s.gasKmPerL != null) {
    used.push({ label: '今の車の燃費', used: `${num(s.gasKmPerL, 1)}km/L（${s.gasFeKind === 'catalog' ? 'カタログ値' : '入力'}）`, base: 'カタログ' });
  }

  const c = resolveCalc(s.trial);
  const d = DEFAULT_CALC;
  const unchangedCoefs: string[] = [];
  const coef = (changed: boolean, label: string, usedText: string, baseText: string, short: string) => {
    if (changed) used.push({ label, used: usedText, base: baseText });
    else unchangedCoefs.push(short);
  };
  coef(c.gasReal !== d.gasReal, '燃費の補正', num(c.gasReal), num(d.gasReal), `燃費の補正${num(d.gasReal)}`);
  coef(c.evA !== d.evA, '電費の補正', num(c.evA, 3), num(d.evA, 3), `電費の補正${num(d.evA, 3)}`);
  const months = c.season.map((v, i) => (v !== d.season[i] ? i + 1 : 0)).filter((m) => m > 0);
  coef(months.length > 0, '季節の係数', `${months.join('・')}月を変更`, '月ごとの目安', '季節');
  coef(c.homeKw !== d.homeKw, '家の充電の速さ', `${num(c.homeKw, 1)}kW`, `${d.homeKw}kW`, `家の充電${d.homeKw}kW`);
  return { used, unchangedCoefs };
}

export function buildMemoData(input: {
  analysis: Analysis;
  settings: UserSettings;
  ownEv: boolean;
  own: { totalYen: number; perKmYen: number } | null;
}): MemoData {
  const { analysis: a, settings: s, ownEv } = input;
  const ev = a.ev;
  const counted = a.days.map((d, i) => ({ d, b: ev.normal.days[i] })).filter(({ d }) => d.counted);
  const daily = counted.map(({ d, b }) => ({
    dayStart: d.dayStart,
    km: d.carKm,
    minSoc: b && Number.isFinite(b.minSoc) ? Math.round(b.minSoc) : null,
    shortKm: b?.shortKm ?? 0,
  }));
  const homeKw = ev.input.calc?.homeKw ?? HOME_CHARGE_KW;
  const level = ev.verdict.level;
  const n = ev.normal;
  const enough =
    // 家の充電の回数は出さない（「週に○回も充電が要る」と思われないように。回数は「計算のしかた」に出す）
    level === 'ok'
      ? '足りた'
      : level === 'tight'
        ? `ぎりぎり（${n.lowDays}日、${SAFE_SOC}%を下回った）`
        : level === 'short'
          ? `${n.shortDays}日不足`
          : '家で充電できない';
  const { used, unchangedCoefs } = usedValues(s);
  return {
    evName: ev.ev.name,
    ownEv,
    days: ev.days,
    from: daily[0]?.dayStart ?? null,
    to: daily[daily.length - 1]?.dayStart ?? null,
    km: a.carKm,
    trips: a.carTripCount,
    daily,
    home: {
      level,
      verdict: ev.verdict.text,
      equipment: level === 'noHome' ? '自宅充電なし' : `自宅充電を想定（${homeKw}kW）`,
      gapTime: level === 'short' ? formatChargeTime(n.shortKwh, homeKw) : '',
      enough,
    },
    cost: fuelComparison(ev),
    own: input.own,
    used,
    unchangedCoefs,
  };
}

/** 2026/12/7 */
export function slashDate(ms: number): string {
  const d = new Date(ms + 9 * 3600000);
  return `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

/** 12/7〜12/11（5日間）。年が同じなら2つ目は月/日だけ */
export function periodText(m: Pick<MemoData, 'from' | 'to' | 'days'>, withYear = false): string {
  if (m.from == null || m.to == null) return `${m.days}日間`;
  const a = slashDate(m.from);
  const b = slashDate(m.to);
  const short = (x: string) => x.split('/').slice(1).join('/');
  return withYear ? `${a}〜${short(b)}（${m.days}日間）` : `${short(a)}〜${short(b)}（${m.days}日間）`;
}

/**
 * A4 のメモの枠に入れる文字の大きさ。13px から 0.5px ずつ小さくし（11px まで）、それでも入らなければ切る。
 * fits(size, text)：その大きさで枠に入るか
 */
export function fitMemo(note: string, fits: (size: number, text: string) => boolean): { size: number; text: string } {
  for (let size = 13; size >= 11; size -= 0.5) if (fits(size, note)) return { size, text: note };
  const tail = '…（続きはアプリで）';
  let lo = 0;
  let hi = note.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(11, note.slice(0, mid) + tail)) lo = mid;
    else hi = mid - 1;
  }
  return { size: 11, text: note.slice(0, lo) + tail };
}

/** 文字の大きさと枠の幅・高さから、入るかを見積もる（日本語は1文字＝1em、英数字は0.6em。行の折り返しのずれを見込んで幅は9割で数える） */
export function estimateFits(boxW0: number, boxH: number, lineHeight = 1.7) {
  const boxW = boxW0 * 0.9;
  return (size: number, text: string) => {
    let lines = 0;
    for (const para of text.split('\n')) {
      let w = 0;
      let l = 1;
      for (const ch of para) {
        const cw = /[\x20-\x7e]/.test(ch) ? size * 0.6 : size;
        if (w + cw > boxW) {
          l++;
          w = cw;
        } else w += cw;
      }
      lines += l;
    }
    return lines * size * lineHeight <= boxH;
  };
}
