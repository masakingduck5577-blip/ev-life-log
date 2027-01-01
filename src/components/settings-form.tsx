import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { resolveCalc } from '@/analysis/model';
import { EVS, fuelReference, MODEL, PARAMS } from '@/data/simulator';
import { Colors, MinTouch, Radius, Spacing, themed } from '@/constants/theme';
import { formatFuelEconomy } from '@/lib/format';
import { ELEC_PLAN_NAME, ELEC_PLAN_ORDER, usingTrial, type CarType, type ElecPlan, type UserSettings } from '@/recording/settings';

import { Choice } from './button';
import { Icon } from './icon';
import { Select } from './select';
import { ThemedText } from './themed-text';

const EV_OPTIONS = Object.entries(EVS).map(([value, e]) => ({ value, label: e.name }));

const PLANS: { value: ElecPlan; title: string; note: string }[] = [
  ...ELEC_PLAN_ORDER.map((k) => ({
    value: k,
    title: `${ELEC_PLAN_NAME[k]}（${MODEL.elec.plans[k].price}円/kWh）`,
    note: MODEL.elec.plans[k].note,
  })),
  { value: 'custom', title: '自分で入力', note: '調整額・再エネ賦課金を含めた最終の単価' },
];

type Props = {
  carType: CarType;
  value: UserSettings;
  onChange: (patch: Partial<UserSettings>) => void;
  /** はじめの入力では車種をプルダウンにして、料金の詳細は省く */
  compact?: boolean;
  /** 初期設定のみ、EV選択と燃費の間に現在の車の種別を表示する */
  currentCarField?: React.ReactNode;
};

/** 初期設定と、設定画面（EVに乗っている人の E1 を含む） */
export function SettingsForm({ carType, value, onChange, compact, currentCarField }: Props) {
  const ownEv = carType === 'ownEv';
  const evLabel = ownEv ? '乗っているEV' : '検討中のEV';
  const rival = fuelReference(value.evKey, carType === 'hv' ? 'hv' : 'gas');
  const { homeKw, gasReal } = resolveCalc(value.trial);
  const estimated = formatFuelEconomy(rival.kmPerL * gasReal);
  const [resetFuel, setResetFuel] = useState(0);
  const fuelEstimateChoice = (
    <Choice
      title={ownEv ? '目安を使う（同じくらいの大きさの車）' : '分からない'}
      compact={compact}
      selected={value.gasKmPerL == null}
      onPress={() => {
        setResetFuel((n) => n + 1);
        onChange({ gasKmPerL: null, gasFeKind: 'real' });
      }}
    />
  );

  return (
    <View style={compact ? styles.setupForm : styles.form}>
      {compact ? (
        <>
          <View style={styles.field}>
            <ThemedText type="bold" color="navy">{evLabel}</ThemedText>
            <Select compact label={evLabel} value={value.evKey} options={EV_OPTIONS} onChange={(evKey) => onChange({ evKey })} />
          </View>
          {currentCarField}
        </>
      ) : (
        <Group
          title={ownEv ? '乗っているEV' : carType === 'loanerEv' ? '借りているEV' : '検討中のEV'}
          uses="電気の量・電気代・充電の回数・電池の残りの計算に使います">
          {Object.entries(EVS).map(([key, e]) => (
            <Choice
              key={key}
              title={e.name}
              image={e.photo}
              selected={value.evKey === key}
              onPress={() => onChange({ evKey: key })}
            />
          ))}
        </Group>
      )}

      {!ownEv || !compact ? (
        <Group title={ownEv ? '比べるガソリン車の燃費' : '今の車の燃費'} uses={compact ? undefined : 'ガソリン代と給油の回数の計算に使います'}>
          {!compact ? fuelEstimateChoice : null}
          <NumberField
            key={resetFuel}
            prominent={compact}
            label="ふだんの実燃費（km/L）"
            hint={compact ? undefined : '車のメーターなどに表示される平均燃費'}
            value={value.gasKmPerL}
            placeholder={carType === 'hv' ? '例：22' : '例：15'}
            onChange={(n) => onChange({ gasKmPerL: n, gasFeKind: 'real' })}
          />
          {compact ? fuelEstimateChoice : (
            <ThemedText type="note" color="sub">
              {value.gasKmPerL == null
                ? `${rival.name}のカタログ燃費（${rival.kmPerL}km/L）を参考に、${Math.round(gasReal * 100)}%の${estimated}で試算します。`
                : '入力した実燃費をそのまま使います。'}
            </ThemedText>
          )}
        </Group>
      ) : null}

      {!compact ? (
        <>
          <ThemedText color="sub">
            {`この診断では、自宅で普通充電（${homeKw}kW）ができると想定します。外出先の充電は含みません。`}
          </ThemedText>
          <PriceForm value={value} onChange={onChange} />
        </>
      ) : null}
    </View>
  );
}

/**
 * 料金（自宅の電気料金の選択と、ガソリン代の入力だけ）。設定画面と「ガソリン代・電気料金を変更する」で使う。
 * 料金の詳しい説明は「データについて」と「計算のしかた」に書く。plain：項目の下の「〜に使います」も出さない
 */
export function PriceForm({ value, onChange, plain }: Pick<Props, 'value' | 'onChange'> & { plain?: boolean }) {
  return (
    <View style={styles.form}>
      {usingTrial(value) ? (
        <ThemedText type="note" color="sub">「計算のしかた」で試しに変えた値のほうを使っています。</ThemedText>
      ) : null}
      <Group title="自宅の電気料金" hint="東京電力 関東エリアの料金を参考にした目安です" uses={plain ? undefined : '電気代（家で充電した分）の計算に使います'}>
        {PLANS.map((p) => (
          <Choice key={p.value} title={p.title} selected={value.elecPlan === p.value} onPress={() => onChange({ elecPlan: p.value })} />
        ))}
        {value.elecPlan === 'custom' ? (
          <NumberField
            label="単価（円/kWh、小数可）"
            value={value.elecPrice}
            placeholder={`空欄なら ${PARAMS.homeKwhPrice}`}
            allowZero
            onChange={(n) => onChange({ elecPrice: n })}
          />
        ) : null}
      </Group>
      <Group title="ガソリン代" uses={plain ? undefined : 'ガソリン代の計算に使います'}>
        <NumberField
          label="ガソリン（円/L）"
          value={value.gasPrice}
          placeholder={String(PARAMS.gasPrice)}
          onChange={(n) => onChange({ gasPrice: n ?? PARAMS.gasPrice })}
        />
      </Group>
    </View>
  );
}

/** 入力の1項目。uses：その値がどの結果に使われるか（項目の下に1行で出す） */
function Group({ title, hint, uses, children }: { title: string; hint?: string; uses?: string; children: React.ReactNode }) {
  return (
    <View style={styles.group} role="radiogroup" aria-label={title}>
      <ThemedText type="heading">{title}</ThemedText>
      {hint ? (
        <ThemedText type="note" color="sub">
          {hint}
        </ThemedText>
      ) : null}
      {children}
      {uses ? (
        <View style={styles.uses}>
          <Icon sf="arrow.turn.down.right" md="subdirectory_arrow_right" size={16} color={Colors.navy} />
          <ThemedText type="note" style={styles.usesText}>
            {uses}
          </ThemedText>
        </View>
      ) : null}
    </View>
  );
}

/** 数の入力。空欄は未入力（null）。0以下（allowZero なら負）・max より大きい・数でないものは、エラーを出して値を変えない */
export function NumberField({
  label,
  hint,
  prominent,
  value,
  placeholder,
  allowZero,
  max,
  onChange,
}: {
  label: string;
  hint?: string;
  prominent?: boolean;
  value: number | null;
  placeholder: string;
  allowZero?: boolean;
  max?: number;
  onChange: (n: number | null) => void;
}) {
  const [text, setText] = useState(value != null ? String(value) : '');
  const [error, setError] = useState<string | null>(null);
  return (
    <View style={styles.field}>
      <ThemedText type={prominent ? 'bold' : 'note'} color={prominent ? 'ink' : 'sub'}>
        {label}
        {hint ? `（${hint}）` : ''}
      </ThemedText>
      <TextInput
        value={text}
        onChangeText={(t) => {
          setText(t);
          const s = t.trim();
          if (s === '') {
            setError(null);
            onChange(null);
            return;
          }
          const n = /^\d*\.?\d+$|^\d+\.$/.test(s) ? parseFloat(s) : NaN;
          const ok = Number.isFinite(n) && (allowZero ? n >= 0 : n > 0) && (max == null || n <= max);
          setError(
            ok
              ? null
              : max != null && n > max
                ? `${max}以下の数を入れてください`
                : allowZero
                  ? '0以上の数を入れてください'
                  : '0より大きい数を入れてください',
          );
          if (ok) onChange(n);
        }}
        inputMode="decimal"
        keyboardType="decimal-pad"
        placeholder={placeholder}
        placeholderTextColor={Colors.sub}
        aria-label={label}
        aria-invalid={!!error}
        style={[styles.input, prominent && styles.prominentInput, error ? { borderColor: Colors.warn } : null]}
      />
      {error ? (
        <ThemedText type="note" color="warn" role="alert">
          {error}（前の値のまま計算しています）
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    form: {
      gap: Spacing.four,
    },
    setupForm: { gap: 14 },
    group: {
      gap: Spacing.two,
    },
    field: {
      gap: Spacing.one,
    },
    uses: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: Spacing.one,
      paddingTop: Spacing.one,
    },
    usesText: {
      flex: 1,
      color: Colors.navy,
    },
    input: {
      minHeight: Math.max(MinTouch, 48),
      borderWidth: 1,
      borderColor: Colors.line,
      borderRadius: Radius.sm,
      paddingHorizontal: Spacing.three,
      fontSize: 16,
      color: Colors.ink,
      backgroundColor: Colors.panel,
    },
    prominentInput: {
      minHeight: 64,
      borderRadius: Radius.md,
      fontSize: 18,
    },
  }),
);
