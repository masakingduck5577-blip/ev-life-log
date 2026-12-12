import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { Colors, isTestPalette, themed } from '@/constants/theme';
import { getStore } from '@/storage/store';

import { ThemedText } from './themed-text';

/** 円が閉じる日数 */
const FULL_DAYS = 7;
/** 伸びる時間（ミリ秒） */
const GROW_MS = 600;
/** まだの部分 */
const EMPTY = '#E7EDF6';
/** 伸びた部分の色：始まり（上）は薄い紺、進むほど紺（テストデータのときは赤ピンク） */
const BASE_FROM = [0x9e, 0xb6, 0xdc];
const BASE_TO = [0x0a, 0x25, 0x40];
const TEST_FROM = [0xe9, 0xb3, 0xd2];
const TEST_TO = [0x8a, 0x0f, 0x5c];
/** 円に沿ったグラデーションの代わりに並べる短い円弧の数（1周分） */
const STEPS = 72;

type Props = {
  /** 数えた日数 */
  days: number;
  /** 前に開いたときの日数を覚えておく名前（データの組ごと） */
  seenKey: string;
  size?: number;
  /** 伸びる動きをつけない（画像にするとき） */
  still?: boolean;
};

/**
 * 日数のリング。区切りのない1本の円で、日数 ÷ 7 の長さまで伸びる（7日目で閉じ、8日目からは変えない）。
 * 伸びた部分は、始まりが薄い紺、進むほど濃い紺。端は丸い。真ん中に日数と「日目」。
 * react-native-svg では円に沿ったグラデーションが使えないので、短い円弧を並べて色を少しずつ変える。
 * 開いたとき、前に開いたときの長さから今の長さまで伸びる（「視差効果を減らす」がオンなら動かさない）。
 */
export function DayRing({ days, seenKey, size = 132, still }: Props) {
  const grown = useGrowingFill(Math.min(days, FULL_DAYS), seenKey);
  const fill = still ? Math.min(days, FULL_DAYS) : grown;
  const w = 14;
  const r = (size - w) / 2;
  const c = size / 2;
  const share = Math.max(0, Math.min(1, fill / FULL_DAYS));

  // 伸びた部分を短い円弧に分け、色を少しずつ変える（となりと少し重ねて、すき間を見せない）
  const n = Math.max(1, Math.ceil(STEPS * share));
  const arcs =
    share > 0
      ? Array.from({ length: n }, (_, i) => {
          const a0 = (i / n) * share * 360;
          const a1 = Math.min(share * 360, ((i + 1) / n) * share * 360 + 0.6);
          return { d: arcPath(c, r, a0, a1), color: colorAt((i + 0.5) / n * share) };
        })
      : [];
  const start = point(c, r, 0);
  const end = point(c, r, share * 360);

  return (
    <View style={{ width: size, height: size }} accessible accessibilityLabel={`${days}日目`} role="img">
      <Svg width={size} height={size}>
        <Circle cx={c} cy={c} r={r} stroke={EMPTY} strokeWidth={w} fill="none" />
        {arcs.map((a, i) => (
          <Path key={i} d={a.d} stroke={a.color} strokeWidth={w} fill="none" />
        ))}
        {/* 端を丸くする（閉じたあとは、始まりの丸だけ） */}
        {share > 0 && share < 1 ? <Circle cx={start.x} cy={start.y} r={w / 2} fill={colorAt(0)} /> : null}
        {share > 0 && share < 1 ? <Circle cx={end.x} cy={end.y} r={w / 2} fill={colorAt(share)} /> : null}
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
        <ThemedText style={styles.num}>{days}</ThemedText>
        <ThemedText type="note" style={styles.unit}>
          日目
        </ThemedText>
      </View>
    </View>
  );
}

/** 上から時計回りに deg 度の点 */
function point(c: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: c + r * Math.cos(rad), y: c + r * Math.sin(rad) };
}

function arcPath(c: number, r: number, a0: number, a1: number): string {
  const p0 = point(c, r, a0);
  const p1 = point(c, r, a1);
  return `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
}

/** 1周のうちの位置 u（0〜1）の色。伸びても色の並びは変わらない */
function colorAt(u: number): string {
  const FROM = isTestPalette() ? TEST_FROM : BASE_FROM;
  const TO = isTestPalette() ? TEST_TO : BASE_TO;
  const ch = FROM.map((f, i) => Math.round(f + (TO[i] - f) * Math.max(0, Math.min(1, u))));
  return `rgb(${ch.join(',')})`;
}

/** 埋める量（日数、途中は小数）。前に開いたときの日数から今の日数まで伸ばす */
function useGrowingFill(days: number, seenKey: string): number {
  const [fill, setFill] = useState<number | null>(null);
  const fillRef = useRef(0);
  const loaded = useRef(false);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const store = getStore();
    const key = `ring.seen.${seenKey}`;
    void (async () => {
      const seen = !loaded.current ? ((await store.getSetting<number>(key).catch(() => null)) ?? 0) : fillRef.current;
      loaded.current = true;
      const reduce = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
      if (cancelled) return;
      const from = Math.min(days, Math.max(0, Math.min(seen, FULL_DAYS)));
      const set = (v: number) => {
        fillRef.current = v;
        setFill(v);
      };
      if (reduce || from >= days) set(days);
      else {
        const t0 = Date.now();
        const tick = () => {
          const t = Math.min(1, (Date.now() - t0) / GROW_MS);
          set(from + (days - from) * (1 - (1 - t) ** 3));
          if (t < 1 && !cancelled) frame.current = requestAnimationFrame(tick);
        };
        set(from);
        frame.current = requestAnimationFrame(tick);
      }
      await store.setSetting(key, days).catch(() => {});
    })();
    return () => {
      cancelled = true;
      if (frame.current != null) cancelAnimationFrame(frame.current);
    };
  }, [days, seenKey]);

  return fill ?? 0;
}

const styles = themed(() =>
  StyleSheet.create({
    center: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    num: {
      fontSize: 44,
      lineHeight: 50,
      fontWeight: 800,
      color: Colors.navy,
    },
    unit: {
      color: Colors.navy,
      fontWeight: 700,
      marginTop: -2,
    },
  }),
);
