import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing, themed } from '@/constants/theme';
import { useFrozenSimulatorUrl } from '@/recording/use-frozen-url';
import { SIMULATOR_DIFF_NOTE } from '@/lib/simulator';

/**
 * アプリの中で開くときだけ隠すもの（Web 版シミュレーターそのものは変えない）：
 * 結果の画面の下の「相談メモを作る」「レンタカーを予約」、「充電する場所は？ 地図でくわしく」のボタン。
 * 相談メモと充電マップはアプリのタブにある。
 */
const HIDE_IN_APP_CSS = [
  '.mapguide',
  'footer.ft2',
  'footer [data-go="memo"]',
  'footer [data-go="rental"]',
  'footer [data-act="rentalGo"]',
].join(',') + '{display:none!important}';

/**
 * 結論の3つの欄（維持費・補助金・○○より安くなるのは）：スマホの幅では、値が長いと見出しが1文字ずつ縦に並ぶ。
 * 見出しは縮めず、入らないときは値を次の行（右寄せ）に送る。
 */
const FIX_IN_APP_CSS =
  '.st-grid div{flex-wrap:wrap;row-gap:4px}' +
  '.st-grid span{flex-shrink:0;max-width:100%}' +
  '.st-grid b{margin-left:auto}';

const INJECT = `(function(){if(document.getElementById('evll-app'))return;var s=document.createElement('style');s.id='evll-app';s.textContent=${JSON.stringify(HIDE_IN_APP_CSS + FIX_IN_APP_CSS)};(document.head||document.documentElement).appendChild(s);})();true;`;

/** シミュレーションタブ（iPhone・Android）：Web 版シミュレーターを WebView で開く */
export default function SimulationScreen() {
  const [failed, setFailed] = useState(false);
  const { url, changed, reload } = useFrozenSimulatorUrl();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.safe, { paddingTop: insets.top }]}>
      <View style={styles.note}>
        <ThemedText type="note" color="sub">
          充電設備の有無はこちらで選べます。{SIMULATOR_DIFF_NOTE}
        </ThemedText>
      </View>
      {changed ? (
        <View style={styles.changed}>
          <ThemedText type="note" style={{ flex: 1 }}>
            記録が進みました。
          </ThemedText>
          <Button label="最新の記録で開き直す" variant="secondary" onPress={reload} />
        </View>
      ) : null}
      {failed ? (
        <View style={styles.center}>
          <ThemedText type="heading">シミュレーターを開けませんでした</ThemedText>
          <ThemedText color="sub">インターネットにつながっているか確かめてください。</ThemedText>
        </View>
      ) : url ? (
        <WebView
          key={url}
          source={{ uri: url }}
          style={styles.web}
          injectedJavaScriptBeforeContentLoaded={INJECT}
          injectedJavaScript={INJECT}
          startInLoadingState
          renderLoading={() => (
            <View style={[StyleSheet.absoluteFill, styles.center]}>
              <ActivityIndicator color={Colors.ev} size="large" />
              <ThemedText color="sub">読み込んでいます</ThemedText>
            </View>
          )}
          onError={() => setFailed(true)}
        />
      ) : (
        <View style={styles.center}>
          <ThemedText color="sub">読み込んでいます</ThemedText>
        </View>
      )}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: Colors.panel,
    },
    web: {
      flex: 1,
      backgroundColor: Colors.panel,
    },
    note: {
      paddingHorizontal: Spacing.three,
      paddingVertical: Spacing.one,
      borderBottomWidth: 1,
      borderBottomColor: Colors.line,
    },
    changed: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.two,
      paddingHorizontal: Spacing.three,
      paddingVertical: Spacing.two,
      backgroundColor: Colors.evTint,
    },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: Spacing.two,
      padding: Spacing.four,
      backgroundColor: Colors.panel,
    },
  }),
);
