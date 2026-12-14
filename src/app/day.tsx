import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { spotsNearRoute } from '@/analysis/analyze';
import type { Trip } from '@/analysis/trips';
import { formatKm } from '@/analysis/ev';
import { Button } from '@/components/button';
import { Icon } from '@/components/icon';
import { InfoBox } from '@/components/info-box';
import { chargerKindLabel, chargerMarker, isDriving, TRIP_LABEL } from '@/components/labels';
import { MapLegend } from '@/components/map-legend';
import { RouteMap } from '@/components/route-map';
import { EmptyMark } from '@/components/result-summary';
import type { MapMarker, MapPath } from '@/components/route-map.types';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Colors, MinTouch, Radius, Spacing, themed } from '@/constants/theme';
import { formatDuration, formatShortDate, formatTime, fromDateKey } from '@/lib/format';
import { getProgress, useNow, useRecording, useRecordingActions } from '@/recording/recording-context';
import { useAnalysis } from '@/recording/use-analysis';

/** 1日の画面の距離は小数1けた（移動ごとの距離を足すと、合計と合うように） */
const km1 = (km: number) => km.toFixed(1);

/** 1日の記録（/day?date=2026-11-18）：日付・距離・運転の回数 → 移動の一覧 → EVだったら（見本 v4 の C） */
export default function DayScreen() {
  const { date } = useLocalSearchParams<{ date: string }>();
  const dayStart = fromDateKey(String(date));
  const result = useAnalysis();
  const snapshot = useRecording();
  const { answers, carType, ready } = snapshot;
  const now = useNow(snapshot.clock);
  const recording = getProgress(snapshot, now).status === 'recording';
  const actions = useRecordingActions();
  const a = result?.analysis;
  const dayIndex = a?.days.findIndex((d) => d.dayStart === dayStart) ?? -1;
  const day = a && dayIndex >= 0 ? a.days[dayIndex] : null;
  // この日の経路と、経路から500m以内の充電スポット
  const spots = useMemo(() => (day ? spotsNearRoute(day.carTrips) : []), [day]);
  const paths = useMemo<MapPath[]>(
    () => (day?.trips ?? []).filter((t) => t.path.length > 1).map((t) => ({ points: t.path, kind: t.kind === 'car' ? 'car' : 'transit' })),
    [day],
  );
  const markers = useMemo<MapMarker[]>(
    () => [
      ...(a?.home ? [{ id: 'home', kind: 'home' as const, lat: a.home.lat, lng: a.home.lng, title: '家' }] : []),
      ...spots.map((s) => chargerMarker(s.charger, '通った道の近く')),
    ],
    [a, spots],
  );
  // 読み込みが終わるまでは日付を出さない（サーバーで作る HTML には ?date= がないため、最初の表示をそろえる）
  const title = ready && Number.isFinite(dayStart) ? formatShortDate(dayStart) : '1日の記録';

  if (!result || !a || !day) {
    return (
      <Screen title={title} back>
        <ThemedText color="sub">{result ? 'この日の記録はありません。' : '読み込んでいます'}</ThemedText>
      </Screen>
    );
  }

  const battery = result.analysis.ev.normal.days[dayIndex];
  const chargerStops = a.chargerStops.filter((c) => c.stop.start >= dayStart && c.stop.start < dayStart + 86400000);

  return (
    <Screen title={title} back>
      <View style={styles.summary} accessible accessibilityLabel={`${km1(day.carKm)}km、運転${day.carTrips.length}回`}>
        <ThemedText style={styles.bigKm}>{km1(day.carKm)}</ThemedText>
        <ThemedText color="sub">km</ThemedText>
        <ThemedText color="sub" style={{ marginLeft: Spacing.two }}>
          運転{day.carTrips.length}回
        </ThemedText>
      </View>

      {day.trips.length ? (
        <Section title="経路と近くの充電スポット" icon={{ sf: 'map', md: 'map' }}>
          <RouteMap label={`${title}の経路と、近くの充電スポットの地図`} fitKey={`day-${dayStart}`} height={300} paths={paths} markers={markers} />
          <MapLegend />
          <ThemedText type="note" color="sub">
            太い線は車で通った道、点線は車ではない移動です。印は、車で通った道から500m以内の充電スポットです。
          </ThemedText>
          {spots.length === 0 ? (
            <ThemedText color="sub">この日に通った道の近くに、充電スポットはありませんでした。</ThemedText>
          ) : (
            spots.slice(0, 10).map(({ charger: c }) => (
              <View key={c.id} style={styles.spotRow}>
                <ThemedText style={{ flex: 1 }}>{c.name}</ThemedText>
                <ThemedText type="note" color="sub">
                  {chargerKindLabel(c)}
                  {c.kw ? ` ${c.kw}kW` : ''}
                </ThemedText>
              </View>
            ))
          )}
        </Section>
      ) : null}

      <Section title="移動">
        {day.trips.length === 0 ? <ThemedText color="sub">この日は移動がありません。</ThemedText> : null}
        {day.trips.map((t) => (
          <TripRow
            key={t.id}
            trip={t}
            driving={isDriving(t, now, recording)}
            answer={answers.trips?.[t.id] ?? null}
            onAnswer={(v) => void actions.answerTrip(t.id, v)}
          />
        ))}
      </Section>

      {battery && day.carTrips.length ? (
        <Section title="EVだったら">
          <View style={[styles.evRow, battery.shortKm > 0 ? null : { borderBottomWidth: 0 }]}>
            <ThemedText style={{ flex: 1 }}>いちばん減ったとき</ThemedText>
            <ThemedText style={styles.evValue}>{Math.round(battery.minSoc)}%</ThemedText>
          </View>
          {battery.shortKm > 0 ? (
            <View style={[styles.evRow, { borderBottomWidth: 0, gap: Spacing.two }]}>
              <EmptyMark />
              <ThemedText type="bold" style={{ flex: 1, color: Colors.empty }}>
                足りません（あと約{formatKm(battery.shortKm)}km分）
              </ThemedText>
            </View>
          ) : null}
        </Section>
      ) : null}

      {carType === 'ownEv' && chargerStops.length ? (
        <Section title="充電スポットに止まりました" icon={{ sf: 'ev.charger', md: 'ev_station' }}>
          {chargerStops.map((cs) => (
            <ChargeQuestion
              key={cs.stop.id}
              name={cs.charger.name}
              kind={chargerKindLabel(cs.charger)}
              time={`${formatTime(cs.stop.start)}から${formatDuration(cs.stop.durationMin)}`}
              answer={answers.charges?.[cs.stop.id] ?? null}
              onAnswer={(v) => void actions.answerCharge(cs.stop.id, v)}
            />
          ))}
        </Section>
      ) : null}
    </Screen>
  );
}

/**
 * 移動の1行（時刻・種類・距離）。車の移動は、左の色の帯と「車」の札（紺地に白い文字・車のアイコン）で目立たせる。
 * 車かどうか迷った移動だけ、地図をはじめから開いて「車でしたか？」と聞く。
 * ほかの移動は確かめなくてよい：小さい文字の「地図」と「記録を変更」（車／車ではない を選び直す）だけ。
 * 変更したら「記録を変更しました」と「元に戻す」を出す。
 */
function TripRow({
  trip: t,
  driving,
  answer,
  onAnswer,
}: {
  trip: Trip;
  driving: boolean;
  answer: 'car' | 'transit' | null;
  onAnswer: (v: 'car' | 'transit' | null) => void;
}) {
  // 同じ道で同じ答えが2回続いていれば、聞かずにその答えにしている
  const auto = answer == null ? t.autoAnswer : undefined;
  const asking = t.needsAnswer && answer == null && auto == null;
  const isCar = t.kind === 'car';
  const label = driving
    ? '運転中'
    : asking
      ? `${t.guess === 'car' ? '電車' : TRIP_LABEL[t.guess]}かも`
      : answer === 'transit'
        ? '車ではない'
        : TRIP_LABEL[t.kind];
  // 地図は、迷った移動だけはじめから開く。答えたら閉じる
  const [mapOpen, setMapOpen] = useState(asking);
  // 「記録を変更」で、車／車ではない を選び直す
  const [editing, setEditing] = useState(false);
  const hasMap = !driving && t.path.length > 1;
  const answerAndClose = (v: 'car' | 'transit' | null) => {
    setMapOpen(false);
    setEditing(false);
    onAnswer(v);
  };
  // 自動の判定から、本人が変えたか（迷って聞いた移動の答えは「変更」とは言わない）
  const changed = !t.needsAnswer && answer != null && (answer === 'car') !== (t.guess === 'car');
  const choosing = asking || editing;
  return (
    <View style={[styles.trip, isCar && !asking && styles.tripCar, asking && styles.tripAsk]}>
      <View style={styles.tripHead}>
        <ThemedText color="sub" style={styles.tripTime}>
          {formatTime(t.start)}〜{driving ? '' : formatTime(t.end)}
        </ThemedText>
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <View style={[styles.kindChip, isCar && !asking ? styles.kindChipCar : null]}>
            {isCar && !asking ? <Icon sf="car.fill" md="directions_car" size={16} color={Colors.onEv} /> : null}
            <ThemedText type="bold" style={{ color: isCar && !asking ? Colors.onEv : Colors.ink }}>
              {label}
            </ThemedText>
          </View>
        </View>
        <ThemedText type="bold">{km1(t.distanceKm)}km</ThemedText>
      </View>
      {changed ? (
        <ThemedText type="note" color="sub">
          記録を変更しました（{isCar ? '車。計算に入れています' : '車ではない。計算に入れていません'}）
        </ThemedText>
      ) : null}
      {hasMap && mapOpen ? (
        <RouteMap
          label={`${formatTime(t.start)}からの移動の地図`}
          fitKey={t.id}
          height={170}
          paths={[{ points: t.path, kind: isCar ? 'car' : 'transit' }]}
          markers={[
            { id: `${t.id}-from`, kind: 'stop', lat: t.path[0].lat, lng: t.path[0].lng, title: `出発 ${formatTime(t.start)}` },
            { id: `${t.id}-to`, kind: 'stop', lat: t.path[t.path.length - 1].lat, lng: t.path[t.path.length - 1].lng, title: `到着 ${formatTime(t.end)}` },
          ]}
        />
      ) : null}
      {auto && !editing ? (
        <View style={styles.autoRow}>
          <ThemedText type="note" color="sub" style={{ flex: 1 }}>
            同じ道の前の答えから「{auto === 'car' ? '車' : '車ではない'}」にしました
          </ThemedText>
          <Button label="記録を変更" variant="secondary" onPress={() => onAnswer(auto === 'car' ? 'transit' : 'car')} />
        </View>
      ) : choosing ? (
        // 聞く枠は小さく：問いと2つのボタンを1行に
        <View style={styles.askRow}>
          <ThemedText type="bold" style={{ flexShrink: 1 }}>
            車でしたか？
          </ThemedText>
          <View style={styles.askButtons}>
            <Button label="車" variant="secondary" onPress={() => answerAndClose('car')} />
            <Button label="車ではない" variant="secondary" onPress={() => answerAndClose('transit')} />
          </View>
        </View>
      ) : null}
      {/* 小さい文字のボタン：地図・記録を変更（元に戻す） */}
      {!asking && !auto && !driving ? (
        <View style={styles.links}>
          {hasMap ? (
            <Pressable role="button" aria-expanded={mapOpen} onPress={() => setMapOpen((v) => !v)} style={styles.mapToggle}>
              <ThemedText type="note" style={styles.mapToggleText}>
                {mapOpen ? '地図を閉じる' : '地図'}
              </ThemedText>
            </Pressable>
          ) : null}
          {editing ? (
            <Pressable role="button" onPress={() => setEditing(false)} style={styles.mapToggle}>
              <ThemedText type="note" style={styles.mapToggleText}>
                やめる
              </ThemedText>
            </Pressable>
          ) : changed ? (
            <Pressable role="button" onPress={() => answerAndClose(null)} style={styles.mapToggle}>
              <ThemedText type="note" style={styles.mapToggleText}>
                元に戻す
              </ThemedText>
            </Pressable>
          ) : (
            <Pressable role="button" onPress={() => setEditing(true)} style={styles.mapToggle}>
              <ThemedText type="note" style={styles.mapToggleText}>
                記録を変更
              </ThemedText>
            </Pressable>
          )}
        </View>
      ) : null}
    </View>
  );
}

/** E2：「ここで充電しましたか？」 */
function ChargeQuestion({
  name,
  kind,
  time,
  answer,
  onAnswer,
}: {
  name: string;
  kind: string;
  time: string;
  answer: { charged: boolean; yen?: number | null } | null;
  onAnswer: (v: { charged: boolean; yen?: number | null } | null) => void;
}) {
  const [yen, setYen] = useState(answer?.yen != null ? String(answer.yen) : '');
  return (
    <View style={styles.charge}>
      <ThemedText type="bold">{name}</ThemedText>
      <ThemedText type="note" color="sub">
        {kind}・{time}
      </ThemedText>
      {answer == null ? (
        <>
          <ThemedText>ここで充電しましたか？</ThemedText>
          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Button label="した" variant="secondary" onPress={() => onAnswer({ charged: true })} />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="していない" variant="secondary" onPress={() => onAnswer({ charged: false })} />
            </View>
          </View>
        </>
      ) : (
        <>
          <ThemedText>{answer.charged ? '充電した' : '充電していない'}</ThemedText>
          {answer.charged ? (
            <View style={{ gap: Spacing.one }}>
              <ThemedText type="note" color="sub">
                払った金額（分かれば。入れると、その金額で計算します）
              </ThemedText>
              <TextInput
                value={yen}
                onChangeText={(t) => {
                  setYen(t);
                  const n = parseInt(t.replace(/[^\d]/g, ''), 10);
                  onAnswer({ charged: true, yen: Number.isFinite(n) ? n : null });
                }}
                inputMode="numeric"
                keyboardType="number-pad"
                placeholder="例：800"
                placeholderTextColor={Colors.sub}
                aria-label="払った金額（円）"
                style={styles.input}
              />
            </View>
          ) : null}
          <Button label="答えを変える" variant="secondary" onPress={() => onAnswer(null)} />
        </>
      )}
      <InfoBox>払った金額を入れなかった充電は、止めていた時間から量を推定し、目安の単価で計算します。</InfoBox>
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    mapToggle: {
      minHeight: MinTouch,
      justifyContent: 'center',
      alignSelf: 'flex-start',
    },
    mapToggleText: {
      fontWeight: 700,
      color: Colors.ev,
      textDecorationLine: 'underline',
    },
    spotRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      minHeight: MinTouch,
      borderBottomWidth: 1,
      borderColor: Colors.line,
    },
    summary: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: Spacing.one,
    },
    bigKm: {
      fontSize: 40,
      lineHeight: 48,
      fontWeight: 800,
      color: Colors.navy,
    },
    trip: {
      gap: Spacing.one,
      paddingVertical: Spacing.two,
      paddingHorizontal: Spacing.two,
      borderBottomWidth: 1,
      borderColor: Colors.line,
    },
    tripCar: {
      borderLeftWidth: 4,
      borderLeftColor: Colors.ev,
      backgroundColor: Colors.evTint,
      borderRadius: Radius.sm,
      marginTop: Spacing.one,
    },
    kindChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.one,
      paddingHorizontal: Spacing.two,
      paddingVertical: 2,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: Colors.line,
      backgroundColor: Colors.panel,
    },
    kindChipCar: {
      backgroundColor: Colors.ev,
      borderColor: Colors.ev,
    },
    tripAsk: {
      backgroundColor: Colors.evTint,
      borderRadius: Radius.sm,
    },
    tripHead: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
    },
    tripTime: {
      width: 116,
    },
    autoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
    },
    askRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
    },
    askButtons: {
      flexDirection: 'row',
      gap: Spacing.two,
      marginLeft: 'auto',
    },
    links: {
      flexDirection: 'row',
      gap: Spacing.four,
    },
    evRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 48,
      borderBottomWidth: 1,
      borderColor: Colors.line,
    },
    evValue: {
      fontSize: 22,
      lineHeight: 28,
      fontWeight: 800,
      color: Colors.navy,
    },
    row2: {
      flexDirection: 'row',
      gap: Spacing.two,
    },
    charge: {
      gap: Spacing.two,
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
  }),
);
