import { router } from 'expo-router';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Colors, MinTouch, Spacing, themed } from '@/constants/theme';
import { usePermissions } from '@/lib/use-permissions';
import type { RecordingStatus } from '@/recording/recording-context';
import { useRecording, useRecordingActions } from '@/recording/recording-context';

import { ThemedText } from './themed-text';

const IS_WEB = Platform.OS === 'web';

/**
 * 見出しの右の「記録中」のバッジ（小さな丸い印＋文字）。
 * 記録していないとき（止めた・位置の許可が「常に」でない など）は「記録していません」にし、押すと記録の再開・設定に進む。
 * 色だけで伝えないよう、文字と印の形（塗った丸／白い丸）も変える。
 */
export function RecordingBadge({ status }: { status: RecordingStatus }) {
  const { mode } = useRecording();
  const actions = useRecordingActions();
  const { location } = usePermissions();
  // ブラウザ・テストデータでは許可を見ない
  const permissionOk = IS_WEB || mode === 'test' || location == null || location === 'always';
  // お試しデータでは出さない（本当に位置を記録していると思われないように。お試しは上の帯で伝える）
  if (mode === 'test') return null;
  const on = status === 'recording' && permissionOk;

  if (on) {
    return (
      <View style={[styles.badge, styles.on]} accessible accessibilityLabel="記録中">
        <View style={[styles.dot, styles.dotOn]} />
        <ThemedText type="note" style={styles.textOn}>
          記録中
        </ThemedText>
      </View>
    );
  }

  const stopped = status === 'stopped';
  const go = () => {
    if (status === 'notStarted') router.push('/onboarding');
    else if (status === 'stopped' && mode === 'device') void actions.resumeDeviceRecording();
    else router.push('/settings');
  };
  return (
    <Pressable
      role="button"
      aria-label={stopped ? '記録停止中。押すと記録を再開します' : '記録していません。押すと設定を開きます'}
      onPress={go}
      hitSlop={8}
      style={({ pressed }) => [styles.badge, styles.off, stopped && styles.offStopped, pressed && { opacity: 0.7 }]}>
      <View style={[styles.dot, styles.dotOff, stopped && styles.dotStopped]} />
      <ThemedText type="note" style={[styles.textOff, stopped && styles.textStopped]}>
        {stopped ? '記録停止中' : '記録していません'}
      </ThemedText>
      <ThemedText type="note" style={[styles.textOff, stopped && styles.textStopped]}>
        ›
      </ThemedText>
    </Pressable>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.one + 2,
      minHeight: 32,
      paddingHorizontal: Spacing.two + 4,
      borderRadius: 999,
    },
    on: {
      backgroundColor: Colors.evTint,
    },
    off: {
      minHeight: MinTouch,
      backgroundColor: Colors.panel,
      borderWidth: 1.5,
      borderColor: Colors.navy,
    },
    dot: {
      width: 12,
      height: 12,
      borderRadius: 6,
    },
    dotOn: {
      backgroundColor: Colors.ev,
      borderWidth: 2,
      borderColor: '#FFFFFF',
    },
    dotOff: {
      borderWidth: 2,
      borderColor: Colors.navy,
    },
    textOn: {
      fontWeight: 700,
      color: Colors.ev,
    },
    textOff: {
      fontWeight: 700,
      color: Colors.navy,
    },
    // 記録を止めているときは赤い文字（色だけでなく「記録停止中」の文字でも伝える）
    offStopped: {
      borderColor: Colors.stopped,
    },
    dotStopped: {
      borderColor: Colors.stopped,
    },
    textStopped: {
      color: Colors.stopped,
    },
  }),
);
