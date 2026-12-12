import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { DEFAULT_CALC, hasTrial, TRIAL_RANGE, type TrialValues } from '@/analysis/model';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { basePrices, type UserSettings } from '@/recording/settings';

import { Button } from './button';
import { NumberField } from './settings-form';
import { ThemedText } from './themed-text';

const fix = (v: number, d: number) => String(Math.round(v * 10 ** d) / 10 ** d);

/**
 * 前提の数値を試しに変える（「計算のしかた」の下）。
 * 空欄はいつもの値（あなたの入力・目安）。変えた値はこのスマホの中だけに保存し、計算全体に使う。「元に戻す」で全部消す。
 */
export function TrialForm({ settings, onChange }: { settings: UserSettings; onChange: (trial: TrialValues | null) => void }) {
  const t = settings.trial ?? {};
  const base = basePrices(settings);
  // 「元に戻す」で入力欄の文字も消すため、作り直す
  const [round, setRound] = useState(0);
  const set = (patch: TrialValues) => {
    const next: TrialValues = { ...t, ...patch };
    onChange(hasTrial(next) ? next : null);
  };
  const setMonth = (i: number, v: number | null) => {
    const season = Array.from({ length: 12 }, (_, k) => t.season?.[k] ?? null);
    season[i] = v;
    set({ season });
  };
  const d = DEFAULT_CALC;
  const r = TRIAL_RANGE;
  const socBad =
    (t.publicFrom ?? d.publicFrom) >= (t.publicTo ?? d.publicTo) && (t.publicFrom != null || t.publicTo != null);

  return (
    <View style={styles.wrap} key={round}>
      <ThemedText color="sub">
        空欄のところは、いつもの値（下の灰色の数字）で計算します。変えた値はこのスマホの中だけに保存し、記録タブや相談メモの結果にも使います。
      </ThemedText>

      <Block title="料金">
        <NumberField
          label="ガソリン（円/L）"
          value={t.gasPrice ?? null}
          placeholder={`いつもは ${fix(base.gasPrice, 1)}`}
          allowZero
          onChange={(n) => set({ gasPrice: n ?? undefined })}
        />
        <NumberField
          label="家の電気（円/kWh）"
          value={t.homePrice ?? null}
          placeholder={`いつもは ${fix(base.homePrice, 2)}`}
          allowZero
          onChange={(n) => set({ homePrice: n ?? undefined })}
        />
        <NumberField
          label="外の電気（円/kWh）"
          value={t.publicPrice ?? null}
          placeholder={`いつもは ${fix(base.publicPrice, 2)}`}
          allowZero
          onChange={(n) => set({ publicPrice: n ?? undefined })}
        />
      </Block>

      <Block title="燃費と電費の補正">
        <NumberField
          label="燃費の補正（カタログ燃費に掛ける）"
          value={t.gasReal ?? null}
          placeholder={`目安 ${fix(d.gasReal, 2)}`}
          max={r.gasReal[1]}
          onChange={(n) => set({ gasReal: n ?? undefined })}
        />
        <NumberField
          label="電費の補正（1年の平均。カタログ電費に掛ける）"
          value={t.evA ?? null}
          placeholder={`目安 ${fix(d.evA, 3)}`}
          max={r.evA[1]}
          onChange={(n) => set({ evA: n ?? undefined })}
        />
      </Block>

      <Block title="季節の係数（月ごと）" note="1より小さい月は、電気を多く使う月です（寒い冬など）。">
        <View style={styles.grid}>
          {d.season.map((s, i) => (
            <View key={i} style={styles.cell}>
              <NumberField
                label={`${i + 1}月`}
                value={t.season?.[i] ?? null}
                placeholder={fix(s, 2)}
                max={r.season[1]}
                onChange={(n) => setMonth(i, n)}
              />
            </View>
          ))}
        </View>
      </Block>

      <Block title="充電のしかた">
        <NumberField
          label="家の充電の速さ（kW）"
          value={t.homeKw ?? null}
          placeholder={`目安 ${d.homeKw}`}
          max={r.homeKw[1]}
          onChange={(n) => set({ homeKw: n ?? undefined })}
        />
        <NumberField
          label="外で充電するのは、電池が何%まで減ったとき"
          value={t.publicFrom ?? null}
          placeholder={`目安 ${d.publicFrom}`}
          allowZero
          max={r.publicFrom[1]}
          onChange={(n) => set({ publicFrom: n ?? undefined })}
        />
        <NumberField
          label="外の充電で、何%まで入れる"
          value={t.publicTo ?? null}
          placeholder={`目安 ${d.publicTo}`}
          max={r.publicTo[1]}
          onChange={(n) => set({ publicTo: n ?? undefined })}
        />
        {socBad ? (
          <ThemedText type="note" color="warn" role="alert">
            「何%まで入れる」は「何%まで減ったとき」より大きくしてください。今は目安（{d.publicFrom}%→{d.publicTo}%）で計算しています。
          </ThemedText>
        ) : null}
      </Block>

      <Button
        label="元に戻す"
        variant="secondary"
        disabled={!hasTrial(settings.trial)}
        onPress={() => {
          onChange(null);
          setRound((x) => x + 1);
        }}
      />
    </View>
  );
}

function Block({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <View style={styles.block}>
      <ThemedText type="bold">{title}</ThemedText>
      {note ? (
        <ThemedText type="note" color="sub">
          {note}
        </ThemedText>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: Spacing.three,
  },
  block: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radius.md,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  cell: {
    flexGrow: 1,
    flexBasis: 90,
  },
});
