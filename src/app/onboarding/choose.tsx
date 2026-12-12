import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import type { AndroidSymbol, SFSymbol } from 'expo-symbols';

import { Icon } from '@/components/icon';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Colors, Radius, Spacing, themed } from '@/constants/theme';
import { usePermissions } from '@/lib/use-permissions';

const IS_WEB = Platform.OS === 'web';

/**
 * 2. 始め方を選ぶ：実測する（おすすめ）／テストデータで試す。この画面は紺（src/app/_layout.tsx の paletteFor）。
 * 実測は、位置とお知らせの許可を聞いてから「あなたの車」へ。テストデータは許可を聞かずに「あなたの車」へ（そこから赤ピンク）。
 */
export default function ChooseScreen() {
  const { location, notification, askAll } = usePermissions();
  const [asking, setAsking] = useState(false);
  const allowed = location === 'always' && notification === 'granted';

  const measure = async () => {
    setAsking(true);
    try {
      if (!IS_WEB && !allowed) await askAll();
    } finally {
      setAsking(false);
    }
    router.push('/onboarding/setup');
  };

  return (
    <Screen title="始め方を選ぶ" back>
      <Option
        main
        sf="car"
        md="directions_car"
        title="実測する"
        body={IS_WEB ? 'ブラウザではテストデータで動きます' : 'あなたの1週間を記録します。位置情報は「常に」を選んでください'}
        disabled={asking}
        onPress={() => void measure()}
      />
      <Option
        sf="doc.text.magnifyingglass"
        md="preview"
        title="テストデータで試す"
        body="架空の7日間で、すぐ結果を見られます"
        onPress={() => router.push({ pathname: '/onboarding/setup', params: { trial: '1' } })}
      />
    </Screen>
  );
}

function Option({
  main,
  sf,
  md,
  title,
  body,
  disabled,
  onPress,
}: {
  main?: boolean;
  sf: SFSymbol;
  md: AndroidSymbol;
  title: string;
  body: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const fg = main ? Colors.onEv : Colors.ink;
  return (
    <Pressable
      role="button"
      aria-label={`${title}。${body}`}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.card, main ? styles.main : styles.sub, (pressed || disabled) && { opacity: 0.7 }]}>
      <Icon sf={sf} md={md} size={main ? 28 : 22} color={main ? Colors.onEv : Colors.navy} />
      <View style={{ flex: 1, gap: Spacing.one }}>
        <ThemedText type={main ? 'heading' : 'bold'} style={{ color: fg }}>
          {title}
        </ThemedText>
        <ThemedText style={{ color: main ? Colors.onEv : Colors.sub }}>{body}</ThemedText>
      </View>
      <Icon sf="chevron.right" md="chevron_right" size={22} color={main ? Colors.onEv : Colors.sub} />
    </Pressable>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.three,
      borderRadius: Radius.md,
      minHeight: 64,
    },
    main: {
      backgroundColor: Colors.navy,
      paddingVertical: Spacing.five,
      paddingHorizontal: Spacing.four,
    },
    sub: {
      backgroundColor: Colors.panel,
      borderWidth: 1,
      borderColor: Colors.line,
      paddingVertical: Spacing.three,
      paddingHorizontal: Spacing.three,
    },
  }),
);
