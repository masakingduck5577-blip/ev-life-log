import { Linking, Pressable, StyleSheet, View } from 'react-native';

import geoMeta from '../../assets/geo/meta.json';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Colors, MinTouch, Spacing } from '@/constants/theme';
import { CO2, CO2_CHECKED_ON, CO2_SOURCES } from '@/data/co2';
import { CHARGERS, SIM } from '@/data/simulator';
import { formatIsoDate } from '@/lib/format';

type Source = { label: string; url?: string | null };

/** 充電スポットの出典ごとの件数と、いちばん新しい確認日 */
const CHARGER_SOURCES = Object.values(
  CHARGERS.reduce<Record<string, { name: string; url: string | null; count: number; checkedAt: string }>>((acc, c) => {
    const s = (acc[c.source] ??= { name: c.source, url: c.sourceUrl, count: 0, checkedAt: c.checkedAt });
    s.count++;
    if (c.checkedAt > s.checkedAt) s.checkedAt = c.checkedAt;
    return acc;
  }, {}),
).sort((a, b) => b.count - a.count);

const latest = (dates: (string | null | undefined)[]) => dates.filter((d): d is string => !!d).sort().pop() ?? null;
const date = (d: string | null) => (d ? formatIsoDate(d) : '不明');

/** データについて：アプリで使っているデータの出典と確認日 */
export default function DataSourcesScreen() {
  const national = SIM.subsidy.national;
  const localChecked = latest(SIM.subsidy.local.map((l) => l.checkedAt));

  return (
    <Screen title="データについて" lead="このアプリで使っているデータの出典と、確かめた日です。" back>
      <Item
        title="充電スポット"
        checked={latest(CHARGER_SOURCES.map((s) => s.checkedAt))}
        note="最新の情報は、各充電サービスのアプリで確かめてください。"
        sources={CHARGER_SOURCES.map((s) => ({ label: `${s.name}（${s.count}件）`, url: s.url }))}
      />
      <Item
        title="国の補助金"
        checked={national.checkedAt}
        note="次世代自動車振興センターの「銘柄ごとの補助金交付額」。先着順で、予算に達すると終了します。"
        sources={[
          { label: '補助金の案内', url: national.sources.page ?? national.url },
          { label: '銘柄ごとの補助金交付額（PDF）', url: national.sources.table },
        ]}
      />
      <Item
        title="市区町村の補助金"
        checked={localChecked}
        note="各市区町村の公式ページで確かめた内容です。受付状況は変わるので、公式ページで確かめてください。"
        sources={SIM.subsidy.local.filter((l) => l.url).map((l) => ({ label: l.name, url: l.url }))}
      />
      <Item
        title="CO2の計算"
        checked={CO2_CHECKED_ON}
        note={`ガソリン ${CO2.gasolineKgPerL}kg/L、電気 ${CO2.electricityKgPerKWh}kg/kWh（全国平均）で計算した概算です。比べるガソリン車の燃費は、費用の計算と同じです。`}
        sources={[
          { label: 'ガソリンの係数（環境省 算定方法・排出係数一覧）', url: CO2_SOURCES.gasoline },
          { label: '電気の係数（環境省 電気事業者別排出係数 R6年度実績）', url: CO2_SOURCES.electricity },
          { label: 'スギ1本が1年に吸収する量 8.8kg（林野庁）', url: CO2_SOURCES.sugi },
          { label: '家庭1世帯のCO2 年2.47t（環境省）', url: CO2_SOURCES.home },
        ]}
      />
      <Item
        title="EVの性能・価格、電気代・ガソリン代"
        note="Web 版シミュレーターと同じ値を使っています。"
        sources={[{ label: 'EV Life シミュレーター', url: SIM.source.repo }]}
      />
      <Item
        title="線路・駅・高速道路（電車と車の見分け）"
        checked={geoMeta.fetchedAt.slice(0, 10)}
        note={`${geoMeta.attribution}。ライセンス：${geoMeta.license}`}
        sources={[{ label: 'OpenStreetMap の著作権とライセンス', url: geoMeta.copyright }]}
      />
      <Item title="地図" sources={[{ label: '地理院タイル（国土地理院）', url: 'https://maps.gsi.go.jp/development/ichiran.html' }]} />
    </Screen>
  );
}

function Item({ title, checked, note, sources }: { title: string; checked?: string | null; note?: string; sources: Source[] }) {
  return (
    <Section title={title}>
      {checked !== undefined ? <ThemedText>確認日：{date(checked)}</ThemedText> : null}
      {note ? <ThemedText color="sub">{note}</ThemedText> : null}
      <View>
        {sources.map((s) =>
          s.url ? (
            <Pressable
              key={s.label}
              role="link"
              onPress={() => void Linking.openURL(s.url!)}
              style={({ pressed }) => [styles.link, pressed && { opacity: 0.7 }]}>
              <ThemedText color="ev" style={styles.linkText}>
                {s.label}
              </ThemedText>
            </Pressable>
          ) : (
            <ThemedText key={s.label} style={styles.plain}>
              {s.label}
            </ThemedText>
          ),
        )}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  link: {
    minHeight: MinTouch,
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderColor: Colors.line,
  },
  linkText: {
    textDecorationLine: 'underline',
  },
  plain: {
    paddingVertical: Spacing.two,
  },
});
