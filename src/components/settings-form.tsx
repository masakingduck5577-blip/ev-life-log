import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import type { HomeEnv } from '@/analysis/ev';
import { EVS, GASES, MODEL, PARAMS } from '@/data/simulator';
import { Colors, MinTouch, Radius, Spacing } from '@/constants/theme';
import { usingTrial, type CarType, type ElecPlan, type UserSettings } from '@/recording/settings';

import { Choice } from './button';
import { Icon } from './icon';
import { InfoBox } from './info-box';
import { Segmented } from './segmented';
import { ThemedText } from './themed-text';

const HOME_ENV: { value: HomeEnv; title: string; short: string }[] = [
  { value: 'have', title: 'できる（充電設備がある）', short: 'できる' },
  { value: 'install', title: '設備を付ければできそう', short: '設備をつければ可能' },
  { value: 'none', title: 'できない', short: 'できない' },
];

const PLANS: { value: ElecPlan; title: string; note: string }[] = [
  ...(['night', 'standard', 'high'] as const).map((k) => ({
    value: k,
    title: `${MODEL.elec.plans[k].label}（${MODEL.elec.plans[k].price}円/kWh）`,
    note: MODEL.elec.plans[k].note,
  })),
  { value: 'custom', title: '自分で入力', note: '調整額・再エネ賦課金を含めた最終の単価' },
];

type Props = {
  carType: CarType;
  value: UserSettings;
  onChange: (patch: Partial<UserSettings>) => void;
  /** はじめの入力：燃費と自宅の充電だけにする（EVや電気料金は、あとで設定画面で選ぶ） */
  compact?: boolean;
};

/** 初期設定（はじめの2つ目の画面）と、設定画面（EVに乗っている人の E1 を含む） */
export function SettingsForm({ carType, value, onChange, compact }: Props) {
  const ownEv = carType === 'ownEv';
  const rival = GASES[EVS[value.evKey]?.rival ?? ''];

  return (
    <View style={styles.form}>
      {!compact ? (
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
      ) : null}

      {!ownEv || !compact ? (
        <Group title={ownEv ? '比べるガソリン車の燃費' : '普段の実燃費'} uses="ガソリン代と給油の回数の計算に使います">
          <Choice
            title={ownEv ? '目安を使う（同じくらいの大きさの車）' : '分からない'}
            selected={value.gasKmPerL == null}
            onPress={() => onChange({ gasKmPerL: null })}
          />
          <NumberField
            label="燃費（km/L）"
            hint="車のメーターなどに表示される平均燃費"
            value={value.gasKmPerL}
            placeholder="例：15"
            onChange={(n) => onChange({ gasKmPerL: n })}
          />
          {!compact && value.gasKmPerL != null ? (
            <Segmented
              label="入れた燃費の種類"
              options={[
                { value: 'real', title: 'ふだんの実燃費' },
                { value: 'catalog', title: 'カタログ燃費' },
              ]}
              value={value.gasFeKind ?? 'real'}
              onChange={(gasFeKind) => onChange({ gasFeKind })}
            />
          ) : null}
          <ThemedText type="note" color="sub">
            {value.gasKmPerL == null
              ? `分からないときは、${rival?.name ?? '比べる車'}のカタログ燃費（${rival?.kmPerL ?? '―'}km/L）の85%で計算します。`
              : value.gasFeKind === 'catalog'
                ? 'カタログ燃費には85%を掛けて計算します。'
                : '入れた燃費をそのまま使います（もう一度は補正しません）。'}
          </ThemedText>
        </Group>
      ) : null}

      <Group title="自宅で充電できますか" uses="家と外の充電の回数、電気代を家と外に分ける計算に使います">
        {compact ? (
          // はじめの入力では、短い言葉で並べる
          <Segmented
            label="自宅で充電できますか"
            vertical
            options={HOME_ENV.map((h) => ({ value: h.value, title: h.short }))}
            value={value.homeEnv}
            onChange={(homeEnv) => onChange({ homeEnv })}
          />
        ) : (
          HOME_ENV.map((h) => (
            <Choice
              key={h.value}
              title={h.title}
              selected={value.homeEnv === h.value}
              onPress={() => onChange({ homeEnv: h.value })}
            />
          ))
        )}
      </Group>

      {!compact ? <PriceForm value={value} onChange={onChange} /> : null}
    </View>
  );
}

/** 料金（自宅の電気・ガソリン）。結果の「料金を変更する」と設定画面で使う。全員が変えられる */
export function PriceForm({ value, onChange }: Pick<Props, 'value' | 'onChange'>) {
  const m = value.migration;
  return (
    <View style={styles.form}>
      {m ? (
        <InfoBox title="料金と計算のしかたを新しくしました">
          {`自宅の電気：${m.fromHomePrice}円/kWh → ${m.toHomePrice}円/kWh（${m.at}）。電費は${m.toModel}に変えました（前は${m.fromModel}）。入れていた燃費は「ふだんの実燃費」として使っています。`}
        </InfoBox>
      ) : null}
      {usingTrial(value) ? (
        <InfoBox title="試しに変えた値を使っています">
          「計算のしかた」の画面で前提の数値を変えています。そちらの値が、ここで選んだ料金より先に使われます。「計算のしかた」の「元に戻す」で戻せます。
        </InfoBox>
      ) : null}
      <Group
        title="自宅の電気料金"
        hint={`${MODEL.elec.area}・${MODEL.elec.refLabel}の単価を整数に丸めた目安です。基本料金の変化や、段階をまたぐ正確な請求額は含みません。`}
        uses="電気代（家で充電した分）の計算に使います">
        {PLANS.map((p) => (
          <Choice
            key={p.value}
            title={p.title}
            description={p.note}
            selected={value.elecPlan === p.value}
            onPress={() => onChange({ elecPlan: p.value })}
          />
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
        {value.homeEnv === 'none' ? (
          <ThemedText type="note" color="sub">
            家で充電できない設定なので、自宅の電気代は0円です（外の充電で計算します）。
          </ThemedText>
        ) : null}
      </Group>
      <Group title="ガソリン代" uses="ガソリン代の計算に使います">
        <NumberField
          label="ガソリン（円/L）"
          hint="固定の試算値です"
          value={value.gasPrice}
          placeholder={String(PARAMS.gasPrice)}
          onChange={(n) => onChange({ gasPrice: n ?? PARAMS.gasPrice })}
        />
      </Group>
      <ThemedText type="note" color="sub">
        {`外での充電は、${PARAMS.publicKwhPrice}円/kWh の概算で計算します（各サービスの時間課金の料金ではありません）。`}
      </ThemedText>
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
  value,
  placeholder,
  allowZero,
  max,
  onChange,
}: {
  label: string;
  hint?: string;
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
      <ThemedText type="note" color="sub">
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
        style={[styles.input, error ? { borderColor: Colors.warn } : null]}
      />
      {error ? (
        <ThemedText type="note" color="warn" role="alert">
          {error}（前の値のまま計算しています）
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.four,
  },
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
});
