import { useEffect, useRef, useState } from 'react';

import { Screen } from '@/components/screen';
import { PriceForm } from '@/components/settings-form';
import { useRecording, useRecordingActions } from '@/recording/recording-context';
import type { UserSettings } from '@/recording/settings';

/**
 * ガソリン代・電気料金を変更する（結果のカードから開く）。自宅の電気料金の選択と、ガソリン代の入力だけ。
 * 選ぶたびに計算し直すと重いので、この画面では選んだ値を覚えておくだけにし、前の画面に戻るときにまとめて保存する（そこで計算し直す）。
 */
export default function PricesScreen() {
  const { settings } = useRecording();
  const actions = useRecordingActions();
  const [draft, setDraft] = useState<Partial<UserSettings>>({});
  const draftRef = useRef<Partial<UserSettings>>({});
  const change = (p: Partial<UserSettings>) => {
    draftRef.current = { ...draftRef.current, ...p };
    setDraft(draftRef.current);
  };

  // 画面を閉じたとき（戻るボタン・スワイプ）に保存する
  useEffect(
    () => () => {
      if (Object.keys(draftRef.current).length > 0) void actions.updateSettings(draftRef.current);
    },
    [actions],
  );

  return (
    <Screen title="ガソリン代・電気料金" back>
      <PriceForm plain value={{ ...settings, ...draft }} onChange={change} />
    </Screen>
  );
}
