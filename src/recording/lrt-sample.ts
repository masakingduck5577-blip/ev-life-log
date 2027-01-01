import type { LocationPoint } from '@/location/source';

/** 位置は同梱の地図をもとにした架空の記録。清原地区市民センター前からグリーンスタジアム前へ、途中で信号待ち。 */
export function lrtSample(start = '2026-11-16T10:00:00+09:00'): LocationPoint[] {
  const points: LocationPoint[] = [];
  let time = Date.parse(start);
  for (let i = 0; i <= 30; i++) {
    const point: LocationPoint = {
      lat: 36.54808 + (36.55583 - 36.54808) * (i / 30),
      lng: 139.98493 + (139.98255 - 139.98493) * (i / 30),
      t: new Date(time).toISOString(),
      speed: 9.85,
      accuracy: 10,
      activity: 'unknown',
    };
    points.push(point);
    if (i === 15) {
      time += 20000;
      points.push({ ...point, t: new Date(time).toISOString(), speed: 0 });
    }
    time += 3000;
  }
  return points;
}
