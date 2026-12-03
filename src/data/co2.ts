/**
 * CO2の削減量の概算と例え。
 * ev-data/data/co2/co2.js を型つきにしたもの。値と式は co2.js と同じ（tests/co2.test.ts で比べている）。
 * 例えの文は「EVだったら」の画面に合わせて「〜できます」にしている。
 * 電力会社ごとには分けず、全国共通の基準値で計算する。
 */

export const CO2 = {
  /** 環境省 算定方法・排出係数一覧 */
  gasolineKgPerL: 2.29,
  /** 環境省 電気事業者別排出係数 R6年度実績 全国平均 */
  electricityKgPerKWh: 0.423,
  /** 比べるガソリン車の燃費（co2.js の仮の値。アプリでは費用の計算と同じ燃費を使う） */
  defaultCarKmPerL: 15,
};

/** 確認日（co2_factors.json の checked_on） */
export const CO2_CHECKED_ON = '2026-12-02';

export type Co2AnalogyKey = 'sugi' | 'home_day' | 'gasoline';

const ANALOGIES: { key: Co2AnalogyKey; kgPerUnit: number; text: (n: string | number) => string }[] = [
  { key: 'sugi', kgPerUnit: 8.8, text: (n) => `${n}本のスギが1年かけて吸収するのと同じだけ、CO2を減らせます` },
  { key: 'home_day', kgPerUnit: 2470 / 365, text: (n) => `${n}日分の家庭のCO2（電気・ガス・灯油）に相当します` },
  { key: 'gasoline', kgPerUnit: 2.29, text: (n) => `ガソリン${n}L分のCO2を出さずに済みます` },
];

/** 削減量(kg) = 走行距離 ÷ ガソリン車の燃費 × 2.29 − 充電した電力量(kWh) × 0.423 */
export function co2Reduction(distanceKm: number, chargedKWh: number, carKmPerL = CO2.defaultCarKmPerL) {
  const gasolineCar = (distanceKm / carKmPerL) * CO2.gasolineKgPerL;
  const ev = chargedKWh * CO2.electricityKgPerKWh;
  return { gasolineCar, ev, reduction: gasolineCar - ev };
}

/** 削減量(kg)から表示文を作る。小さい量は家庭・ガソリン、大きい量はスギを先に。0以下なら空 */
export function co2Analogies(reductionKg: number): { key: Co2AnalogyKey; value: number; text: string }[] {
  if (!(reductionKg > 0)) return [];
  const order: Co2AnalogyKey[] = reductionKg < 8.8 ? ['home_day', 'gasoline', 'sugi'] : ['sugi', 'home_day', 'gasoline'];
  return order.map((k) => {
    const a = ANALOGIES.find((x) => x.key === k)!;
    const n = reductionKg / a.kgPerUnit;
    return { key: k, value: n, text: a.text(n >= 10 ? Math.round(n) : n.toFixed(1)) };
  });
}

export const CO2_SOURCES = {
  gasoline: 'https://policies.env.go.jp/earth/ghg-santeikohyo/files/calc/ichiran_2025r.pdf',
  electricity: 'https://policies.env.go.jp/earth/ghg-santeikohyo/files/calc/r08_denki_coefficient_rev4.xlsx',
  sugi: 'https://www.rinya.maff.go.jp/j/sin_riyou/ondanka/20141113_topics2_2.html',
  home: 'https://www.env.go.jp/earth/ondanka/kateico2tokei/trend/detail/01/',
};
