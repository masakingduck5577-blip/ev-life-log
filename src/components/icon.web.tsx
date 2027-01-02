import { Colors } from '@/constants/theme';

import type { IconProps } from './icon';

// Web はフォントの読み込み状況によって「□」になることがあるので、線で描く。
// 各画面の md と同じ名前で指定する。すべて 24 × 24 の座標。
const circle = 'M21.5 12a9.5 9.5 0 1 1-19 0a9.5 9.5 0 1 1 19 0Z';
const pump = 'M2 21h14M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16';
const paths: Partial<Record<IconProps['md'], string>> = {
  check: 'M3.5 12.5 9 18 20.5 6',
  chevron_left: 'M15 5 8 12l7 7',
  chevron_right: 'M9 5l7 7-7 7',
  expand_more: 'M5 9l7 7 7-7',
  close: 'M5 5l14 14M19 5 5 19',
  subdirectory_arrow_right: 'M5 4v10h15m-5-5 5 5-5 5',
  open_in_new: 'M10 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-5M14 3h7v7M21 3 10 14',
  ios_share: 'M8 9H5v12h14V9h-3M12 14V2M8 6l4-4 4 4',

  directions_car: 'M3 17v-5l2-3 1.5-4h11L19 9l2 3v5H3ZM5 9h14M5 17v2.5M19 17v2.5M6 13h2m8 0h2',
  show_chart: 'M3 3v17h18M6.5 14.5l4.5-5 3.5 3L21 5',
  map: 'M2.5 5.5 9 3l6 2.5L21.5 3v15.5L15 21l-6-2.5L2.5 21ZM9 3v15.5M15 5.5V21',
  description: 'M5 2.5h9l5 5v14H5ZM14 2.5v5h5M9 12h6M9 16h6',
  location_on: 'M19.5 10c0 5.5-7.5 12-7.5 12S4.5 15.5 4.5 10a7.5 7.5 0 1 1 15 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  my_location: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM12 2v2m0 16v2M2 12h2m16 0h2',
  route: 'M7 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM22 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM7 18h10a3 3 0 0 0 0-6H7a3 3 0 0 1 0-6h10',
  home: 'M2 11 12 2.5 22 11M5 9v12h5v-7h4v7h5V9',

  battery_5_bar: 'M4 6.5h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM22 10v4M6 10v4m3.5-4v4m3.5-4v4',
  bolt: 'M14 2 4 14h7l-1 8 10-12h-7Z',
  currency_yen: 'M5 4l7 9 7-9M12 13v8M6 13h12M6 17h12',
  eco: 'M6 18C-1 6 13 6 21 3c0 13-4 20-15 15ZM3 21l12-11',
  ev_station: pump + 'M10 7l-3 5h4l-3 5M14 13h1a2 2 0 0 1 2 2v1.5a2 2 0 0 0 4 0V10l-3-3',
  local_gas_station: pump + 'M4 11h10M14 14h1a2 2 0 0 1 2 2v1a2 2 0 0 0 4 0V8l-4-4M18 5v3a2 2 0 0 0 2 2h1',

  calendar_today: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 2.5v5m10-5v5M3 11h18',
  calculate: 'M4.5 2.5h15v19h-15ZM8 7h8M8 12h.1M12 12h.1M16 12h.1M8 17h.1M12 17h.1M16 17h.1',
  notifications: 'M4 17c2-3 2-5 2-7a6 6 0 1 1 12 0c0 2 0 4 2 7ZM12 2v2m-2 16a2.5 2.5 0 0 0 4 0',
  preview: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z',
  science: 'M8 3h8M10 3v6L4 19a1.5 1.5 0 0 0 1.4 2h13.2a1.5 1.5 0 0 0 1.4-2L14 9V3M7.5 14h9',
  tune: 'M3 5h3m4 0h11M10 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM3 12h11m4 0h3M18 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM3 19h5m4 0h9M12 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  check_circle: circle + 'M7.5 12l3 3.2 6-6.5',
  error: circle + 'M12 7v6m0 3.5v.1',
  info: circle + 'M12 7v.1M10.5 11H12v6m-1.5 0h3',
  warning: 'M10.6 4a1.6 1.6 0 0 1 2.8 0l8.1 14.5a1.6 1.6 0 0 1-1.4 2.4H3.9a1.6 1.6 0 0 1-1.4-2.4ZM12 9v4.5m0 3.5v.1',
};

export function Icon({ md, size = 20, color = Colors.ink }: IconProps) {
  const path = paths[md];
  if (!path) return null;

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={md === 'check' ? 3 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ display: 'block', flexShrink: 0, pointerEvents: 'none' }}>
      <path d={path} />
    </svg>
  );
}
