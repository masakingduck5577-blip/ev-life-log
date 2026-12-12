/* 自動で作られるファイル（scripts/import-chargers.mjs）。手で書き換えない。 */
import type { ChargerDetailsFile, ChargerPointsFile } from './chargers';

export const CHARGER_FILES: Record<string, { points: () => ChargerPointsFile; details: () => ChargerDetailsFile }> = {
  '08': {
    points: () => require('../../assets/chargers/08-points.json'),
    details: () => require('../../assets/chargers/08-details.json'),
  },
  '09': {
    points: () => require('../../assets/chargers/09-points.json'),
    details: () => require('../../assets/chargers/09-details.json'),
  },
  '10': {
    points: () => require('../../assets/chargers/10-points.json'),
    details: () => require('../../assets/chargers/10-details.json'),
  },
  '11': {
    points: () => require('../../assets/chargers/11-points.json'),
    details: () => require('../../assets/chargers/11-details.json'),
  },
  '12': {
    points: () => require('../../assets/chargers/12-points.json'),
    details: () => require('../../assets/chargers/12-details.json'),
  },
  '13': {
    points: () => require('../../assets/chargers/13-points.json'),
    details: () => require('../../assets/chargers/13-details.json'),
  },
  '14': {
    points: () => require('../../assets/chargers/14-points.json'),
    details: () => require('../../assets/chargers/14-details.json'),
  },
};
