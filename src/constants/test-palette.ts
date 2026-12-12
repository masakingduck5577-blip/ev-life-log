/**
 * テストデータを表示しているときの色にするか（スマホ）。
 * 色は画面を作る前に決める必要があるので、起動のときに同期で読む（expo-sqlite の kv-store。新しいネイティブの部品はいらない）。
 * 記録の種類（本当の記録／テストデータ）が変わったら、src/lib/palette.ts が書き換えてアプリを読み込み直す。
 */
import Storage from 'expo-sqlite/kv-store';

export const TEST_PALETTE_KEY = 'ui.testPalette';

function read(): boolean {
  try {
    return Storage.getItemSync(TEST_PALETTE_KEY) === '1';
  } catch {
    return false;
  }
}

export const TEST_PALETTE = read();

export function writeTestPalette(on: boolean) {
  try {
    Storage.setItemSync(TEST_PALETTE_KEY, on ? '1' : '0');
  } catch {
    // 書けなくても、色が変わらないだけ
  }
}
