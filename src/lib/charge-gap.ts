import { formatKm, HOME_CHARGE_KW, type DayBattery } from '@/analysis/ev';
import { formatDuration } from '@/lib/format';

/** 不足分は充電器側のkWhで計算済み。充電ロスは再度掛けず、自宅の出力で時間に換算する。 */
export function formatChargeTime(shortKwh: number, homeKw = HOME_CHARGE_KW): string {
  const minutes = (shortKwh / homeKw) * 60;
  if (homeKw <= 0 || !Number.isFinite(minutes) || minutes <= 0) return '';
  if (minutes < 1) return '1分未満';
  // 走行距離と電費からの目安。5分以上は5分刻みに丸めて表示する。
  return `約${formatDuration(minutes < 5 ? minutes : Math.round(minutes / 5) * 5)}`;
}

/** 1日分にも記録期間の合計にも使う。出力を0kWに設定した場合は距離のみ。 */
export function formatChargeGap(gap: Pick<DayBattery, 'shortKm' | 'shortKwh'>, homeKw = HOME_CHARGE_KW): string {
  if (!(gap.shortKm > 0)) return '';
  const time = formatChargeTime(gap.shortKwh, homeKw);
  return `あと約${formatKm(gap.shortKm)}km分の充電が必要でした${time ? `（自宅の普通充電${homeKw}kWで${time}）` : ''}`;
}
