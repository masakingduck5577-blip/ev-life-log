import { router } from 'expo-router';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import geoMeta from '../../assets/geo/meta.json';
import { LinkRow } from '@/components/link-row';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Colors, MinTouch, Spacing } from '@/constants/theme';
import { CO2, CO2_CHECKED_ON, CO2_SOURCES } from '@/data/co2';
import { CHARGER_INDEX } from '@/data/chargers';
import { HV_REFERENCES, MODEL, SIM, type ModelSource } from '@/data/simulator';
import { formatIsoDate } from '@/lib/format';
import { useRecording } from '@/recording/recording-context';
import { homePriceOf } from '@/recording/use-analysis';

type Source = { label: string; url?: string | null };

/** 充電スポットの出典ごとの件数（取り込んだ都道府県の合計） */
const prefs = CHARGER_INDEX.prefectures;
const osmCount = prefs.reduce((s, p) => s + p.osm, 0);
const empCount = prefs.reduce((s, p) => s + p.count, 0) - osmCount;
const CHARGER_SOURCES = [
  { name: `e-Mobility Power 充電スポット一覧（${prefs.map((p) => p.pref).join('・')}）`, url: 'https://www.evcharger.e-mobipower.co.jp/ia-eweb/em/charger_spot_list/', count: empCount },
  { name: 'OpenStreetMap（テスラなど）', url: 'https://www.openstreetmap.org/copyright', count: osmCount },
];
const CHARGER_CHECKED = prefs.map((p) => p.checkedOn);

const latest = (dates: (string | null | undefined)[]) => dates.filter((d): d is string => !!d).sort().pop() ?? null;
const date = (d: string | null) => (d ? formatIsoDate(d) : '不明');

/** データについて：アプリで使っているデータの出典と確認日 */
const byKind = (k: ModelSource['kind']) => MODEL.sources.filter((s) => s.kind === k).map((s) => ({ label: s.label, url: s.url }));
const effChecked = latest(Object.values(SIM.evs).map((e) => e.effChecked));

export default function DataSourcesScreen() {
  const { settings } = useRecording();
  const national = SIM.subsidy.national;
  const localChecked = latest(SIM.subsidy.local.map((l) => l.checkedAt));

  return (
    <Screen title="データについて" lead="このアプリで使っているデータの出典と、確かめた日です。" back>
      <Item
        title="充電スポット"
        checked={latest(CHARGER_CHECKED)}
        note="位置は国土地理院の住所検索と OpenStreetMap で付けました。料金は載せていません。最新の情報は、各充電サービスのアプリで確かめてください。"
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
        note={`ガソリン ${CO2.gasolineKgPerL}kg/L、電気 ${CO2.electricityKgPerKWh}kg/kWh（全国平均）で計算した概算です。比較に使う燃費は、費用の計算と同じです。`}
        sources={[
          { label: 'ガソリンの係数（環境省 算定方法・排出係数一覧）', url: CO2_SOURCES.gasoline },
          { label: '電気の係数（環境省 電気事業者別排出係数 R6年度実績）', url: CO2_SOURCES.electricity },
          { label: 'スギ1本が1年に吸収する量 8.8kg（林野庁）', url: CO2_SOURCES.sugi },
          { label: '家庭1世帯のCO2 年2.47t（環境省）', url: CO2_SOURCES.home },
        ]}
      />
      <Item
        title="メーカー公表値（EVの電費・一充電走行距離）"
        checked={effChecked}
        note="WLTCモードの交流電力量消費率（Wh/km）と一充電走行距離（km）。市街地・郊外・高速道路の個別の値ではありません。"
        sources={byKind('maker')}
      />
      <Item
        title="ハイブリッド車の目安燃費"
        note="燃費が不明な場合に限り、比較するEVの大きさや用途を参考に選んだ車種の燃費を使います。85%の補正はガソリン車と共通の仮定です。"
        sources={Object.values(HV_REFERENCES).map((car) => ({ label: `${car.name}　${car.kmPerL}km/L`, url: car.url }))}
      />
      <Item
        title="INSIGHTの急速充電"
        sources={[{ label: '最大80kW（Honda公式）', url: 'https://www.honda.co.jp/customer/auto/insight/faq/qa072/' }]}
      />
      <Item
        title="電力会社の料金（自宅の電気）"
        note={`${MODEL.elec.area}・${MODEL.elec.refLabel}。電力量料金（税込）＋燃料費調整 ${MODEL.elec.fuelAdj}円＋再エネ賦課金 ${MODEL.elec.renew}円を整数に丸め、夜間 ${MODEL.elec.plans.night.price}円・標準 ${MODEL.elec.plans.standard.price}円・多い家庭 ${MODEL.elec.plans.high.price}円としています。36円は全国平均ではありません。`}
        sources={byKind('tariff')}
      />
      <Item
        title="あなたが入れた値"
        note={`燃費：${settings.gasKmPerL != null ? `${settings.gasKmPerL}km/L（${settings.gasFeKind === 'catalog' ? 'カタログ燃費' : 'ふだんの実燃費'}）` : '分からない（比べる車のカタログ燃費 × 0.85）'}・ガソリン ${settings.gasPrice}円/L・自宅の電気 ${homePriceOf(settings)}円/kWh`}
        sources={[]}
      />
      <Item
        title="研究を参考にした独自の推定"
        note={`電費の係数（A＝1/1.15 と月別の比）と、燃費の 0.85。萌芽チームが提案する実証用の推定モデル（版 ${MODEL.version}）で、国や Honda が指定した係数・宇都宮での実測・車両の性能保証ではありません。`}
        sources={byKind('estimate')}
      />
      <Item title="参考にした資料" sources={byKind('reference')} />
      <LinkRow title="計算のしかた" description="式と前提の数値（試しに変えられる）" onPress={() => router.push('/calc')} />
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
