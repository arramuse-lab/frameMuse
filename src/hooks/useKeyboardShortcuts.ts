import { useEffect } from 'react';
import { useBrowserStore } from '../store/useBrowserStore';
import { isPrimaryModifier } from '../utils/shortcuts';

export function useKeyboardShortcuts(): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const store = useBrowserStore.getState();
      const key = event.key.toLowerCase();
      const mod = isPrimaryModifier(event);

      if (key === 'escape') {
        if (store.find.isOpen) {
          event.preventDefault();
          store.closeFindBar();
          return;
        }
        if (store.appModalOpen) {
          event.preventDefault();
          store.closeAppModal();
          return;
        }
        if (store.activePanel !== 'none') {
          event.preventDefault();
          store.setActivePanel('none');
          return;
        }
        if (store.focusMode) {
          event.preventDefault();
          store.setFocusMode(false);
        }
        return;
      }

      if (event.ctrlKey && !event.metaKey && !event.altKey && event.key === 'Tab') {
        event.preventDefault();
        store.cycleTab(event.shiftKey ? -1 : 1);
        return;
      }

      if (!mod || event.altKey) {
        return;
      }

      if (key === 't' && !event.shiftKey) {
        event.preventDefault();
        store.openTab();
      } else if (key === 'n' && event.shiftKey) {
        event.preventDefault();
        store.openIncognitoTab();
      } else if (key === 'w' && !event.shiftKey) {
        event.preventDefault();
        store.closeTab(store.activeTabId);
      } else if (key === 'r' && !event.shiftKey) {
        event.preventDefault();
        store.reloadTab(store.activeTabId);
      } else if (key === 'l' && !event.shiftKey) {
        event.preventDefault();
        store.requestOmniboxFocus();
      } else if (key === 'f' && !event.shiftKey) {
        event.preventDefault();
        store.openFindBar();
      } else if ((key === '=' || key === '+') && !event.shiftKey) {
        event.preventDefault();
        store.stepTabZoom(store.activeTabId, 1);
      } else if (key === '-' && !event.shiftKey) {
        event.preventDefault();
        store.stepTabZoom(store.activeTabId, -1);
      } else if (key === '0' && !event.shiftKey) {
        event.preventDefault();
        store.resetTabZoom(store.activeTabId);
      } else if (key === 'h' && !event.shiftKey) {
        event.preventDefault();
        store.togglePanel('history');
      } else if (key === 'j' && !event.shiftKey) {
        event.preventDefault();
        store.togglePanel('downloads');
      } else if (key === 'b' && event.shiftKey) {
        event.preventDefault();
        store.togglePanel('bookmarks');
      } else if (key === 'a' && event.shiftKey) {
        event.preventDefault();
        store.togglePanel('cursor-agent');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
