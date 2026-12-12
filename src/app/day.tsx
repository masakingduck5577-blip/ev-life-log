import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { spotsNearRoute } from '@/analysis/analyze';
import type { Trip } from '@/analysis/trips';
import { Button } from '@/components/button';
import { InfoBox } from '@/components/info-box';
import { chargerKindLabel, chargerMarker, isDriving, TRIP_LABEL } from '@/components/labels';
import { MapLegend } from '@/components/map-legend';
import { RouteMap } from '@/components/route-map';
import type { MapMarker, MapPath } from '@/components/route-map.types';
import { TripOverride } from '@/components/trip-override';
import { Screen, Section } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Colors, MinTouch, Radius, Spacing, themed } from '@/constants/theme';
import { formatDuration, formatShortDate, formatTime, fromDateKey } from '@/lib/format';
import { getProgress, useNow, useRecording, useRecordingActions } from '@/recording/recording-context';
import { useAnalysis } from '@/recording/use-analysis';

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
      <View style={styles.summary} accessible accessibilityLabel={`${Math.round(day.carKm)}km、運転${day.carTrips.length}回`}>
        <ThemedText style={styles.bigKm}>{Math.round(day.carKm)}</ThemedText>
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
            青い線は車で通った道、点線は車ではない移動です。印は、車で通った道から500m以内の充電スポットです。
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
          <View style={styles.evRow}>
            <ThemedText style={{ flex: 1 }}>いちばん減ったとき</ThemedText>
            <ThemedText style={styles.evValue}>{Math.round(battery.minSoc)}%</ThemedText>
          </View>
          <View style={[styles.evRow, { borderBottomWidth: 0 }]}>
            <ThemedText style={{ flex: 1 }}>外での充電</ThemedText>
            <ThemedText style={styles.evValue}>{battery.publicCharges}回</ThemedText>
          </View>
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
 * 移動の1行（時刻・種類・距離）。迷った移動は、その行の中で「車／車ではない」を押して答える。
 * 車ではないと判断した移動（電車など）は、「車だった」に直せる。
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
  const label = driving ? '運転中' : asking ? `${t.guess === 'car' ? '電車' : TRIP_LABEL[t.guess]}かも` : TRIP_LABEL[t.kind];
  // 通った道は地図で見られる。「車かも」と聞いているときだけ、はじめから開き、答えたら閉じる（車・車ではないと判断した移動は閉じておく）
  const [mapOpen, setMapOpen] = useState(asking);
  const answerAndClose = (v: 'car' | 'transit' | null) => {
    setMapOpen(false);
    onAnswer(v);
  };
  return (
    <View style={[styles.trip, asking && styles.tripAsk]}>
      <View style={styles.tripHead}>
        <ThemedText color="sub" style={styles.tripTime}>
          {formatTime(t.start)}〜{driving ? '' : formatTime(t.end)}
        </ThemedText>
        <ThemedText type="bold" style={{ flex: 1 }}>
          {label}
        </ThemedText>
        <ThemedText type="bold">{t.distanceKm < 10 ? t.distanceKm.toFixed(1) : Math.round(t.distanceKm)}km</ThemedText>
      </View>
      {!driving && t.path.length > 1 ? (
        <>
          <Pressable
            role="button"
            aria-expanded={mapOpen}
            onPress={() => setMapOpen((v) => !v)}
            style={styles.mapToggle}>
            <ThemedText type="note" style={styles.mapToggleText}>
              {mapOpen ? '地図を閉じる' : '通った道を地図で確かめる'}
            </ThemedText>
          </Pressable>
          {mapOpen ? (
            <RouteMap
              label={`${formatTime(t.start)}からの移動の地図`}
              fitKey={t.id}
              height={220}
              paths={[{ points: t.path, kind: t.kind === 'car' ? 'car' : 'transit' }]}
              markers={[
                { id: `${t.id}-from`, kind: 'stop', lat: t.path[0].lat, lng: t.path[0].lng, title: `出発 ${formatTime(t.start)}` },
                { id: `${t.id}-to`, kind: 'stop', lat: t.path[t.path.length - 1].lat, lng: t.path[t.path.length - 1].lng, title: `到着 ${formatTime(t.end)}` },
              ]}
            />
          ) : null}
        </>
      ) : null}
      {auto ? (
        <View style={styles.autoRow}>
          <ThemedText type="note" color="sub" style={{ flex: 1 }}>
            同じ道の前の答えから「{auto === 'car' ? '車' : '車ではない'}」にしました
          </ThemedText>
          <Button label="ちがう" variant="secondary" onPress={() => onAnswer(auto === 'car' ? 'transit' : 'car')} />
        </View>
      ) : asking ? (
        <>
          <View style={styles.ask}>
            <View style={styles.askMark}>
              <ThemedText style={styles.askMarkText}>!</ThemedText>
            </View>
            <ThemedText type="bold">この移動は車でしたか？</ThemedText>
          </View>
          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Button label="車" variant="secondary" onPress={() => answerAndClose('car')} />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="車ではない" variant="secondary" onPress={() => answerAndClose('transit')} />
            </View>
          </View>
        </>
      ) : t.needsAnswer ? (
        <Button label="答えを直す" variant="secondary" onPress={() => onAnswer(null)} />
      ) : t.guess !== 'car' && answer === 'transit' ? (
        // 「車ではない」を確かめたあとは、説明を出さない（直したいときだけ押す）
        <Pressable role="button" onPress={() => onAnswer(null)} style={styles.mapToggle}>
          <ThemedText type="note" style={styles.mapToggleText}>
            答えを直す
          </ThemedText>
        </Pressable>
      ) : t.guess !== 'car' ? (
        <TripOverride trip={t} corrected={answer === 'car'} onChange={(v) => answerAndClose(v)} />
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
      gap: Spacing.two,
      paddingVertical: Spacing.three,
      paddingHorizontal: Spacing.two,
      borderBottomWidth: 1,
      borderColor: Colors.line,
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
    ask: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
    },
    askMark: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: Colors.ev,
      alignItems: 'center',
      justifyContent: 'center',
    },
    askMarkText: {
      color: Colors.onEv,
      fontSize: 14,
      lineHeight: 18,
      fontWeight: 800,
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
