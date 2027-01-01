import { useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Svg, { Circle, G, Line, Polygon, Polyline, Rect, Text as SvgText } from 'react-native-svg';

import { SAFE_SOC, type SocPoint } from '@/analysis/ev';
import { Colors, Spacing } from '@/constants/theme';
import { DAY_MS } from '@/lib/clock';
import { formatShortDate, jstDayNumber } from '@/lib/format';

import { ThemedText } from './themed-text';

/** グラフの高さ（0〜100%の部分） */
const H = 160;
/** 上の余白（「今日」の印を置く） */
const PAD_TOP = 34;
/** 左の目盛りの幅 */
const AXIS_W = 44;
/** 一度に見せる日数（これより多いと横に送って見る） */
const VISIBLE_DAYS = 7;
const TICKS = [100, 50, SAFE_SOC, 0];
const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

/** グラフの中の文字（ブラウザでは画面の文字と同じゴシック体に） */
const SVG_FONT = Platform.OS === 'web' ? '"Noto Sans JP", system-ui, sans-serif' : undefined;
const FILL = '#E1E7F0';
const FUTURE = '#EEF1F5';
const GRID = Colors.line;

type Props = {
  /** 1日目の 0:00 */
  start: number;
  /** 記録した日数（暦） */
  days: number;
  normal: SocPoint[];
  /** 電池が0%になった所（赤い印を出す） */
  empties: SocPoint[];
  /** 今の時刻。記録中なら縦線と「今日」「いま○%」を出す。null なら出さない */
  now: number | null;
};

/**
 * 電池の残り（見本 v4 の B）。線は青1色で、下を薄い青で塗る。安心ライン20%は点線。
 * 今日の位置に縦線と「今日 12/6（土）」、今の残り（「いま65%」）。これからの日は薄い灰色の帯。
 * 0%になった所に赤い印（0%より下にはしない）。凡例や説明の文は出さない。7日より多いときは横に送って見る（最初は新しい日）。
 */
export function SocChart({ start, days, normal, empties, now }: Props) {
  const [width, setWidth] = useState(0);
  const scroll = useRef<ScrollViewInstance>(null);
  const slots = Math.max(days, VISIBLE_DAYS);
  // 1週間は画面内に収める。長期間では月を取り違えないよう月日を出して横に送る。
  const slotWidth = (width - AXIS_W - Spacing.half) / VISIBLE_DAYS;
  const dayW = width > 0 && days > VISIBLE_DAYS ? Math.max(48, slotWidth) : slotWidth;
  const shortDates = dayW > 0 && dayW < 48;
  const plotW = dayW * slots;
  const x = (t: number) => ((t - start) / DAY_MS) * dayW;
  const y = (soc: number) => PAD_TOP + (1 - Math.max(0, Math.min(100, soc)) / 100) * H;
  const last = normal[normal.length - 1];
  const showNow = now != null && now >= start && now < start + slots * DAY_MS && last != null;
  // 記録中は、最後の点から今まで同じ残りで線を伸ばす
  const trace = showNow && now > last.t ? [...normal, { t: now, soc: last.soc }] : normal;
  const end = trace[trace.length - 1];
  const points = trace.map((p) => `${x(p.t).toFixed(1)},${y(p.soc).toFixed(1)}`).join(' ');
  const area = end ? `${x(trace[0].t).toFixed(1)},${y(0)} ${points} ${x(end.t).toFixed(1)},${y(0)}` : '';
  const nowSoc = last ? Math.round(last.soc) : 0;
  const todayIndex = now != null ? jstDayNumber(now) - jstDayNumber(start) : -1;
  const minSoc = normal.length ? Math.round(Math.min(...normal.map((p) => p.soc))) : 0;

  return (
    <View
      style={styles.row}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityLabel={`電池の残りのグラフ。最も減ったとき${minSoc}%${empties.length ? '、0%になったところがあります' : ''}${showNow ? `、いま${nowSoc}%` : ''}`}>
      {shortDates && !showNow ? (
        <ThemedText type="note" color="sub" style={styles.period}>
          {formatShortDate(start)}〜{formatShortDate(start + (slots - 1) * DAY_MS)}
        </ThemedText>
      ) : null}
      {/* 目盛り（%） */}
      <View style={{ width: AXIS_W, height: PAD_TOP + H + 44 }}>
        {TICKS.map((v) => (
          <ThemedText key={v} type="note" color="sub" style={[styles.tick, { top: y(v) - 10 }]}>
            {v}%
          </ThemedText>
        ))}
      </View>

      {dayW > 0 ? (
        <ScrollView
          ref={scroll}
          horizontal
          showsHorizontalScrollIndicator={slots > VISIBLE_DAYS}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
          <View style={{ width: plotW }}>
            <Svg width={plotW} height={PAD_TOP + H + 1}>
              {/* これからの日（灰色の帯） */}
              {days < slots ? <Rect x={days * dayW} y={PAD_TOP} width={(slots - days) * dayW} height={H} fill={FUTURE} /> : null}
              {/* 横の線（100%・50%・0%） */}
              {[100, 50, 0].map((v) => (
                <Line key={v} x1={0} x2={plotW} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} />
              ))}
              {area ? <Polygon points={area} fill={FILL} /> : null}
              {/* 安心ライン 20%（点線。塗りの上に引く） */}
              <Line x1={0} x2={plotW} y1={y(SAFE_SOC)} y2={y(SAFE_SOC)} stroke={Colors.sub} strokeWidth={1.5} strokeDasharray="5 4" />
              <Polyline points={points} fill="none" stroke={Colors.ev} strokeWidth={2.5} strokeLinejoin="round" />
              {/* 0%になった所（赤い丸に「!」） */}
              {empties.map((c) => (
                <G key={c.t} x={x(c.t)} y={y(0) - 10}>
                  <Circle r={9} fill={Colors.empty} stroke="#FFFFFF" strokeWidth={1.5} />
                  <SvgText y={5} fontSize={13} fontWeight="800" fontFamily={SVG_FONT} textAnchor="middle" fill="#FFFFFF">
                    !
                  </SvgText>
                </G>
              ))}
              {/* 今日 */}
              {showNow ? (
                <G>
                  <Line x1={x(now)} x2={x(now)} y1={PAD_TOP - 6} y2={y(0)} stroke={Colors.navy} strokeWidth={1.5} />
                  <Circle cx={x(now)} cy={y(last.soc)} r={5} fill={Colors.ev} stroke="#FFFFFF" strokeWidth={2} />
                  <Pill x={x(now)} y={4} text={`今日 ${formatShortDate(now)}`} dark maxX={plotW} />
                  {/* いまの残り：上のほうなら点の下、そうでなければ点の上 */}
                  <Pill x={x(now) - 8} y={last.soc > 75 ? y(last.soc) + 10 : y(last.soc) - 32} text={`いま${nowSoc}%`} alignRight />
                </G>
              ) : null}
            </Svg>
            {/* 曜日と日付 */}
            <View style={styles.dates}>
              {Array.from({ length: slots }, (_, i) => {
                const ms = start + i * DAY_MS + DAY_MS / 2;
                const d = new Date(ms + 9 * 3600000);
                const isToday = i === todayIndex && showNow;
                return (
                  <View key={i} style={{ width: dayW, alignItems: 'center' }}>
                    <ThemedText type="note" style={{ fontWeight: isToday ? 800 : 400, color: i < days ? Colors.ink : Colors.sub }}>
                      {WEEKDAYS[d.getUTCDay()]}
                    </ThemedText>
                    <ThemedText type="note" color="sub" numberOfLines={1}>
                      {shortDates ? d.getUTCDate() : `${d.getUTCMonth() + 1}/${d.getUTCDate()}`}
                    </ThemedText>
                  </View>
                );
              })}
            </View>
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
}

/** グラフの上の小さな札（「今日 12/6（土）」「いま65%」） */
function Pill({ x, y, text, dark, alignRight, maxX }: { x: number; y: number; text: string; dark?: boolean; alignRight?: boolean; maxX?: number }) {
  // 数字と記号は日本語の文字の半分くらいの幅
  const w = [...text].reduce((sum, ch) => sum + (/[ -~]/.test(ch) ? 8.5 : 14), 0) + 20;
  let left = alignRight ? x - w : x - w / 2;
  if (maxX != null) left = Math.min(Math.max(0, left), maxX - w);
  left = Math.max(0, left);
  return (
    <G>
      <Rect x={left} y={y} width={w} height={24} rx={12} fill={dark ? Colors.navy : '#FFFFFF'} stroke={dark ? Colors.navy : Colors.ev} strokeWidth={1.5} />
      <SvgText x={left + w / 2} y={y + 17} fontSize={14} fontWeight="700" fontFamily={SVG_FONT} textAnchor="middle" fill={dark ? '#FFFFFF' : Colors.navy}>
        {text}
      </SvgText>
    </G>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: Spacing.half,
  },
  period: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  tick: {
    position: 'absolute',
    right: Spacing.one,
    lineHeight: 20,
  },
  dates: {
    flexDirection: 'row',
    paddingTop: Spacing.one,
  },
});
