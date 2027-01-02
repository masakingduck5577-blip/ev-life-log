import type { LocationPoint } from '@/location/source';

import { lrtSample } from './lrt-sample';
import { unpackPoints } from './test-data-pack';

/**
 * テストデータのシナリオ（栃木県宇都宮市周辺の架空の1週間）。
 * データは scripts/make-test-data.mjs で作る。詳しくは assets/test/README.md。
 */

export type ScenarioId = 'A' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';

export type Scenario = {
  id: ScenarioId;
  title: string;
  description: string;
  carType: 'gas' | 'ownEv';
  /** 記録の始まり（日本時間 2026-11-16（月）0:00） */
  start: string;
  /** データがあるか。false はまだ準備中 */
  available: boolean;
  load?: () => LocationPoint[];
};

const WEEK_START = '2026-11-16T00:00:00+09:00';

export const SCENARIOS: Scenario[] = [
  {
    id: 'A',
    title: '通勤と買い物（家で充電できる）',
    description: '平日は車で通勤し、帰りにスーパーへ。土曜はバスと電車、日曜は車で買い物。',
    carType: 'gas',
    start: WEEK_START,
    available: true,
    load: () => unpackPoints(require('../../assets/test/scenario-a.json')),
  },
  {
    id: 'C',
    title: '週末に日光へ遠出',
    description: '平日は通勤、土曜に日光へ車で出かける（片道約50km）。日曜はバスと電車。',
    carType: 'gas',
    start: WEEK_START,
    available: true,
    load: () => unpackPoints(require('../../assets/test/scenario-c.json')),
  },
  {
    id: 'D',
    title: '駅へのお迎えが多い',
    description: '夕方に駅へお迎え（車の中で10〜20分待つ）が週5回。水曜はバスで通勤。',
    carType: 'gas',
    start: WEEK_START,
    available: true,
    load: () => unpackPoints(require('../../assets/test/scenario-d.json')),
  },
  {
    id: 'E',
    title: 'EVに乗っている人',
    description: 'ふだんの走行距離を自宅の電気代に換算。土曜は電車。',
    carType: 'ownEv',
    start: WEEK_START,
    available: true,
    load: () => unpackPoints(require('../../assets/test/scenario-e.json')),
  },
  {
    id: 'F',
    title: '日光へ2往復（電池がぎりぎり）',
    description: '平日は通勤。土曜に日光へ2往復（間に家へ30分だけ寄る）し、夜は町へ食事。家の充電だけでは20%を下回る。',
    carType: 'gas',
    start: WEEK_START,
    available: true,
    load: () => unpackPoints(require('../../assets/test/scenario-f.json')),
  },
  {
    id: 'G',
    title: '日光へ3往復（電池が足りない）',
    description: '平日は通勤。土曜に日光へ3往復（約300km）。家の充電だけでは途中で0%になる。',
    carType: 'gas',
    start: WEEK_START,
    available: true,
    load: () => unpackPoints(require('../../assets/test/scenario-g.json')),
  },
  {
    id: 'H',
    title: 'LRTと車の見分け（初日を確認）',
    description: '初日は清原地区市民センター前からグリーンスタジアム前まで移動。途中で信号待ち。',
    carType: 'gas',
    start: WEEK_START,
    available: true,
    load: () => [
      ...lrtSample(),
      ...getScenario('A').load!().filter((p) => Date.parse(p.t) >= Date.parse('2026-11-17T00:00:00+09:00')),
    ],
  },
];

export const DEFAULT_SCENARIO: ScenarioId = 'A';

export function getScenario(id: ScenarioId): Scenario {
  return SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
}
