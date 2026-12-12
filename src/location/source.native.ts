import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { markAlive } from '@/recording/alive-marks';
import { logBattery } from '@/recording/battery-log';
import { DEVICE_DATASET } from '@/recording/datasets';
import {
  GEOFENCE_RADIUS_M,
  INITIAL_POWER,
  onBattery,
  onGeofenceExit,
  onIdle,
  onPoints,
  STANDBY_DISTANCE_INTERVAL_M,
  type PowerAction,
  type PowerState,
  type PowerStep,
} from '@/recording/power-mode';
import { onPointsRecorded } from '@/recording/reminders';
import { getStore } from '@/storage/store';

import type { LocationPermission, LocationPoint, LocationSource, PointsListener } from './source';

/**
 * スマホ用：expo-location ＋ expo-task-manager で、画面を閉じていても位置を取る。
 *
 * 取った点は、受け取ったその場で SQLite に保存する（アプリの画面がなくても動くため）。
 * 移動の種類（CoreMotion）はまだ取れないので 'unknown' にする（別のネイティブモジュールが必要）。
 *
 * 電池を減らさないため、移動中と待機で位置の取り方を変える（決まりは src/recording/power-mode.ts）。
 * 待機中は精度を下げ、待機の場所の周りにジオフェンスを置く。出たら、すぐ移動中に戻す。
 */

export const LOCATION_TASK = 'evlifelog-location';
export const GEOFENCE_TASK = 'evlifelog-geofence';
const POWER_KEY = 'power.state';
const STANDBY_REGION = 'standby';

const listeners = new Set<PointsListener>();

function toPoint(loc: Location.LocationObject): LocationPoint {
  return {
    t: new Date(loc.timestamp).toISOString(),
    lat: loc.coords.latitude,
    lng: loc.coords.longitude,
    speed: loc.coords.speed ?? -1,
    accuracy: loc.coords.accuracy ?? -1,
    activity: 'unknown',
  };
}

/** 位置の取り方（移動中は今までと同じ。待機は精度を下げて、約200mごと） */
function updateOptions(mode: PowerState['mode']): Location.LocationTaskOptions {
  const moving = mode === 'moving';
  return {
    accuracy: moving ? Location.Accuracy.High : Location.Accuracy.Low,
    distanceInterval: moving ? 20 : STANDBY_DISTANCE_INTERVAL_M,
    activityType: moving ? Location.ActivityType.AutomotiveNavigation : Location.ActivityType.Other,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'EVライフログが移動を記録しています',
      notificationBody: '位置はスマホの中だけで計算し、外には送りません。',
      notificationColor: '#0A2540',
    },
  };
}

async function readPower(): Promise<PowerState> {
  return { ...INITIAL_POWER, ...((await getStore().getSetting<PowerState>(POWER_KEY)) ?? {}) };
}

/** 位置の取り方を、待機・移動中に合わせる */
async function applyAction(action: PowerAction, state: PowerState) {
  if (!action) return;
  if (action === 'standby' && state.standby) {
    await Location.startLocationUpdatesAsync(LOCATION_TASK, updateOptions('standby'));
    await Location.startGeofencingAsync(GEOFENCE_TASK, [
      {
        identifier: STANDBY_REGION,
        latitude: state.standby.lat,
        longitude: state.standby.lng,
        radius: GEOFENCE_RADIUS_M,
        notifyOnEnter: false,
        notifyOnExit: true,
      },
    ]);
  } else if (action === 'moving') {
    await Location.startLocationUpdatesAsync(LOCATION_TASK, updateOptions('moving'));
    if (await Location.hasStartedGeofencingAsync(GEOFENCE_TASK)) await Location.stopGeofencingAsync(GEOFENCE_TASK);
  }
}

// 位置・ジオフェンス・電池の知らせが重なっても、順番に1つずつ処理する
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

/** 電池の残りを見て、少なければ待機にする。1時間ごとに電池の記録も残す（開発用） */
async function checkBattery(state: PowerState, last: LocationPoint | null): Promise<PowerStep> {
  const level = await Battery.getBatteryLevelAsync().catch(() => -1);
  if (level < 0) return { state, action: null, points: [] };
  const charging = (await Battery.getBatteryStateAsync().catch(() => Battery.BatteryState.UNKNOWN)) === Battery.BatteryState.CHARGING;
  const step = onBattery(state, level, Date.now(), last);
  await logBattery({ t: Date.now(), level, mode: step.state.mode, charging }).catch(() => undefined);
  return step;
}

/** 状態を進めて、保存し、位置の取り方を変える */
async function commit(step: PowerStep) {
  await getStore().setSetting(POWER_KEY, step.state);
  await applyAction(step.action, step.state).catch(() => undefined);
}

async function handlePoints(raw: LocationPoint[]) {
  const step = onPoints(await readPower(), raw);
  const battery = await checkBattery(step.state, raw[raw.length - 1]);
  await commit({ ...battery, action: battery.action ?? step.action });
  const points = step.points;
  if (!points.length) return;
  await getStore().addPoints(DEVICE_DATASET, points);
  // 位置を受け取った＝記録が動いている。その日の印をつける
  await markAlive(
    points.map((p) => Date.parse(p.t)),
    'location',
  );
  // 記録のある日が増えたら、「記録がない日」のお知らせを先へ延ばす
  await onPointsRecorded(Date.parse(points[points.length - 1].t));
  listeners.forEach((l) => l(points));
}

// タスクは、アプリが起動したらすぐ（画面を作る前に）登録しておく必要がある
if (!TaskManager.isTaskDefined(LOCATION_TASK)) {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
    if (error || !data?.locations?.length) return;
    const points = data.locations.map(toPoint);
    await serial(() => handlePoints(points));
  });
}

// 待機の場所のジオフェンスから出たら、すぐに移動中に戻す
if (!TaskManager.isTaskDefined(GEOFENCE_TASK)) {
  TaskManager.defineTask<{ eventType: Location.GeofencingEventType; region: Location.LocationRegion }>(
    GEOFENCE_TASK,
    async ({ data, error }) => {
      if (error || data?.eventType !== Location.GeofencingEventType.Exit) return;
      await serial(async () => {
        await commit(onGeofenceExit(await readPower()));
        // 待機中も記録は動いている。その日の印をつける
        await markAlive([Date.now()], 'geofence');
      });
    },
  );
}

/**
 * 点が来ないときの見回り（アプリが前に出たときなど）：同じ場所に15分いたら待機にし、電池も見る。
 * 待機中も記録は動いているので、その日の印をつける
 */
async function checkIdle() {
  await serial(async () => {
    if (!(await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK))) return;
    const idle = onIdle(await readPower(), Date.now());
    const battery = await checkBattery(idle.state, null);
    await commit({ ...battery, action: battery.action ?? idle.action });
    if (battery.state.mode === 'standby') await markAlive([Date.now()], 'standby');
  });
}

export function createDeviceSource(): LocationSource {
  return {
    kind: 'device',
    async start() {
      if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
        await checkIdle();
        return;
      }
      // 始めるときは移動中から（前の待機の場所は使わない）
      await getStore().setSetting(POWER_KEY, INITIAL_POWER);
      if (await Location.hasStartedGeofencingAsync(GEOFENCE_TASK)) await Location.stopGeofencingAsync(GEOFENCE_TASK);
      await Location.startLocationUpdatesAsync(LOCATION_TASK, updateOptions('moving'));
    },
    async stop() {
      if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
        await Location.stopLocationUpdatesAsync(LOCATION_TASK);
      }
      if (await Location.hasStartedGeofencingAsync(GEOFENCE_TASK)) await Location.stopGeofencingAsync(GEOFENCE_TASK);
      await getStore().setSetting(POWER_KEY, INITIAL_POWER);
    },
    isRunning() {
      return Location.hasStartedLocationUpdatesAsync(LOCATION_TASK);
    },
    tick: checkIdle,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function toPermission(
  fg: Location.LocationPermissionResponse,
  bg: Location.LocationPermissionResponse | null,
): LocationPermission {
  if (bg?.granted) return 'always';
  if (fg.granted) return 'whenInUse';
  if (fg.status === Location.PermissionStatus.DENIED) return 'denied';
  return 'undetermined';
}

export async function getLocationPermission(): Promise<LocationPermission> {
  const fg = await Location.getForegroundPermissionsAsync();
  const bg = fg.granted ? await Location.getBackgroundPermissionsAsync() : null;
  return toPermission(fg, bg);
}

export async function requestLocationPermission(): Promise<LocationPermission> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return toPermission(fg, null);
  const bg = await Location.requestBackgroundPermissionsAsync();
  return toPermission(fg, bg);
}
