/**
 * 相談メモの部品。タブの画面（a4 なし）と A4 の画像（a4）で同じものを使う。
 * A4 は 794px 幅の紙に2列で並べるので、文字を少し小さくする（画面では本文16px・注記14px以上）。
 */
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg';

import { Colors, MinTouch, Radius, Spacing, themed } from '@/constants/theme';
import { formatKm } from '@/analysis/ev';
import { dateKey, formatAboutYen, formatNumber, formatShortDate, formatYen, roundYen } from '@/lib/format';
import { ASKS, type MemoData, type MemoState } from '@/lib/memo-data';

import { ThemedText } from './themed-text';

const SVG_FONT = 'sans-serif';

/** チェックの印（線）。画像にするときも崩れないよう、文字のアイコンではなく SVG で描く */
function Check({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** 注意の印（丸に「!」の線）。Check と同じく SVG で描く（画像でも崩れない） */
function Alert({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={9.5} fill="none" stroke={color} strokeWidth={2.2} />
      <Path d="M12 7v6.5" stroke={color} strokeWidth={2.4} strokeLinecap="round" />
      <Circle cx={12} cy={17} r={1.4} fill={color} />
    </Svg>
  );
}

/** 枠（見出しつき） */
export function MemoCard({ title, badge, a4, children, style }: { title?: string; badge?: string; a4?: boolean; children: ReactNode; style?: object }) {
  return (
    <View style={[styles.card, a4 && styles.cardA4, style]}>
      {title ? (
        <View style={styles.cardHead}>
          <ThemedText type="heading" style={a4 ? { fontSize: 15, lineHeight: 22 } : undefined}>
            {title}
          </ThemedText>
          {badge ? (
            <View style={styles.badge}>
              <ThemedText type="note" style={[styles.badgeText, a4 && { fontSize: 11, lineHeight: 16 }]}>
                {badge}
              </ThemedText>
            </View>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/* ---------- ② 毎日の距離と電池 ---------- */

/** 目盛りのきりのよい最大値（10・20・50・100…） */
function niceMax(v: number): number {
  const x = Math.max(10, v * 1.15);
  const p = 10 ** Math.floor(Math.log10(x));
  // 真ん中の目盛りも整数になるよう、偶数の倍だけ使う
  for (const m of [1, 2, 3, 4, 5, 6, 8, 10]) if (m * p >= x) return m * p;
  return 10 * p;
}

/**
 * 距離の数字の位置（文字の下の線の y）。ふだんは棒の上の端のすぐ内側。
 * 安心ラインと重なるときは、ラインの下に入ればラインの下、入らなければラインの上に置く。
 */
export function kmLabelY(barTop: number, bottom: number, lineY: number | null, font: number): number {
  const y = Math.min(barTop + font + 4, bottom - 4);
  if (lineY == null) return y;
  const gap = 3;
  const overlaps = y - font - gap < lineY && lineY < y + gap;
  if (!overlaps) return y;
  const below = lineY + font + gap + 1;
  return below <= bottom - 4 ? below : lineY - gap - 1;
}

const PAD_L = 34;
const PAD_R = 42;
const PAD_T = 14;
const PAD_B = 28;
/** 画面で1日に使う幅（これより狭くなるときは横にスクロール） */
const APP_DAY_W = 64;

/** 目盛りの数字。左は距離（km）、右は電池（%）。高さの決まりは Chart と同じ */
function AxisLabels({ side, x, kmMax, height, font, battery }: { side: 'left' | 'right'; x: number; kmMax: number; height: number; font: number; battery: boolean }) {
  const plotH = height - PAD_T - PAD_B;
  const y = (f: number) => PAD_T + plotH * (1 - f) + 4;
  if (side === 'left') {
    return [0, 0.5, 1].map((f) => (
      <SvgText key={`l${f}`} x={x} y={y(f)} fontSize={font} fontFamily={SVG_FONT} textAnchor="end" fill={Colors.sub}>
        {String(Math.round(kmMax * f))}
      </SvgText>
    ));
  }
  if (!battery) return null;
  return [0, 50, 100].map((p) => (
    <SvgText key={`r${p}`} x={x} y={y(p / 100)} fontSize={font} fontFamily={SVG_FONT} fill={Colors.sub}>
      {`${p}%`}
    </SvgText>
  ));
}

/**
 * 日付を何日おきに出すか（1＝毎日）。1日の幅に日付（「12/5(土)」）が入らないときは間引く。
 * 最後の日も見えるよう、最後の日から数えて間引く。
 */
export function dateStep(slot: number, font: number): number {
  const labelW = font * 4.4;
  return Math.max(1, Math.ceil(labelW / Math.max(1, slot)));
}

type ChartProps = {
  daily: MemoData['daily'];
  width: number;
  height: number;
  a4?: boolean;
  battery?: boolean;
  /** 左右の目盛りの数字を描くか（画面では、目盛りを横にスクロールしない別の部品に描く） */
  axisLabels?: boolean;
  padL?: number;
  padR?: number;
};

function Chart({ daily, width, height, a4, battery = true, axisLabels = true, padL = PAD_L, padR = PAD_R }: ChartProps) {
  const n = Math.max(1, daily.length);
  const plotW = width - padL - padR;
  const plotH = height - PAD_T - PAD_B;
  const kmMax = niceMax(Math.max(0, ...daily.map((d) => d.km)));
  const slot = plotW / n;
  const barW = Math.min(slot * 0.55, 64);
  const yKm = (km: number) => PAD_T + plotH * (1 - km / kmMax);
  const yPct = (p: number) => PAD_T + plotH * (1 - p / 100);
  const cx = (i: number) => padL + slot * (i + 0.5);
  const font = a4 ? 11 : 13;
  const shortDates = !a4 && slot < APP_DAY_W;
  const step = shortDates ? 1 : dateStep(slot, font);
  const socPts = battery ? daily.map((d, i) => (d.minSoc != null ? `${cx(i)},${yPct(d.minSoc)}` : null)).filter((p): p is string => p != null) : [];
  return (
    <Svg width={width} height={height}>
      {[0, 0.5, 1].map((f) => (
        <Line key={f} x1={padL} x2={width - padR} y1={PAD_T + plotH * (1 - f)} y2={PAD_T + plotH * (1 - f)} stroke={Colors.line} strokeWidth={1} />
      ))}
      {axisLabels ? <AxisLabels side="left" x={padL - 6} kmMax={kmMax} height={height} font={font} battery={battery} /> : null}
      {axisLabels ? <AxisLabels side="right" x={width - padR + 6} kmMax={kmMax} height={height} font={font} battery={battery} /> : null}
      {daily.map((d, i) => {
        const top = yKm(d.km);
        return (
          <Rect key={`b${d.dayStart}`} x={cx(i) - barW / 2} y={top} width={barW} height={Math.max(0, PAD_T + plotH - top)} rx={3} fill={Colors.evLight} />
        );
      })}
      {/* 安心ライン 20%（赤の点線） */}
      {battery ? <Line x1={padL} x2={width - padR} y1={yPct(20)} y2={yPct(20)} stroke={Colors.safeLine} strokeWidth={1.5} strokeDasharray="5 4" /> : null}
      {/* 距離の数字。点線と重なるときは点線の下（入らなければ上）へずらし、白いふちで線の上でも読めるようにする */}
      {daily.map((d, i) => {
        const y = kmLabelY(yKm(d.km), PAD_T + plotH, battery ? yPct(20) : null, font);
        const text = String(Math.round(d.km));
        const common = { x: cx(i), y, fontSize: font, fontWeight: '700' as const, fontFamily: SVG_FONT, textAnchor: 'middle' as const };
        return (
          <G key={`v${d.dayStart}`}>
            <SvgText {...common} fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={3} strokeLinejoin="round">
              {text}
            </SvgText>
            <SvgText {...common} fill={Colors.ink}>
              {text}
            </SvgText>
          </G>
        );
      })}
      {socPts.length > 1 ? <Polyline points={socPts.join(' ')} fill="none" stroke={Colors.navy} strokeWidth={2.5} strokeLinejoin="round" /> : null}
      {/* 一番減った電池。0%になった日は赤い丸に「!」 */}
      {daily.map((d, i) =>
        !battery || d.minSoc == null ? null : d.shortKm > 0 ? (
          <G key={`c${d.dayStart}`} x={cx(i)} y={yPct(0)}>
            <Circle r={8} fill={Colors.empty} stroke="#FFFFFF" strokeWidth={1.5} />
            <SvgText y={4.5} fontSize={12} fontWeight="800" fontFamily={SVG_FONT} textAnchor="middle" fill="#FFFFFF">
              !
            </SvgText>
          </G>
        ) : (
          <Circle key={`c${d.dayStart}`} cx={cx(i)} cy={yPct(d.minSoc)} r={5} fill="#FFFFFF" stroke={Colors.navy} strokeWidth={2} />
        ),
      )}
      {daily.map((d, i) =>
        (n - 1 - i) % step !== 0 ? null : (
          <SvgText key={`d${d.dayStart}`} x={cx(i)} y={height - 8} fontSize={font} fontFamily={SVG_FONT} textAnchor="middle" fill={Colors.sub}>
            {shortDates ? Number(dateKey(d.dayStart).slice(-2)) : formatShortDate(d.dayStart).replace('（', '(').replace('）', ')')}
          </SvgText>
        ),
      )}
    </Svg>
  );
}

function Legend({ a4, battery = true, empty = false }: { a4?: boolean; battery?: boolean; empty?: boolean }) {
  const t = a4 ? { fontSize: 11, lineHeight: 16 } : undefined;
  if (!battery) {
    return (
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendBar, { backgroundColor: Colors.evLight }]} />
          <ThemedText type="note" color="sub" style={t}>
            走った距離（km）
          </ThemedText>
        </View>
      </View>
    );
  }
  return (
    <View style={styles.legend}>
      <View style={styles.legendItem}>
        <View style={[styles.legendBar, { backgroundColor: Colors.evLight }]} />
        <ThemedText type="note" color="sub" style={t}>
          走った距離（km・左）
        </ThemedText>
      </View>
      <View style={styles.legendItem}>
        <View style={[styles.legendLine, { backgroundColor: Colors.navy }]} />
        <ThemedText type="note" color="sub" style={t}>
          一番減った電池（%・右）
        </ThemedText>
      </View>
      <View style={styles.legendItem}>
        <View style={styles.legendDash}>
          {[0, 1, 2].map((k) => (
            <View key={k} style={{ width: 4, height: 2, backgroundColor: Colors.safeLine }} />
          ))}
        </View>
        <ThemedText type="note" color="sub" style={t}>
          安心ライン20%
        </ThemedText>
      </View>
      {empty ? (
        <View style={styles.legendItem}>
          <View style={[styles.legendEmpty, a4 && { width: 12, height: 12 }]} />
          <ThemedText type="note" style={[{ color: Colors.empty, fontWeight: 700 }, t]}>
            0%になった日（足りません）
          </ThemedText>
        </View>
      ) : null}
    </View>
  );
}

/** 毎日の距離と電池。画面では、日数が多いと横にスクロールする。A4 は幅に合わせる */
export function DailyChart({ daily, a4, width, battery = true }: { daily: MemoData['daily']; a4?: boolean; width?: number; battery?: boolean }) {
  const [boxW, setBoxW] = useState(0);
  const empty = battery && daily.some((d) => d.shortKm > 0);
  const label = `毎日の距離${battery ? 'と電池' : ''}。${daily
    .map((d) => `${formatShortDate(d.dayStart)} ${Math.round(d.km)}km${battery ? (d.shortKm > 0 ? `・電池0%、足りません（あと約${formatKm(d.shortKm)}km分）` : `・電池${d.minSoc ?? '-'}%`) : ''}`)
    .join('、')}`;
  const title = battery ? '毎日の距離と電池' : '毎日の距離';
  if (a4 && width) {
    return (
      <MemoCard title={title} a4>
        <Legend a4 battery={battery} empty={empty} />
        <View accessible accessibilityLabel={label}>
          <Chart daily={daily} width={width} height={190} a4 battery={battery} />
        </View>
      </MemoCard>
    );
  }
  // 目盛りの数字は左右に固定し、間のグラフだけ横にスクロールする（日数が多くても目盛りが見える）
  const H = 220;
  const kmMax = niceMax(Math.max(0, ...daily.map((d) => d.km)));
  const innerBox = Math.max(0, boxW - PAD_L - PAD_R);
  // 7日間は日だけを並べて週全体を見せる。長期間・大きな値では数字の幅を優先する。
  const digits = Math.max(2, ...daily.map((d) => String(Math.round(d.km)).length));
  const dayWidth = daily.length <= 7 ? digits * 8 + 6 : APP_DAY_W;
  const innerW = Math.max(innerBox, daily.length * dayWidth);
  return (
    <MemoCard title={title}>
      <Legend battery={battery} empty={empty} />
      {daily.length > 0 && innerW < daily.length * APP_DAY_W ? (
        <ThemedText type="note" color="sub">
          {formatShortDate(daily[0].dayStart)}〜{formatShortDate(daily[daily.length - 1].dayStart)}
        </ThemedText>
      ) : null}
      <View onLayout={(e) => setBoxW(Math.floor(e.nativeEvent.layout.width))} accessible accessibilityLabel={label}>
        {boxW > 0 ? (
          <View style={styles.chartRow}>
            <Svg width={PAD_L} height={H}>
              <AxisLabels side="left" x={PAD_L - 6} kmMax={kmMax} height={H} font={13} battery={battery} />
            </Svg>
            <ScrollView horizontal showsHorizontalScrollIndicator={innerW > innerBox} style={{ width: innerBox }}>
              <Chart daily={daily} width={innerW} height={H} battery={battery} axisLabels={false} padL={0} padR={0} />
            </ScrollView>
            <Svg width={PAD_R} height={H}>
              <AxisLabels side="right" x={6} kmMax={kmMax} height={H} font={13} battery={battery} />
            </Svg>
          </View>
        ) : null}
      </View>
    </MemoCard>
  );
}

/* ---------- ③ 家での充電 ---------- */

export function HomeChargeCard({ m, a4 }: { m: MemoData; a4?: boolean }) {
  const t = a4 ? { fontSize: 12, lineHeight: 18 } : undefined;
  const tb = a4 ? { fontSize: 13, lineHeight: 19 } : undefined;
  const lv = m.home.level;
  const tone =
    lv === 'ok'
      ? { bg: Colors.okTint, fg: Colors.ok }
      : lv === 'tight'
        ? { bg: Colors.warnTint, fg: Colors.warn }
        : lv === 'short'
          ? { bg: Colors.emptyTint, fg: Colors.empty }
          : { bg: Colors.evTint, fg: Colors.navy };
  return (
    <MemoCard title="家での充電" a4={a4} style={a4 ? styles.fillA4 : undefined}>
      {/* 判定（記録タブの結果と同じ言葉と色。足りる＝緑・ぎりぎり＝黄・足りない＝赤） */}
      <View style={[styles.verdict, { backgroundColor: tone.bg }, a4 && { minHeight: 36, paddingVertical: 6 }]}>
        {lv === 'ok' ? <Check size={a4 ? 16 : 20} color={tone.fg} /> : <Alert size={a4 ? 16 : 20} color={tone.fg} />}
        <ThemedText type="bold" style={[{ color: tone.fg, flexShrink: 1 }, tb]}>
          {m.home.verdict}
        </ThemedText>
      </View>
      <KeyValue label="計算の条件" value={m.home.equipment} a4={a4} labelStyle={t} valueStyle={tb} />
      <KeyValue
        label={m.home.gapTime ? '不足分の普通充電時間' : '家の充電だけで足りたか'}
        value={m.home.gapTime || m.home.enough}
        a4={a4}
        labelStyle={t}
        valueStyle={tb}
        last
      />
    </MemoCard>
  );
}

function KeyValue({ label, value, a4, labelStyle, valueStyle, last }: { label: string; value: string; a4?: boolean; labelStyle?: object; valueStyle?: object; last?: boolean }) {
  return (
    <View style={[styles.kv, a4 && { paddingVertical: 4 }, last && { borderBottomWidth: 0 }]}>
      <ThemedText color="sub" style={[{ flexShrink: 1 }, labelStyle]}>
        {label}
      </ThemedText>
      <ThemedText type="bold" style={[{ textAlign: 'right', flexShrink: 1 }, valueStyle]}>
        {value}
      </ThemedText>
    </View>
  );
}

/* ---------- ④ 燃料代 ---------- */

export function CostCard({ m, a4 }: { m: MemoData; a4?: boolean }) {
  const small = a4 ? { fontSize: 12, lineHeight: 18 } : undefined;
  const exclusion = m.cost.shortKm > 0 ? `不足した約${formatKm(m.cost.shortKm)}km分は除いています。` : '';
  if (m.ownEv && m.own) {
    return (
      <MemoCard a4={a4} style={a4 ? styles.fillA4 : undefined}>
        <View style={styles.center}>
          <ThemedText type="note" color="sub" style={small}>
            あなたの充電代（{m.days}日間）
          </ThemedText>
          <View style={styles.bigRow}>
            <ThemedText style={[styles.big, a4 && { fontSize: 40, lineHeight: 48 }]}>{formatNumber(roundYen(m.own.totalYen))}</ThemedText>
            <ThemedText type="bold" style={{ color: Colors.navy }}>
              円
            </ThemedText>
          </View>
          <ThemedText type="note" color="sub" style={small}>
            1kmあたり {m.own.perKmYen.toFixed(1)}円
          </ThemedText>
          {m.days > 0 ? (
            <ThemedText type="note" color="sub" style={[{ textAlign: 'center' }, small]}>
              記録した{m.days}日間と同じペースで走ると、年間約{formatAboutYen((m.own.totalYen * 365) / m.days)}です。{exclusion}
            </ThemedText>
          ) : null}
        </View>
      </MemoCard>
    );
  }
  if (!m.cost.show) {
    return (
      <MemoCard a4={a4} style={a4 ? styles.fillA4 : undefined}>
        <View style={[styles.center, { flex: 1, justifyContent: 'center' }]}>
          <ThemedText type="bold" style={[{ color: Colors.navy, textAlign: 'center' }, a4 && { fontSize: 13, lineHeight: 19 }]}>
            家で充電できる環境があると、EVの結果を見られます
          </ThemedText>
        </View>
      </MemoCard>
    );
  }
  const max = Math.max(m.cost.gas, m.cost.ev, 1);
  return (
    <MemoCard a4={a4} style={a4 ? styles.fillA4 : undefined}>
      <View style={styles.center} accessible accessibilityLabel={`燃料代の差（${m.days}日間）${formatYen(Math.abs(m.cost.diff))}${m.cost.direction}`}>
        <ThemedText type="note" color="sub" style={small}>
          燃料代の差（{m.days}日間）
        </ThemedText>
        <View style={styles.bigRow}>
          <ThemedText style={[styles.big, a4 && { fontSize: 40, lineHeight: 48 }]}>{formatNumber(Math.abs(m.cost.diff))}</ThemedText>
          <ThemedText type="bold" style={{ color: Colors.navy }}>
            円 {m.cost.direction}
          </ThemedText>
        </View>
      </View>
      <View style={[styles.compare, a4 && { padding: Spacing.two + 2, gap: Spacing.two }]}>
        <CompareBar title={m.cost.hybrid ? '今のHV' : '今の車'} sub="ガソリン" yen={m.cost.gas} share={m.cost.gas / max} color="#B9C2D0" a4={a4} />
        <CompareBar title={m.evName.split('（')[0]} sub="電気" yen={m.cost.ev} share={m.cost.ev / max} color={Colors.navy} a4={a4} />
      </View>
      {m.days > 0 ? (
        <View style={styles.center}>
          <ThemedText type="bold" style={[{ color: Colors.navy, textAlign: 'center' }, a4 && { fontSize: 14, lineHeight: 20 }]}>
            {m.cost.annual}
          </ThemedText>
          <ThemedText type="note" color="sub" style={[{ textAlign: 'center' }, small]}>
            {a4 ? `記録した${m.days}日間の差額を365日分に換算。` : m.cost.annualNote}{exclusion}
          </ThemedText>
        </View>
      ) : null}
    </MemoCard>
  );
}

function CompareBar({ title, sub, yen, share, color, a4 }: { title: string; sub: string; yen: number; share: number; color: string; a4?: boolean }) {
  const t = a4 ? { fontSize: 12, lineHeight: 17 } : undefined;
  return (
    <View style={styles.cmpRow}>
      <View style={{ width: a4 ? 92 : 104 }}>
        <ThemedText style={t} numberOfLines={1}>
          {title}
        </ThemedText>
        <ThemedText type="note" color="sub" style={t}>
          {sub}
        </ThemedText>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.max(2, share * 100)}%`, backgroundColor: color }]} />
      </View>
      <ThemedText type="bold" style={[{ minWidth: a4 ? 58 : 70, textAlign: 'right' }, t]}>
        {formatYen(yen)}
      </ThemedText>
    </View>
  );
}

/* ---------- ⑤ 気になること ---------- */

export function AsksCard({ memo, onToggle, a4 }: { memo: MemoState; onToggle?: (id: string) => void; a4?: boolean }) {
  return (
    <MemoCard title="気になること" a4={a4} style={a4 ? styles.fillA4 : undefined}>
      <View style={styles.asks}>
        {ASKS.map((q) => {
          const on = !!memo.asks[q.id];
          const inner = (
            <>
              <View style={[styles.box, on && styles.boxOn, a4 && { width: 16, height: 16 }]}>
                {on ? <Check size={a4 ? 13 : 18} color={Colors.navy} /> : null}
              </View>
              <ThemedText
                type={on ? 'bold' : 'default'}
                color={on ? 'ink' : 'sub'}
                style={[{ flexShrink: 1 }, a4 && { fontSize: 12, lineHeight: 17 }]}>
                {q.label}
              </ThemedText>
            </>
          );
          return a4 || !onToggle ? (
            <View key={q.id} style={[styles.ask, on && styles.askOn, a4 && styles.askA4]}>
              {inner}
            </View>
          ) : (
            <Pressable
              key={q.id}
              role="checkbox"
              aria-checked={on}
              aria-label={q.label}
              onPress={() => onToggle(q.id)}
              style={({ pressed }) => [styles.ask, on && styles.askOn, pressed && { opacity: 0.7 }]}>
              {inner}
            </Pressable>
          );
        })}
      </View>
    </MemoCard>
  );
}

/* ---------- ⑥ メモ ---------- */

/** 画面のメモ：自由に書ける（縦に伸びる。切らない） */
export function NoteCard({ note, onChange }: { note: string; onChange: (v: string) => void }) {
  return (
    <MemoCard title="メモ">
      <TextInput
        value={note}
        onChangeText={onChange}
        placeholder="お店で聞きたいこと・ふだんの使い方など"
        placeholderTextColor={Colors.sub}
        multiline
        scrollEnabled={false}
        aria-label="メモ"
        style={styles.noteInput}
      />
    </MemoCard>
  );
}

/** A4 の枠の中のメモの大きさ（文字を小さくする・切るときの見積もりに使う） */
export const A4_NOTE_BOX = { width: 300, height: 130 };

export function NoteCardA4({ text, size }: { text: string; size: number }) {
  return (
    <MemoCard title="メモ" a4 style={styles.fillA4}>
      <View style={styles.noteA4}>
        <ThemedText style={{ fontSize: size, lineHeight: size * 1.7, width: A4_NOTE_BOX.width }}>{text}</ThemedText>
      </View>
    </MemoCard>
  );
}

/* ---------- ⑦ 計算に使った値 ---------- */

export function UsedValuesCard({ m, a4 }: { m: MemoData; a4?: boolean }) {
  const t = a4 ? { fontSize: 12, lineHeight: 17 } : undefined;
  const n = m.used.length;
  return (
    <MemoCard title="計算に使った値" badge={n > 0 ? `変えた所 ${n}つ` : undefined} a4={a4} style={a4 ? styles.fillA4 : undefined}>
      {n === 0 ? (
        <ThemedText style={t}>すべて目安のままです</ThemedText>
      ) : (
        <>
          <View style={[styles.tr, styles.th]}>
            <ThemedText type="note" color="sub" style={[styles.c1, t]}>
              項目
            </ThemedText>
            <ThemedText type="note" color="sub" style={[styles.c2, t]}>
              使った値
            </ThemedText>
            <ThemedText type="note" color="sub" style={[styles.c3, t]}>
              目安
            </ThemedText>
          </View>
          {m.used.map((u) => (
            <View key={u.label} style={styles.tr}>
              <ThemedText style={[styles.c1, t]}>{u.label}</ThemedText>
              <ThemedText type="bold" style={[styles.c2, t]}>
                {u.used}
              </ThemedText>
              <ThemedText color="sub" style={[styles.c3, t]}>
                {u.base}
              </ThemedText>
            </View>
          ))}
          {m.unchangedCoefs.length > 0 ? (
            <ThemedText type="note" color="sub" style={a4 ? { fontSize: 11, lineHeight: 16 } : undefined}>
              ほかの係数（{m.unchangedCoefs.join('・')}）は目安のままです。
            </ThemedText>
          ) : null}
        </>
      )}
    </MemoCard>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    card: {
      gap: Spacing.two,
      backgroundColor: Colors.panel,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: Colors.line,
      padding: Spacing.three,
    },
    cardA4: {
      padding: 14,
      gap: 6,
    },
    /**
     * A4 で、となりのカードと高さをそろえる。flex: 1 だと iPhone では高さの元が 0 になり、
     * 中身より枠が小さくなって、下のカードと重なる。中身の高さから広げる（flexGrow）。
     */
    fillA4: {
      flexGrow: 1,
    },
    cardHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
    },
    badge: {
      borderWidth: 1.5,
      borderColor: Colors.ev,
      borderRadius: 999,
      paddingHorizontal: Spacing.two,
    },
    badgeText: {
      color: Colors.ev,
      fontWeight: 700,
    },
    chartRow: { flexDirection: 'row' },
    legend: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: Spacing.three,
      rowGap: Spacing.one,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.one,
    },
    legendBar: {
      width: 14,
      height: 12,
      borderRadius: 2,
    },
    legendLine: {
      width: 18,
      height: 3,
      borderRadius: 2,
    },
    legendDash: {
      width: 18,
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    legendEmpty: {
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: Colors.empty,
    },
    verdict: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.two,
      minHeight: 48,
      paddingHorizontal: Spacing.three,
      borderRadius: Radius.sm,
      backgroundColor: Colors.evTint,
    },
    kv: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.two,
      paddingVertical: Spacing.two,
      borderBottomWidth: 1,
      borderColor: Colors.line,
    },
    center: {
      alignItems: 'center',
    },
    bigRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: Spacing.one,
    },
    big: {
      fontSize: 44,
      lineHeight: 54,
      fontWeight: 800,
      color: Colors.navy,
      fontVariant: ['tabular-nums'],
    },
    compare: {
      gap: Spacing.three,
      padding: Spacing.three,
      borderRadius: Radius.sm,
      backgroundColor: Colors.panel2,
    },
    cmpRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
    },
    track: {
      flex: 1,
      height: 12,
      borderRadius: 6,
      backgroundColor: '#E3E8EF',
      overflow: 'hidden',
    },
    fill: {
      height: '100%',
      borderRadius: 6,
    },
    asks: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.two,
    },
    ask: {
      // 画面では1列に並べる（2列だと「レンタカ／ー」のように言葉の途中で行が変わる）。A4 は askA4 で2列
      width: '100%',
      minHeight: MinTouch,
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      paddingHorizontal: Spacing.two,
      borderRadius: Radius.sm,
      borderWidth: 1.5,
      borderColor: Colors.line,
    },
    askOn: {
      borderColor: Colors.navy,
    },
    askA4: {
      minHeight: 32,
      flexGrow: 0,
      width: '48.5%',
      gap: 6,
    },
    box: {
      width: 22,
      height: 22,
      borderRadius: 4,
      borderWidth: 2,
      borderColor: Colors.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    boxOn: {
      borderColor: Colors.navy,
    },
    noteInput: {
      minHeight: 120,
      borderRadius: Radius.sm,
      padding: Spacing.three,
      fontSize: 16,
      lineHeight: 26,
      color: Colors.ink,
      backgroundColor: Colors.panel2,
      textAlignVertical: 'top',
    },
    noteA4: {
      height: A4_NOTE_BOX.height + 20,
      padding: 10,
      borderRadius: Radius.sm,
      backgroundColor: Colors.panel2,
      overflow: 'hidden',
    },
    tr: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      paddingVertical: Spacing.one,
      borderBottomWidth: 1,
      borderColor: Colors.line,
    },
    th: {
      paddingTop: 0,
    },
    c1: { width: '30%' },
    c2: { flex: 1 },
    c3: { width: '20%' },
  }),
);
