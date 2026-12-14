import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as Updates from 'expo-updates';

// Cek update saat aplikasi dibuka dan saat kembali ke layar depan, lalu langsung pakai versi baru.
// Tidak aktif di Expo Go, mode pengembangan, dan web (Updates.isEnabled = false).
export function useAutoUpdate() {
  const { isUpdatePending } = Updates.useUpdates();

  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    let busy = false;
    const check = async () => {
      if (busy) return;
      busy = true;
      try {
        if ((await Updates.checkForUpdateAsync()).isAvailable) await Updates.fetchUpdateAsync();
      } catch {
        // tanpa internet: tetap pakai versi yang terpasang
      } finally {
        busy = false;
      }
    };
    check();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') check();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (isUpdatePending && !__DEV__) Updates.reloadAsync().catch(() => {});
  }, [isUpdatePending]);
}
