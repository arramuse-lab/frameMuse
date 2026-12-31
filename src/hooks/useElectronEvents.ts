import { useEffect } from 'react';
import { useBrowserStore } from '../store/useBrowserStore';

export function useElectronEvents(): void {
  useEffect(() => {
    const bridge = window.frameMuse;
    if (!bridge) {
      return;
    }

    const offDownload = bridge.onDownloadUpdated((event) => {
      useBrowserStore.getState().upsertDownload(event);
      if (event.state === 'completed') {
        useBrowserStore.getState().pushToast(`Unduhan selesai: ${event.filename}`, 'success');
      }
    });

    const offOpenTab = bridge.onOpenUrlInTab((event) => {
      useBrowserStore.getState().openTab({
        url: event.url,
        partition: event.partition,
        isIncognito: event.isIncognito,
      });
    });

    const offCertError = bridge.onCertificateError((event) => {
      const store = useBrowserStore.getState();
      const matching = store.tabs.find(
        (t) => t.url === event.url || (event.url && t.url.startsWith(event.url.split('?')[0]))
      );
      const targetId = matching?.id ?? store.activeTabId;
      store.setTabError(targetId, {
        code: 'ssl',
        title: 'Sertifikat keamanan SSL bermasalah',
        description:
          'Koneksi ke situs ini tidak dapat diverifikasi. Muat ulang hanya jika Anda mempercayai jaringan dan situs tujuan.',
        url: event.url,
        detail: event.error,
      });
    });

    const pollBlocked = async () => {
      try {
        const count = await bridge.getBlockedCount();
        useBrowserStore.getState().setBlockedTrackerCount(count);
      } catch {
        // Ignore transient IPC disconnects on shutdown.
      }
    };

    void pollBlocked();
    const interval = window.setInterval(() => {
      void pollBlocked();
    }, 5000);

    return () => {
      offDownload();
      offOpenTab();
      offCertError();
      window.clearInterval(interval);
    };
  }, []);
}
