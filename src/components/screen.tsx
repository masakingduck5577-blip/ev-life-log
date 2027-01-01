import type { ComponentRef, ReactNode, Ref } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { router } from 'expo-router';

import { BottomTabInset, Colors, MaxContentWidth, MinTouch, PreviewToolbarInset, Radius, Spacing } from '@/constants/theme';

import { Icon } from './icon';

import { ThemedText } from './themed-text';

type ScreenProps = {
  title: string;
  lead?: string;
  /** 見出しを押したとき（開発用の設定を開く隠し操作に使う） */
  onTitlePress?: () => void;
  /** 見出しの右に置くもの（記録タブの「記録中」など） */
  headerRight?: ReactNode;
  /** 初期設定では「戻る」とタイトルの右に車を表示する。 */
  headerArt?: ReactNode;
  /** 左上に「戻る」を出す */
  back?: boolean;
  /** 左上の「戻る」の文字と、押したときの動き（記録タブの「入力画面に戻る」など） */
  backLabel?: string;
  onBack?: () => void;
  /** 画面の下に固定するもの（「次へ」ボタンなど） */
  footer?: ReactNode;
  /** 下のタブがある画面。スマホでは、タブの高さの分だけ下に余白を足す（タブに隠れないように） */
  tabs?: boolean;
  /** 中身のスクロールを外から動かす（一覧から選んだとき、上の地図へ戻るなど） */
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
  children?: ReactNode;
};

/** 画面の共通の枠：見出し・説明・中身（縦にスクロール） */
export function Screen({ title, lead, onTitlePress, back, backLabel, onBack, footer, tabs, headerRight, headerArt, scrollRef, children }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(PreviewToolbarInset, insets.bottom + Spacing.three);
  const heading = (
    <ThemedText type="title" color={headerArt ? 'navy' : 'ink'} style={headerArt ? styles.artTitle : undefined}>
      {title}
    </ThemedText>
  );
  const backButton = back || onBack ? (
    <Pressable
      role="button"
      aria-label={backLabel ?? '戻る'}
      onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
      style={({ pressed }) => [styles.back, headerArt ? styles.artBack : null, pressed && { opacity: 0.7 }]}>
      <Icon sf="chevron.left" md="chevron_left" size={22} color={Colors.ev} />
      <ThemedText color="ev" style={{ fontWeight: 700 }}>{backLabel ?? '戻る'}</ThemedText>
    </Pressable>
  ) : null;
  return (
    <View
      style={[styles.safe, headerArt ? styles.white : null, {
        paddingTop: insets.top,
        paddingLeft: insets.left,
        paddingRight: insets.right,
        paddingBottom: !tabs && !footer ? PreviewToolbarInset : 0,
      }]}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.scroll,
          headerArt ? styles.artScroll : null,
          tabs && Platform.OS !== 'web' ? { paddingBottom: Spacing.five + BottomTabInset + insets.bottom } : null,
          !tabs && !footer ? { paddingBottom: Math.max(Spacing.five, insets.bottom) } : null,
        ]}>
        <View style={[styles.inner, headerArt ? styles.artInner : null]}>
          {headerArt ? (
            <View style={styles.artRow}>
              <View style={styles.artText}>{backButton}{heading}</View>
              {headerArt}
            </View>
          ) : (
            <>
              {backButton}
              <View style={styles.header}>
                <View style={styles.titleRow}>
                  {onTitlePress ? (
                    <Pressable onPress={onTitlePress} accessible={false} style={{ flexShrink: 1 }}>
                      {heading}
                    </Pressable>
                  ) : (
                    <View style={{ flexShrink: 1 }}>{heading}</View>
                  )}
                  {headerRight}
                </View>
                {lead ? <ThemedText color="sub">{lead}</ThemedText> : null}
              </View>
            </>
          )}
          {children}
        </View>
      </ScrollView>
      {footer ? (
        <View style={[styles.footer, headerArt ? styles.artFooter : null, { paddingBottom: bottom }]}>
          <View style={styles.footerInner}>{footer}</View>
        </View>
      ) : null}
    </View>
  );
}

type SectionProps = {
  title: string;
  /** 見出しの前の線のアイコン（SF Symbols / Material Symbols の名前） */
  icon?: { sf: Parameters<typeof Icon>[0]['sf']; md: Parameters<typeof Icon>[0]['md'] };
  description?: string;
  /** まだ作っていない部分に「準備中」を付ける */
  pending?: boolean;
  children?: ReactNode;
};

/** 白いパネルの区切り */
export function Section({ title, icon, description, pending, children }: SectionProps) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        {icon ? <Icon sf={icon.sf} md={icon.md} size={22} color={Colors.ev} /> : null}
        <ThemedText type="heading" style={styles.sectionTitle}>
          {title}
        </ThemedText>
        {pending ? (
          <View style={styles.pill}>
            <ThemedText type="note" color="warn" style={styles.pillText}>
              準備中
            </ThemedText>
          </View>
        ) : null}
      </View>
      {description ? <ThemedText color="sub">{description}</ThemedText> : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  white: { backgroundColor: Colors.panel },
  artScroll: { paddingTop: Spacing.one, paddingBottom: Spacing.two },
  artInner: { gap: 12 },
  artRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  artText: { alignSelf: 'flex-start', maxWidth: '66%', gap: Spacing.one },
  artTitle: { fontSize: 32, lineHeight: 42, fontWeight: 800 },
  artBack: { marginTop: 0 },
  artFooter: { paddingTop: Spacing.two, borderTopWidth: 0 },
  safe: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  scroll: {
    flexGrow: 1,
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.five,
  },
  inner: {
    width: '100%',
    maxWidth: MaxContentWidth,
    gap: Spacing.three,
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: MinTouch,
    paddingRight: Spacing.three,
    marginTop: -Spacing.three,
    marginLeft: -Spacing.one,
  },
  header: {
    gap: Spacing.two,
    marginBottom: Spacing.two,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  section: {
    backgroundColor: Colors.panel,
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radius.md,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  sectionTitle: {
    flexShrink: 1,
  },
  pill: {
    marginLeft: 'auto',
    backgroundColor: Colors.warnTint,
    borderRadius: 999,
    paddingHorizontal: Spacing.two + 2,
    paddingVertical: Spacing.half,
  },
  pillText: {
    fontWeight: 700,
  },
  footer: {
    alignItems: 'center',
    paddingTop: Spacing.three,
    paddingHorizontal: Spacing.three,
    backgroundColor: Colors.panel,
    borderTopWidth: 1,
    borderColor: Colors.line,
  },
  footerInner: {
    width: '100%',
    maxWidth: MaxContentWidth,
    gap: Spacing.two,
  },
});
