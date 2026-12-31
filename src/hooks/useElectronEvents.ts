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

    const offExtensionsUpdated = bridge.onExtensionsUpdated((extensions) => {
      useBrowserStore.getState().setExtensions(extensions);
    });

    const offExtensionSidePanel = bridge.onExtensionSidePanel((event) => {
      const store = useBrowserStore.getState();
      if (event.action === 'open' && event.url) {
        store.setExtensionSidePanel({
          extensionId: event.extensionId,
          name: event.name ?? 'Side Panel Ekstensi',
          iconDataUrl: event.iconDataUrl,
          url: event.url,
          partition: event.partition,
        });
      } else if (event.action === 'close') {
        if (
          !store.extensionSidePanel ||
          store.extensionSidePanel.extensionId === event.extensionId
        ) {
          store.setExtensionSidePanel(null);
        }
      }
    });

    const offExtensionCreateTab = bridge.onExtensionCreateTab((event) => {
      useBrowserStore.getState().openTab({
        url: event.url,
        partition: event.partition,
        activate: event.active,
        isPinned: event.pinned,
        extensionCreateRequestId: event.requestId,
      });
    });

    const offExtensionTabCommand = bridge.onExtensionTabCommand((event) => {
      const store = useBrowserStore.getState();
      if (event.type === 'select') {
        store.activateTabByWebContentsId(event.webContentsId);
      } else if (event.type === 'remove') {
        store.closeTabByWebContentsId(event.webContentsId);
      } else if (event.type === 'pin') {
        store.setTabPinnedByWebContentsId(event.webContentsId, true);
      } else if (event.type === 'unpin') {
        store.setTabPinnedByWebContentsId(event.webContentsId, false);
      }
    });

    const offExtensionTabGroup = bridge.onExtensionTabGroup((event) => {
      useBrowserStore.getState().applyExtensionTabGroup(event);
    });

    const offDesktopSession = bridge.onDesktopSessionUpdated((session) => {
      useBrowserStore.getState().upsertDesktopSession(session);
    });

    const offCursorAgent = bridge.onCursorAgentState((agentState) => {
      useBrowserStore.getState().setCursorAgentState(agentState);
    });

    // Hydrate installed Chrome extensions list and Cursor Agent state immediately on startup.
    void bridge
      .listExtensions()
      .then((list) => {
        useBrowserStore.getState().setExtensions(list);
      })
      .catch(() => undefined);

    void bridge
      .getCursorAgentState()
      .then((agentState) => {
        useBrowserStore.getState().setCursorAgentState(agentState);
      })
      .catch(() => undefined);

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
      offExtensionsUpdated();
      offExtensionSidePanel();
      offExtensionCreateTab();
      offExtensionTabCommand();
      offExtensionTabGroup();
      offDesktopSession();
      offCursorAgent();
      window.clearInterval(interval);
    };
  }, []);
}
