/**
 * 電池の残りの記録（開発用。電池の減り方を、直す前と後で比べるため）。
 * 位置の取得のタスクが動いたときなどに、前の記録から1時間以上たっていれば1行足す。スマホの中だけに保存する。
 */
import { getStore } from '@/storage/store';

import type { PowerMode } from './power-mode';

export type BatteryLogRow = { t: number; level: number; mode: PowerMode; charging?: boolean };

const KEY = 'power.batteryLog';
const EVERY_MS = 60 * 60 * 1000;
/** 残す行の数（30日分） */
const MAX_ROWS = 24 * 30;

export async function readBatteryLog(): Promise<BatteryLogRow[]> {
  return (await getStore().getSetting<BatteryLogRow[]>(KEY)) ?? [];
}

/** 前の記録から1時間以上たっていれば足す */
export async function logBattery(row: BatteryLogRow): Promise<void> {
  const rows = await readBatteryLog();
  const last = rows[rows.length - 1];
  if (last && row.t - last.t < EVERY_MS) return;
  await getStore().setSetting(KEY, [...rows, row].slice(-MAX_ROWS));
}

export async function clearBatteryLog(): Promise<void> {
  await getStore().setSetting(KEY, []);
}

/** 書き出し用の CSV（時刻は日本時間） */
export function batteryLogCsv(rows: BatteryLogRow[]): string {
  const jst = (ms: number) => new Date(ms + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
  return ['時刻,電池(%),位置の取り方,充電中', ...rows.map((r) => `${jst(r.t)},${Math.round(r.level * 100)},${r.mode === 'standby' ? '待機' : '移動中'},${r.charging ? 'はい' : ''}`)].join('\n');
}
