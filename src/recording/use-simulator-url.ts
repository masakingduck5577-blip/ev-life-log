import { MODEL_VERSION } from '@/analysis/model';
import { EVS } from '@/data/simulator';
import { buildSimulatorUrl, type SimulatorScreen } from '@/lib/simulator';

import { useRecording } from './recording-context';
import { toEvInput, useAnalysis } from './use-analysis';

/**
 * 記録の結果（1年の走行距離・EV・燃費）と料金・燃費を入れた、シミュレーターの URL。
 * 位置や走った道・家の場所は入れない。設定が変わると URL が変わるので、シミュレーションのタブで「開き直す」が出る。
 */
export function useSimulatorUrl(screen: SimulatorScreen = 'gas'): string {
  const { settings, carType } = useRecording();
  const result = useAnalysis();
  const yearKm = result && result.analysis.carKm > 0 ? result.analysis.ev.yearKm : undefined;
  // 単価は計算に使っているもの（試しに変えた値があればそれ）
  const prices = toEvInput(settings, carType);
  return buildSimulatorUrl(
    {
      annualKm: yearKm,
      evKey: settings.evKey,
      gasKey: EVS[settings.evKey]?.rival,
      gasKmPerL: settings.gasKmPerL,
      gasFeKind: settings.gasFeKind,
      lifeLogTrial: true,
      rivalType: prices.gasType,
      gasReal: prices.calc?.gasReal,
      elecPlan: settings.elecPlan,
      homePrice: prices.homePrice,
      gasPrice: prices.gasPrice,
      publicPrice: prices.publicPrice,
      modelVersion: MODEL_VERSION,
    },
    screen,
  );
}
