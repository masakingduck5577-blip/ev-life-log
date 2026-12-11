import { AppState, Platform } from 'react-native';

import {
  createRealClock,
  createSimClock,
  DAY_MS,
  type Clock,
  type PlaybackSpeed,
  type SimClock,
} from '@/lib/clock';
import type { AliveMark } from '@/analysis/alive';
import type { Answers, ChargeAnswer } from '@/analysis/analyze';
import type { HomeEnv } from '@/analysis/ev';
import type { LatLng } from '@/analysis/geo';
import { DEFAULT_EV, PARAMS } from '@/data/simulator';
import { jstMidnight } from '@/lib/format';
import { createReplaySource, type ReplaySource } from '@/location/replay';
import { onNotificationOpened } from '@/lib/notifications';
import { createDeviceSource, getLocationPermission, type LocationPoint, type LocationSource } from '@/location/source';
import { getStore } from '@/storage/store';

import { markAlive, renewSession } from './alive-marks';
import { DEVICE_DATASET, testDataset } from './datasets';
import { startReminders, stopReminders } from './reminders';
import { DEFAULT_SCENARIO, getScenario, type ScenarioId } from './scenarios';

/**
 * 記録の中心。時計・位置の取得元・保存をまとめて動かす。
 * 画面は useRecording()（recording-context.tsx）からこの状態を読む。
 *
 * - device：スマホで本当に記録する（本当の時計＋expo-location）
 * - test：テストデータを流す（早送りできる時計＋replay）。Web では常にこちら。
 */

export type RecordingMode = 'device' | 'test';
/** どの車で記録するか（はじめに の画面で選ぶ） */
export type CarType = 'gas' | 'loanerEv' | 'ownEv';

/** 初期設定（はじめての画面・E1） */
export type UserSettings = {
  /** 検討中のEV（EVに乗っている人は、乗っているEV） */
  evKey: string;
  /** 今の車の燃費（km/L）。null は「分からない」（比べるガソリン車のカタログ値） */
  gasKmPerL: number | null;
  homeEnv: HomeEnv;
  /** 家の電気料金：ふつう／夜が安い／単価を入れる */
  elecPlan: 'normal' | 'night' | 'custom';
  elecPrice: number;
  /** 外で使う充電サービス */
  publicService: 'hondaCharge' | 'emp' | 'dealerFree' | 'none';
  /** 住んでいる市区町村（栃木県の市町、または「栃木県の外」）。null はまだ選んでいない */
  city: string | null;
};

export const DEFAULT_SETTINGS: UserSettings = {
  evKey: DEFAULT_EV,
  gasKmPerL: null,
  homeEnv: 'have',
  elecPlan: 'normal',
  elecPrice: PARAMS.homeKwhPrice,
  publicService: 'none',
  city: null,
};

/** テストデータの日数（記録そのものは、止めるまで何日でも続ける） */
export const TEST_DATA_DAYS = 7;
/** テストデータの「最初から」「○日目へ」で始める時刻（朝6時） */
const DAY_START_OFFSET = 6 * 60 * 60 * 1000;

export type RecordingSnapshot = {
  ready: boolean;
  onboarded: boolean;
  /** アプリを開いてから、はじめの画面と入力を通ったか（保存しない。開くたびに false から） */
  entered: boolean;
  carType: CarType | null;
  mode: RecordingMode;
  /** スマホで「テストデータで試す」に切り替えられるか（Web は常にテストデータ） */
  canUseDevice: boolean;
  scenarioId: ScenarioId;
  speed: PlaybackSpeed;
  clock: Clock;
  /** 記録の始まり（ミリ秒）。まだ始めていなければ null */
  startedAt: number | null;
  /** テストデータの終わり（ミリ秒）。スマホの記録には終わりがないので null */
  endsAt: number | null;
  /** 途中で止めた時刻 */
  stoppedAt: number | null;
  pointCount: number;
  lastPoint: LocationPoint | null;
  /** 「記録が動いていた」印（スマホの記録）。null はテストデータ（記録した日はすべて数える） */
  aliveMarks: AliveMark[] | null;
  settings: UserSettings;
  /** 本人の答え（家の確認・電車かバスか・充電したか）。データの組ごと */
  answers: Answers;
  error: string | null;
  /** スマホの本番用のアプリでも「テスト操作」の欄を出すか（開発用の設定で切りかえる） */
  devTools: boolean;
};

const KEYS = {
  onboarded: 'onboarding.done',
  carType: 'onboarding.carType',
  mode: 'mode',
  scenario: 'test.scenario',
  testClock: 'test.clock',
  deviceStartedAt: 'device.startedAt',
  deviceStoppedAt: 'device.stoppedAt',
  settings: 'user.settings',
  answers: (dataset: string) => `answers.${dataset}`,
  devTools: 'dev.tools',
} as const;

type SavedTestClock = { scenarioId: ScenarioId; simTime: number; speed: PlaybackSpeed };

const IS_WEB = Platform.OS === 'web';

function endOfTestData(start: number) {
  return jstMidnight(start) + TEST_DATA_DAYS * DAY_MS;
}

class RecordingEngine {
  private store = getStore();
  private listeners = new Set<() => void>();
  private realClock = createRealClock();
  private snapshot: RecordingSnapshot = {
    ready: false,
    onboarded: false,
    entered: false,
    carType: null,
    mode: IS_WEB ? 'test' : 'device',
    canUseDevice: !IS_WEB,
    scenarioId: DEFAULT_SCENARIO,
    speed: 60,
    clock: this.realClock,
    startedAt: null,
    endsAt: null,
    stoppedAt: null,
    pointCount: 0,
    lastPoint: null,
    aliveMarks: null,
    settings: DEFAULT_SETTINGS,
    answers: {},
    error: null,
    devTools: false,
  };
  /** 受け取った点（分析に使う）。pointCount が変わったら読み直す */
  private points: LocationPoint[] = [];
  getPoints = () => this.points;

  private initPromise: Promise<void> | null = null;
  private source: LocationSource | null = null;
  private unsubscribeSource: (() => void) | null = null;
  private unsubscribeClock: (() => void) | null = null;
  // テストデータのとき
  private simClock: SimClock | null = null;
  private replay: ReplaySource | null = null;
  private data: LocationPoint[] = [];
  private lastClockSave = 0;

  /** 読み込む前の状態。サーバーで作った HTML と、ブラウザでの最初の表示をそろえるために使う */
  private readonly initialSnapshot = this.snapshot;

  /* ---------- 読む ---------- */
  getSnapshot = () => this.snapshot;
  getServerSnapshot = () => this.initialSnapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private set(patch: Partial<RecordingSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((l) => l());
  }

  private get dataset() {
    return this.snapshot.mode === 'test' ? testDataset(this.snapshot.scenarioId) : DEVICE_DATASET;
  }

  /* ---------- はじめ ---------- */
  init() {
    if (!this.initPromise) this.initPromise = this.doInit();
    return this.initPromise;
  }

  private async doInit() {
    try {
      const s = this.store;
      const onboarded = (await s.getSetting<boolean>(KEYS.onboarded)) ?? false;
      const carType = await s.getSetting<CarType>(KEYS.carType);
      const mode: RecordingMode = IS_WEB
        ? 'test'
        : ((await s.getSetting<RecordingMode>(KEYS.mode)) ?? 'device');
      const scenarioId = (await s.getSetting<ScenarioId>(KEYS.scenario)) ?? DEFAULT_SCENARIO;
      const settings = { ...DEFAULT_SETTINGS, ...(await s.getSetting<Partial<UserSettings>>(KEYS.settings)) };
      const devTools = (await s.getSetting<boolean>(KEYS.devTools)) ?? false;
      this.set({ onboarded, carType, mode, scenarioId, settings, devTools });
      await this.setUp();
      this.set({ ready: true });
      this.watchForeground();
    } catch (e) {
      this.set({ ready: true, error: String(e) });
    }
  }

  private async setUp() {
    if (this.snapshot.mode === 'test') await this.setUpTest();
    else await this.setUpDevice();
    await this.loadAnswers();
  }

  private async loadAnswers() {
    const answers = (await this.store.getSetting<Answers>(KEYS.answers(this.dataset))) ?? {};
    this.set({ answers });
  }

  private async saveAnswers(answers: Answers) {
    this.set({ answers });
    await this.store.setSetting(KEYS.answers(this.dataset), answers);
  }

  private async tearDown() {
    this.unsubscribeSource?.();
    this.unsubscribeSource = null;
    this.unsubscribeClock?.();
    this.unsubscribeClock = null;
    // スマホの記録は、テストデータに切り替えても止めない（裏で動き続ける）
    if (this.source?.kind === 'test') await this.source.stop();
    this.source = null;
    this.replay = null;
    this.simClock?.dispose();
    this.simClock = null;
    this.data = [];
    this.points = [];
  }

  /* ---------- 「記録が動いていた」印 ---------- */
  private watching = false;
  /** アプリが前に出たとき・お知らせを開いたときに、記録が動いていれば印をつける */
  private watchForeground() {
    if (this.watching || IS_WEB) return;
    this.watching = true;
    if (AppState.currentState === 'active') void this.markIfRunning('foreground');
    AppState.addEventListener('change', (s) => {
      if (s === 'active') void this.markIfRunning('foreground');
    });
    onNotificationOpened(() => void this.markIfRunning('notification'));
  }

  /** 記録中で、「常に」の許可があり、位置の取得が動いていれば、今日の印をつける */
  private async markIfRunning(source: string) {
    const { mode, startedAt, stoppedAt } = this.snapshot;
    if (mode !== 'device' || startedAt == null || stoppedAt != null) return;
    try {
      // 位置の記録が動いていなければ印をつけない。起動の印も新しくして、動いていなかった間の日を数えないようにする
      if ((await getLocationPermission()) !== 'always' || (this.source?.isRunning && !(await this.source.isRunning()))) {
        renewSession();
        return;
      }
      await markAlive([Date.now()], source);
      await this.loadAliveMarks();
    } catch {
      // 印がつけられなくても、記録は続ける
    }
  }

  private async loadAliveMarks() {
    if (this.snapshot.mode !== 'device') return;
    this.set({ aliveMarks: await this.store.getAliveMarks(DEVICE_DATASET) });
  }

  /* ---------- テストデータ ---------- */
  private async setUpTest() {
    let scenario = getScenario(this.snapshot.scenarioId);
    if (!scenario.available || !scenario.load) scenario = getScenario(DEFAULT_SCENARIO);
    this.data = scenario.load!();

    const start = Date.parse(scenario.start);
    const end = endOfTestData(start);
    const saved = await this.store.getSetting<SavedTestClock>(KEYS.testClock);
    const resume = saved && saved.scenarioId === scenario.id ? saved : null;
    const speed: PlaybackSpeed = resume?.speed ?? 60;
    const simTime = resume?.simTime ?? start + DAY_START_OFFSET;

    const clock = createSimClock({ start, end, rate: 0 });
    this.simClock = clock;
    this.replay = createReplaySource(this.data, clock);
    this.source = this.replay;
    this.unsubscribeSource = this.replay.subscribe((batch) => void this.onPoints(batch, true));
    this.unsubscribeClock = clock.subscribe(() => this.saveTestClock(false));

    this.set({
      scenarioId: scenario.id,
      speed,
      clock,
      startedAt: start,
      endsAt: end,
      stoppedAt: null,
      aliveMarks: null,
    });
    await this.rebuildTestPoints(simTime);
    if (this.snapshot.onboarded) await this.play();
  }

  /** 時計を target に合わせ、保存してある点を「target までのテストデータ」と同じにする */
  private async rebuildTestPoints(target: number) {
    const clock = this.simClock;
    const replay = this.replay;
    if (!clock || !replay) return;
    await replay.stop();
    clock.jumpTo(target);
    const now = clock.now();
    const upTo = this.data.filter((p) => Date.parse(p.t) <= now);
    const dataset = this.dataset;
    const stored = await this.store.countPoints(dataset);
    if (stored !== upTo.length) {
      await this.store.clearPoints(dataset);
      await this.store.addPoints(dataset, upTo);
    }
    replay.resumeAfter(now);
    this.points = upTo;
    this.set({
      pointCount: upTo.length,
      lastPoint: upTo.length ? upTo[upTo.length - 1] : null,
    });
    this.saveTestClock(true);
  }

  private async play() {
    const { speed } = this.snapshot;
    this.simClock?.setRate(speed === 'instant' ? 0 : speed);
    await this.replay?.start();
  }

  private saveTestClock(force: boolean) {
    const clock = this.simClock;
    if (!clock) return;
    const now = Date.now();
    if (!force && now - this.lastClockSave < 2000) return;
    this.lastClockSave = now;
    void this.store.setSetting<SavedTestClock>(KEYS.testClock, {
      scenarioId: this.snapshot.scenarioId,
      simTime: clock.now(),
      speed: this.snapshot.speed,
    });
  }

  /* ---------- スマホの記録 ---------- */
  private async setUpDevice() {
    const startedAt = await this.store.getSetting<number>(KEYS.deviceStartedAt);
    const stoppedAt = await this.store.getSetting<number>(KEYS.deviceStoppedAt);
    this.source = createDeviceSource();
    this.unsubscribeSource =
      this.source?.subscribe((batch) => void this.onPoints(batch, false)) ?? null;

    const points = await this.store.getPoints(DEVICE_DATASET);
    this.points = points;
    this.set({
      aliveMarks: await this.store.getAliveMarks(DEVICE_DATASET),
      clock: this.realClock,
      speed: 1,
      startedAt,
      endsAt: null,
      stoppedAt,
      pointCount: points.length,
      lastPoint: points.length ? points[points.length - 1] : null,
    });
    // 記録中なら、取得が動いているか確かめる（アプリを入れ直したときなど）
    if (startedAt != null && stoppedAt == null) {
      await this.source?.start().catch((e) => this.set({ error: String(e) }));
    }
  }

  /** 記録を新しく始める（それまでの記録はない） */
  private async startDeviceRecording() {
    const startedAt = Date.now();
    await this.store.clearPoints(DEVICE_DATASET);
    await this.store.clearAliveMarks(DEVICE_DATASET);
    await this.store.setSetting(KEYS.deviceStartedAt, startedAt);
    await this.store.removeSetting(KEYS.deviceStoppedAt);
    this.points = [];
    this.set({
      startedAt,
      endsAt: null,
      stoppedAt: null,
      pointCount: 0,
      lastPoint: null,
    });
    await startReminders(startedAt);
    try {
      await this.source?.start();
      await this.markIfRunning('start');
    } catch (e) {
      this.set({ error: String(e) });
    }
  }

  /**
   * 止めた記録を、続きから再開する。それまでの点と印は消さない。
   * 止めていた間の日は数えない（起動の印を新しくするので、間の日をはさんで数えない）
   */
  async resumeDeviceRecording() {
    const { mode, startedAt, stoppedAt } = this.snapshot;
    if (mode !== 'device' || startedAt == null || stoppedAt == null) return;
    renewSession();
    await this.store.removeSetting(KEYS.deviceStoppedAt);
    this.set({ stoppedAt: null, error: null });
    await startReminders(startedAt);
    try {
      await this.source?.start();
      await this.markIfRunning('start');
    } catch (e) {
      this.set({ error: String(e) });
    }
  }

  /* ---------- 点を受け取る ---------- */
  private async onPoints(batch: LocationPoint[], save: boolean) {
    // スマホの点は、バックグラウンドのタスクがすでに保存している
    if (save) await this.store.addPoints(this.dataset, batch);
    this.points = this.points.concat(batch);
    this.set({
      pointCount: this.snapshot.pointCount + batch.length,
      lastPoint: batch[batch.length - 1],
    });
    // スマホの点は、タスクが印もつけている。読み直す
    if (!save) await this.loadAliveMarks();
  }

  /* ---------- 操作 ---------- */
  async completeOnboarding(carType: CarType) {
    await this.init();
    await this.store.setSetting(KEYS.onboarded, true);
    await this.store.setSetting(KEYS.carType, carType);
    this.set({ onboarded: true, entered: true, carType });
    if (this.snapshot.mode === 'test') await this.play();
    // 記録がなければ新しく始める。止めた記録があれば、消さずに続きから再開する
    else if (this.snapshot.startedAt == null) await this.startDeviceRecording();
    else if (this.snapshot.stoppedAt != null) await this.resumeDeviceRecording();
  }

  /** はじめの画面からやり直す（記録も消す。開発用の画面からだけ） */
  async resetOnboarding() {
    await this.init();
    await this.store.setSetting(KEYS.onboarded, false);
    await this.saveAnswers({});
    this.set({ onboarded: false });
    if (this.snapshot.mode === 'test') {
      this.simClock?.setRate(0);
      await this.rebuildTestPoints(Date.parse(getScenario(this.snapshot.scenarioId).start) + DAY_START_OFFSET);
    } else {
      await this.source?.stop();
      await stopReminders();
      await this.store.removeSetting(KEYS.deviceStartedAt);
      await this.store.removeSetting(KEYS.deviceStoppedAt);
      await this.store.clearPoints(DEVICE_DATASET);
      await this.store.clearAliveMarks(DEVICE_DATASET);
      this.points = [];
      this.set({ startedAt: null, endsAt: null, stoppedAt: null, pointCount: 0, lastPoint: null, aliveMarks: [] });
    }
  }

  async stopDeviceRecording() {
    if (this.snapshot.mode !== 'device') return;
    await this.source?.stop();
    await stopReminders();
    const stoppedAt = Date.now();
    await this.store.setSetting(KEYS.deviceStoppedAt, stoppedAt);
    // 止めていた間の日を、前後の印ではさんで数えないように
    renewSession();
    this.set({ stoppedAt });
  }

  /** スマホだけ：本当の記録 ⇔ テストデータ */
  async setMode(mode: RecordingMode) {
    if (IS_WEB || mode === this.snapshot.mode) return;
    await this.init();
    await this.tearDown();
    await this.store.setSetting(KEYS.mode, mode);
    this.set({ mode, pointCount: 0, lastPoint: null });
    await this.setUp();
  }

  async setScenario(id: ScenarioId) {
    const scenario = getScenario(id);
    if (!scenario.available || id === this.snapshot.scenarioId) return;
    await this.tearDown();
    await this.store.setSetting(KEYS.scenario, id);
    this.set({ scenarioId: id });
    // シナリオに合わせて、家で充電できるか・どの車で記録するかを変える
    await this.updateSettings({ homeEnv: scenario.homeEnv });
    const { carType } = this.snapshot;
    const nextCar: CarType = scenario.carType === 'ownEv' ? 'ownEv' : carType === 'ownEv' ? 'gas' : (carType ?? 'gas');
    if (nextCar !== carType) {
      await this.store.setSetting(KEYS.carType, nextCar);
      this.set({ carType: nextCar });
    }
    await this.setUpTest();
    await this.loadAnswers();
  }

  /* ---------- 設定と答え ---------- */
  async updateSettings(patch: Partial<UserSettings>) {
    const settings = { ...this.snapshot.settings, ...patch };
    this.set({ settings });
    await this.store.setSetting(KEYS.settings, settings);
  }

  async setDevTools(devTools: boolean) {
    await this.store.setSetting(KEYS.devTools, devTools);
    this.set({ devTools });
  }

  async setCarType(carType: CarType) {
    await this.store.setSetting(KEYS.carType, carType);
    this.set({ carType });
  }

  async answerTrip(tripId: string, value: 'car' | 'transit' | null) {
    const trips = { ...this.snapshot.answers.trips };
    if (value == null) delete trips[tripId];
    else trips[tripId] = value;
    await this.saveAnswers({ ...this.snapshot.answers, trips });
  }

  async answerCharge(stopId: string, value: ChargeAnswer | null) {
    const charges = { ...this.snapshot.answers.charges };
    if (value == null) delete charges[stopId];
    else charges[stopId] = value;
    await this.saveAnswers({ ...this.snapshot.answers, charges });
  }

  /** 家の場所の答え。at：家として固定する場所（候補から選んだ場所、または地図で選んだ場所） */
  async answerHome(confirmed: boolean | null, at?: LatLng | null) {
    await this.saveAnswers({ ...this.snapshot.answers, homeConfirmed: confirmed, homeAt: confirmed ? (at ?? null) : null });
  }

  async setSpeed(speed: PlaybackSpeed) {
    if (!this.simClock) return;
    this.set({ speed });
    if (speed === 'instant') {
      await this.rebuildTestPoints(this.snapshot.endsAt ?? this.simClock.now());
      return;
    }
    if (this.snapshot.onboarded) this.simClock.setRate(speed);
    this.saveTestClock(true);
  }

  /**
   * 記録を書き出す（開発用）。保存している位置の点と「記録が動いていた」印を JSON にする。
   * points は assets/test のテストデータと同じ形なので、そのままテストデータにできる。
   */
  async exportRecording(): Promise<string> {
    const dataset = this.dataset;
    return JSON.stringify({
      app: 'EV Life Log',
      exportedAt: new Date().toISOString(),
      dataset,
      startedAt: this.snapshot.startedAt,
      stoppedAt: this.snapshot.stoppedAt,
      alive: await this.store.getAliveMarks(dataset),
      points: await this.store.getPoints(dataset),
    });
  }

  /** テストデータの○日目（1〜7）の朝6時へ */
  async jumpToDay(day: number) {
    const { startedAt } = this.snapshot;
    if (!this.simClock || startedAt == null) return;
    if (this.snapshot.speed === 'instant') this.set({ speed: 60 });
    await this.rebuildTestPoints(jstMidnight(startedAt) + (day - 1) * DAY_MS + DAY_START_OFFSET);
    if (this.snapshot.onboarded) await this.play();
  }

  /** テストデータの終わりへ */
  async jumpToEnd() {
    const { endsAt } = this.snapshot;
    if (!this.simClock || endsAt == null) return;
    await this.rebuildTestPoints(endsAt);
  }

  /** 最初から（1日目の朝6時から） */
  async restart() {
    await this.jumpToDay(1);
  }
}

let engine: RecordingEngine | null = null;
export function getRecordingEngine() {
  if (!engine) engine = new RecordingEngine();
  return engine;
}
export type { RecordingEngine };
