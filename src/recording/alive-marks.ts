import { aliveDayKey } from '@/analysis/alive';
import { getStore } from '@/storage/store';

import { DEVICE_DATASET } from './datasets';

/**
 * 「記録が動いていた」印をつける（スマホの記録だけ）。決まりは src/analysis/alive.ts。
 *
 * 起動の印（session）は、アプリのプロセスが起動するたびに変わる。前と後の印が同じ起動なら、
 * 間でアプリが終わっていない（位置の記録は止まっていなかった）と分かる。
 * 記録を止めたとき・位置の許可がなかったときにも新しくして、止まっていた間の日を数えないようにする。
 */
const newSession = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
let session = newSession();

/** 起動の印を新しくする（記録を止めた・位置の記録が動いていなかったとき） */
export function renewSession() {
  session = newSession();
}

/** times の日ごとに印をつける。source：location／foreground／notification／start */
export async function markAlive(times: number[], source: string): Promise<void> {
  const store = getStore();
  const byDay = new Map<string, number[]>();
  for (const ms of times) byDay.set(aliveDayKey(ms), [...(byDay.get(aliveDayKey(ms)) ?? []), ms]);
  for (const [day, list] of byDay) {
    // その日の最初と最後の時刻を残せばよい
    for (const ms of [Math.min(...list), Math.max(...list)]) {
      await store.markAlive(DEVICE_DATASET, { day, session, ms, source });
    }
  }
}
