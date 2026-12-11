/**
 * 日数の数え方。
 *
 * - 位置の記録が動いていた日は1日と数える（運転しなかった日も数える）
 * - 位置の記録が止まっていた日（強制終了・位置の許可の取り消しなど）は数えない
 * - 7日を超えても数え続ける（8日目、9日目…）
 *
 * 「動いていた」の証拠は、その日の「記録が動いていた」印（AliveMark）。
 * 印は、バックグラウンドのタスクが位置を受け取ったとき・アプリが前に出たとき・お知らせを開いたときに、
 * 位置の記録が動いている（「常に」の許可があり、位置の取得が始まっている）ことを確かめてから保存する。
 *
 * iPhone は、止まっている間は位置が来ない（20m 動くまで知らせが来ない）。そのため、
 * 家にいて動かなかった日は、点も印もないことがある。その日は次の決まりで数える：
 * - 前と後の印が同じ「起動」（アプリのプロセス）のものなら、間の日も数える。
 *   プロセスが生きたままだった＝位置の記録は止まっていなかった（動かなかっただけ）と分かるため。
 * - 起動が違う（間でアプリが終わった）なら、間の日は数えない。強制終了で止まっていたかもしれず、
 *   迷ったら数えない。
 */

import type { Trip } from './trips';
import type { Answers } from './analyze';

const JST = 9 * 3600000;
const DAY = 86400000;

/** 「記録が動いていた」印（1日・1起動に1つ） */
export type AliveMark = {
  /** 日付（日本時間、YYYY-MM-DD） */
  day: string;
  /** アプリのプロセスの起動の印（起動ごとに変わる） */
  session: string;
  /** その日に印をつけた最初と最後の時刻 */
  firstMs: number;
  lastMs: number;
  /** 印をつけたきっかけ（location：位置を受け取った／foreground：アプリが前に出た／notification：お知らせを開いた） */
  sources: string[];
};

/** 時刻 → 日本時間の日付（YYYY-MM-DD） */
export function aliveDayKey(ms: number): string {
  return new Date(ms + JST).toISOString().slice(0, 10);
}

/** 日本時間の日付 → その日の 0:00（ミリ秒） */
export function dayKeyStart(day: string): number {
  return Date.parse(`${day}T00:00:00+09:00`);
}

/**
 * 数える日（その日の 0:00 のミリ秒の列、古い順）。
 * marks が null のときは、始めた日から until の日まで全部を数える（テストデータ）。
 */
export function countedDayStarts(startedAt: number, until: number, marks: AliveMark[] | null): number[] {
  const first = dayKeyStart(aliveDayKey(startedAt));
  const last = dayKeyStart(aliveDayKey(until));
  const all: number[] = [];
  for (let d = first; d <= last; d += DAY) all.push(d);
  if (!marks) return all;

  const counted = new Set<number>();
  for (const m of marks) counted.add(dayKeyStart(m.day));
  // 同じ起動の印にはさまれた日も数える
  const bySession = new Map<string, AliveMark[]>();
  for (const m of marks) bySession.set(m.session, [...(bySession.get(m.session) ?? []), m]);
  for (const list of bySession.values()) {
    const days = list.map((m) => dayKeyStart(m.day)).sort((a, b) => a - b);
    for (let i = 1; i < days.length; i++) {
      for (let d = days[i - 1] + DAY; d < days[i]; d += DAY) counted.add(d);
    }
  }
  return all.filter((d) => counted.has(d));
}

/** 確かめてほしい移動（電車・バスかも など）のうち、まだ答えていないもの（同じ道の答えから自動で決めたものは除く） */
export function tripsToCheck(trips: Trip[], answers: Answers): Trip[] {
  return trips.filter((t) => t.needsAnswer && answers.trips?.[t.id] == null && t.autoAnswer == null);
}

/** 確認が必要な日か（確かめてほしい移動に、まだ答えていない） */
export function dayNeedsCheck(day: { trips: Trip[] }, answers: Answers): boolean {
  return tripsToCheck(day.trips, answers).length > 0;
}
