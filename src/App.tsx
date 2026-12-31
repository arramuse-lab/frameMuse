import { useEffect } from 'react';
import { AppEditorModal } from './components/AppEditorModal';
import { CursorAgentPanel } from './components/CursorAgentPanel';
import { DesktopAppsPanel } from './components/DesktopAppsPanel';
import { DownloadPanel } from './components/DownloadPanel';
import { ExtensionSidePanel } from './components/ExtensionSidePanel';
import { ExtensionsPanel } from './components/ExtensionsPanel';
import { LibraryPanel } from './components/LibraryPanel';
import { Omnibox } from './components/Omnibox';
import { SettingsPanel } from './components/SettingsPanel';
import { SidebarDock } from './components/SidebarDock';
import { ToastContainer } from './components/ToastContainer';
import { TopBar } from './components/TopBar';
import { WebViewport } from './components/WebViewport';
import { useElectronEvents } from './hooks/useElectronEvents';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useThemeSync } from './hooks/useThemeSync';
import { useBrowserStore } from './store/useBrowserStore';

export function App() {
  const hydrate = useBrowserStore((s) => s.hydrate);
  const focusMode = useBrowserStore((s) => s.focusMode);
  const activePanel = useBrowserStore((s) => s.activePanel);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useThemeSync();
  useKeyboardShortcuts();
  useElectronEvents();

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--fg-primary)]">
      {!focusMode ? (
        <>
          <TopBar />
          <Omnibox />
        </>
      ) : null}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {!focusMode ? <SidebarDock /> : null}
        <WebViewport />

        <ExtensionSidePanel />
        {activePanel === 'cursor-agent' ? <CursorAgentPanel /> : null}
        {activePanel === 'downloads' ? <DownloadPanel /> : null}
        {activePanel === 'extensions' ? <ExtensionsPanel /> : null}
        {activePanel === 'desktop-apps' ? <DesktopAppsPanel /> : null}
        {activePanel === 'history' || activePanel === 'bookmarks' ? (
          <LibraryPanel mode={activePanel} />
        ) : null}
        {activePanel === 'settings' ? <SettingsPanel /> : null}
      </div>

      <AppEditorModal />
      <ToastContainer />
    </div>
  );
}
export default App;
