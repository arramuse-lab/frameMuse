import { useEffect, useState, type DragEvent, type MouseEvent } from 'react';
import {
  Copy,
  EyeOff,
  Globe,
  Loader2,
  Minus,
  Monitor,
  Pin,
  PinOff,
  Plus,
  Puzzle,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useBrowserStore } from '../store/useBrowserStore';
import type { Tab } from '../types/browser';
import { isElectronRuntime, runWindowControl } from '../utils/runtime';
import { modKeyLabel } from '../utils/shortcuts';
import { getInternalRouteKey, isDesktopAppUrl, isExtensionUrl } from '../utils/url';
import { AppIcon } from './AppIcon';

const TAB_GROUP_COLORS: Record<string, string> = {
  blue: '#2563eb',
  cyan: '#0891b2',
  green: '#16a34a',
  grey: '#64748b',
  orange: '#ea580c',
  pink: '#db2777',
  purple: '#7c3aed',
  red: '#dc2626',
  yellow: '#ca8a04',
};

interface ContextMenuState {
  tabId: string;
  x: number;
  y: number;
}

function TabGlyph({ tab }: { tab: Tab }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (tab.isLoading) {
    return <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-[var(--accent)]" />;
  }
  if (tab.isIncognito) {
    return <EyeOff className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />;
  }
  if (isDesktopAppUrl(tab.url)) {
    return <Monitor className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />;
  }
  if (isExtensionUrl(tab.url)) {
    return <Puzzle className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />;
  }
  const internalKey = getInternalRouteKey(tab.url);
  if (internalKey === 'app/docs') {
    return <AppIcon name="file-text" className="w-3.5 h-3.5 shrink-0 text-[var(--fg-secondary)]" />;
  }
  if (internalKey === 'app/mail') {
    return <AppIcon name="mail" className="w-3.5 h-3.5 shrink-0 text-[var(--fg-secondary)]" />;
  }
  if (internalKey === 'app/news') {
    return <AppIcon name="newspaper" className="w-3.5 h-3.5 shrink-0 text-[var(--fg-secondary)]" />;
  }
  if (internalKey === 'app/notes') {
    return <AppIcon name="check-square" className="w-3.5 h-3.5 shrink-0 text-[var(--fg-secondary)]" />;
  }
  if (internalKey === 'extensions') {
    return <Puzzle className="w-3.5 h-3.5 shrink-0 text-[var(--fg-secondary)]" />;
  }
  if (tab.favicon && !imgFailed) {
    return (
      <img
        src={tab.favicon}
        alt=""
        width={14}
        height={14}
        className="w-3.5 h-3.5 shrink-0 rounded-[3px] object-cover"
        onError={() => setImgFailed(true)}
      />
    );
  }
  return <Globe className="w-3.5 h-3.5 shrink-0 text-[var(--fg-muted)]" />;
}

export function TopBar() {
  const tabs = useBrowserStore((s) => s.tabs);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const workspaces = useBrowserStore((s) => s.workspaces);
  const activateTab = useBrowserStore((s) => s.activateTab);
  const openTab = useBrowserStore((s) => s.openTab);
  const openIncognitoTab = useBrowserStore((s) => s.openIncognitoTab);
  const closeTab = useBrowserStore((s) => s.closeTab);
  const duplicateTab = useBrowserStore((s) => s.duplicateTab);
  const reorderTabs = useBrowserStore((s) => s.reorderTabs);
  const togglePinTab = useBrowserStore((s) => s.togglePinTab);
  const toggleMuteTab = useBrowserStore((s) => s.toggleMuteTab);

  const [dragTabId, setDragTabId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const isElectron = isElectronRuntime();
  const isMac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || '');
  const showWindowButtons = isElectron && !isMac;
  const mod = modKeyLabel();

  useEffect(() => {
    if (!contextMenu) {
      return;
    }
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('blur', close);
    };
  }, [contextMenu]);

  const handleDragStart = (event: DragEvent<HTMLDivElement>, tabId: string) => {
    setDragTabId(tabId);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', tabId);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>, tabId: string) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dropTargetId !== tabId) {
      setDropTargetId(tabId);
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>, targetId: string) => {
    event.preventDefault();
    const sourceId = dragTabId || event.dataTransfer.getData('text/plain');
    if (sourceId && sourceId !== targetId) {
      reorderTabs(sourceId, targetId);
    }
    setDragTabId(null);
    setDropTargetId(null);
  };

  const handleContextMenu = (event: MouseEvent<HTMLDivElement>, tabId: string) => {
    event.preventDefault();
    setContextMenu({ tabId, x: event.clientX, y: event.clientY });
  };

  const activeTab = tabs.find((t) => t.id === activeTabId);
  const contextTab = contextMenu ? tabs.find((t) => t.id === contextMenu.tabId) : null;

  return (
    <header
      className="fm-drag-region relative flex h-[40px] w-full shrink-0 select-none items-end gap-1 border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)] px-2 pt-1.5"
      aria-label="Bilah Tab"
    >
      <div className={`flex min-w-0 items-center gap-1.5 pb-1.5 pr-1 ${isMac && isElectron ? 'pl-16' : ''}`}>
        <span className="hidden items-center gap-1.5 px-1.5 text-[12px] font-semibold tracking-[-0.01em] text-[var(--fg-primary)] sm:inline-flex">
          <span
            className="h-2 w-2 rounded-full bg-[var(--accent)]"
            aria-hidden="true"
          />
          frameMuse
        </span>
        {activeTab?.isIncognito ? (
          <span className="rounded px-1.5 py-0.5 text-[11px] font-medium bg-[var(--accent-soft)] text-[var(--accent)]">
            Privat
          </span>
        ) : null}
      </div>

      <div
        role="tablist"
        aria-label="Daftar tab terbuka"
        className="fm-no-drag fm-no-scrollbar flex min-w-0 flex-1 items-end gap-1 overflow-x-auto"
      >
        {tabs.map((tab) => {
          const isActive = tab.id === activeTabId;
          const isDropTarget = dropTargetId === tab.id && dragTabId !== tab.id;
          const ws = workspaces.find((w) => w.id === tab.workspaceId);

          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              draggable
              onDragStart={(e) => handleDragStart(e, tab.id)}
              onDragOver={(e) => handleDragOver(e, tab.id)}
              onDragLeave={() => setDropTargetId((cur) => (cur === tab.id ? null : cur))}
              onDrop={(e) => handleDrop(e, tab.id)}
              onDragEnd={() => {
                setDragTabId(null);
                setDropTargetId(null);
              }}
              onContextMenu={(e) => handleContextMenu(e, tab.id)}
              onClick={() => activateTab(tab.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  activateTab(tab.id);
                }
              }}
              tabIndex={0}
              title={`${tab.title}${tab.isIncognito ? ' (Privat)' : ws ? ` — ${ws.name}` : ''}`}
              className={[
                'group fm-transition relative flex h-[32px] shrink-0 cursor-pointer items-center gap-2 rounded-t-[8px] border border-b-0 px-2.5 text-[12px]',
                tab.isPinned ? 'w-[40px] justify-center px-0' : 'max-w-[210px] min-w-[112px] flex-1',
                isActive
                  ? 'border-[var(--border-hairline)] bg-[var(--bg-surface)] font-medium text-[var(--fg-primary)] shadow-[var(--shadow-sm)]'
                  : 'border-transparent bg-transparent text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)]/65 hover:text-[var(--fg-primary)]',
                isDropTarget ? 'border-l-2 border-l-[var(--accent)]' : '',
              ].join(' ')}
              style={
                tab.tabGroup
                  ? {
                      borderTopWidth: '2px',
                      borderTopColor: TAB_GROUP_COLORS[tab.tabGroup.color] ?? '#2563eb',
                    }
                  : undefined
              }
            >
              {tab.tabGroup && !tab.isPinned ? (
                <span
                  className="max-w-[60px] shrink-0 truncate rounded px-1 py-0.5 text-[9px] font-semibold text-white"
                  style={{
                    backgroundColor: TAB_GROUP_COLORS[tab.tabGroup.color] ?? '#2563eb',
                  }}
                >
                  {tab.tabGroup.title || 'Grup'}
                </span>
              ) : !tab.isIncognito && ws && !tab.isPinned ? (
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full opacity-75"
                  style={{ backgroundColor: ws.color }}
                  aria-hidden="true"
                />
              ) : null}

              <TabGlyph tab={tab} />

              {!tab.isPinned ? (
                <span className="min-w-0 flex-1 truncate">{tab.title || 'Tab Baru'}</span>
              ) : null}

              {!tab.isPinned && (tab.isAudible || tab.isMuted) ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleMuteTab(tab.id);
                  }}
                  aria-label={tab.isMuted ? 'Aktifkan suara tab' : 'Bisukan suara tab'}
                  className="fm-transition flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--fg-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]"
                >
                  {tab.isMuted ? (
                    <VolumeX className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                  )}
                </button>
              ) : null}

              {!tab.isPinned ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                  aria-label={`Tutup tab ${tab.title}`}
                  className={`fm-transition flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)] ${
                    isActive ? 'opacity-80 hover:opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                >
                  <X className="w-3 h-3" />
                </button>
              ) : null}
            </div>
          );
        })}

        <div className="mb-1 flex shrink-0 items-center gap-0.5 pl-0.5">
          <button
            type="button"
            id="btn-new-tab"
            onClick={() => openTab()}
            title={`Tab Baru (${mod}+T)`}
            aria-label="Buka tab baru"
            className="fm-transition fm-pressable flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)]"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            id="btn-new-incognito-tab"
            onClick={() => openIncognitoTab()}
            title={`Tab Privat (${mod}+Shift+N)`}
            aria-label="Buka tab privat"
            className="fm-transition fm-pressable flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)]"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {showWindowButtons ? (
        <div className="fm-no-drag mb-1 flex shrink-0 items-center gap-0.5 pl-2">
          <button
            type="button"
            onClick={() => void runWindowControl('minimize')}
            aria-label="Perkecil jendela"
            className="fm-transition flex h-7 w-8 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void runWindowControl('maximize')}
            aria-label="Perbesar jendela"
            className="fm-transition flex h-7 w-8 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => void runWindowControl('close')}
            aria-label="Tutup jendela"
            className="fm-transition flex h-7 w-8 items-center justify-center rounded-[6px] text-[var(--fg-secondary)] hover:bg-[var(--danger)] hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : null}

      {contextMenu && contextTab ? (
        <div
          role="menu"
          className="fixed z-50 w-52 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 text-[13px] text-[var(--fg-primary)] shadow-[var(--shadow-lg)]"
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 220),
            top: Math.min(contextMenu.y, window.innerHeight - 210),
          }}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              duplicateTab(contextTab.id);
              setContextMenu(null);
            }}
            className="fm-transition flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-subtle)]"
          >
            <Copy className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
            Duplikat tab
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              togglePinTab(contextTab.id);
              setContextMenu(null);
            }}
            className="fm-transition flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-subtle)]"
          >
            {contextTab.isPinned ? (
              <PinOff className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
            ) : (
              <Pin className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
            )}
            {contextTab.isPinned ? 'Lepas sematan' : 'Sematkan tab'}
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              toggleMuteTab(contextTab.id);
              setContextMenu(null);
            }}
            className="fm-transition flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-subtle)]"
          >
            {contextTab.isMuted ? (
              <Volume2 className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
            )}
            {contextTab.isMuted ? 'Aktifkan suara' : 'Bisukan tab'}
          </button>
          <div className="my-1 border-t border-[var(--border-hairline)]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              closeTab(contextTab.id);
              setContextMenu(null);
            }}
            className="fm-transition flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left text-[var(--danger)] hover:bg-[var(--danger-bg)]"
          >
            <X className="w-3.5 h-3.5" />
            Tutup tab
          </button>
        </div>
      ) : null}
    </header>
  );
}
