import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { Colors } from '@/constants/theme';
import { getStore } from '@/storage/store';

import { ThemedText } from './themed-text';

/** 区切りの数（1週間） */
const SEGMENTS = 7;
/** 区切りのすき間（度） */
const GAP_DEG = 3.5;
/** 伸びる時間（ミリ秒） */
const GROW_MS = 600;

const EMPTY = '#E2E9F4';
/** 最初の7日間（8日目からは内側に薄く残す） */
const FADED = '#BCD0F2';

type Props = {
  /** 数えた日数 */
  days: number;
  /** 前に開いたときの日数を覚えておく名前（データの組ごと） */
  seenKey: string;
  size?: number;
};

/**
 * 7日間のリング。数えた日だけ青で埋める（埋まったか・まだかの2つだけ）。真ん中は「6日目」。
 * 8日目からは外側にリングを足して8〜14日目を数え、最初の7日間は内側に薄く残す。
 * 開いたとき、前に開いたときから増えた区切りだけが伸びて埋まる（「視差効果を減らす」がオンなら動かさない）。
 */
export function DayRing({ days, seenKey, size = 232 }: Props) {
  const fill = useGrowingFill(days, seenKey);
  // 今の週（8日目からは2週目…）。数え終わった週の日数
  const base = Math.floor(Math.max(0, days - 1) / SEGMENTS) * SEGMENTS;
  const current = Math.max(0, Math.min(SEGMENTS, fill - base));

  const outerW = 22;
  const outerR = (size - outerW) / 2 - 1;
  const innerW = 14;
  const innerR = outerR - outerW / 2 - 8 - innerW / 2;
  const c = size / 2;

  return (
    <View style={{ width: size, height: size }} accessible accessibilityLabel={`${days}日目`} role="img">
      <Svg width={size} height={size}>
        {base > 0
          ? Array.from({ length: SEGMENTS }, (_, i) => (
              <Path key={`in${i}`} d={segmentPath(c, innerR, i, 1)} stroke={FADED} strokeWidth={innerW} fill="none" />
            ))
          : null}
        {Array.from({ length: SEGMENTS }, (_, i) => {
          const part = Math.max(0, Math.min(1, current - i));
          return (
            <G key={i}>
              <Path d={segmentPath(c, outerR, i, 1)} stroke={EMPTY} strokeWidth={outerW} fill="none" />
              {part > 0 ? <Path d={segmentPath(c, outerR, i, part)} stroke={Colors.ev} strokeWidth={outerW} fill="none" /> : null}
            </G>
          );
        })}
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
        <View style={styles.label}>
          <ThemedText style={styles.num}>{days}</ThemedText>
          <ThemedText style={styles.unit}>日目</ThemedText>
        </View>
      </View>
    </View>
  );
}

/** i 番目の区切り（上から時計回り）のうち、part（0〜1）の分の弧 */
function segmentPath(c: number, r: number, i: number, part: number): string {
  const step = 360 / SEGMENTS;
  const a0 = i * step + GAP_DEG / 2;
  const a1 = a0 + (step - GAP_DEG) * part;
  const p = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return `${(c + r * Math.cos(rad)).toFixed(2)} ${(c + r * Math.sin(rad)).toFixed(2)}`;
  };
  return `M ${p(a0)} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${p(a1)}`;
}

/** 埋める量（日数、途中は小数）。前に開いたときの日数から今の日数まで伸ばす */
function useGrowingFill(days: number, seenKey: string): number {
  const [fill, setFill] = useState<number | null>(null);
  const fillRef = useRef(0);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const store = getStore();
    const key = `ring.seen.${seenKey}`;
    void (async () => {
      const seen = fill == null ? ((await store.getSetting<number>(key).catch(() => null)) ?? 0) : fillRef.current;
      const reduce = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
      if (cancelled) return;
      const base = Math.floor(Math.max(0, days - 1) / SEGMENTS) * SEGMENTS;
      const from = Math.min(days, Math.max(seen, base));
      const set = (v: number) => {
        fillRef.current = v;
        setFill(v);
      };
      if (reduce || from >= days) set(days);
      else {
        const t0 = Date.now();
        const tick = () => {
          const t = Math.min(1, (Date.now() - t0) / GROW_MS);
          const eased = 1 - (1 - t) ** 3;
          set(from + (days - from) * eased);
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
    // fill は最初の読み込みかどうかを見るだけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, seenKey]);

  return fill ?? 0;
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  num: {
    fontSize: 56,
    lineHeight: 64,
    fontWeight: 800,
    color: Colors.navy,
  },
  unit: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: 700,
    color: Colors.navy,
    marginLeft: 2,
  },
});
