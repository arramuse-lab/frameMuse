import { useMemo, useState } from 'react';
import {
  Bookmark,
  ChevronDown,
  ChevronRight,
  Clock,
  Monitor,
  Pencil,
  Plus,
  Puzzle,
  Settings,
  Trash2,
} from 'lucide-react';
import { useBrowserStore } from '../store/useBrowserStore';
import { isDesktopAppUrl, parseDesktopAppUrl } from '../utils/url';
import { AppIcon } from './AppIcon';

export function SidebarDock() {
  const showSidebar = useBrowserStore((s) => s.settings.showSidebar);
  const workspaces = useBrowserStore((s) => s.workspaces);
  const activeWorkspaceId = useBrowserStore((s) => s.activeWorkspaceId);
  const pinnedApps = useBrowserStore((s) => s.pinnedApps);
  const tabs = useBrowserStore((s) => s.tabs);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const extensions = useBrowserStore((s) => s.extensions);

  const setActiveWorkspace = useBrowserStore((s) => s.setActiveWorkspace);
  const openTab = useBrowserStore((s) => s.openTab);
  const openDesktopAppTab = useBrowserStore((s) => s.openDesktopAppTab);
  const activateTab = useBrowserStore((s) => s.activateTab);
  const openAppModal = useBrowserStore((s) => s.openAppModal);
  const deletePinnedApp = useBrowserStore((s) => s.deletePinnedApp);
  const togglePanel = useBrowserStore((s) => s.togglePanel);

  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});
  const [filterByWorkspace, setFilterByWorkspace] = useState(false);

  const groupedApps = useMemo(() => {
    const visible = filterByWorkspace
      ? pinnedApps.filter((a) => a.workspaceId === activeWorkspaceId)
      : pinnedApps;
    const map = new Map<string, typeof visible>();
    for (const app of visible) {
      const folder = app.folder.trim() || 'Umum';
      const existing = map.get(folder) ?? [];
      existing.push(app);
      map.set(folder, existing);
    }
    return Array.from(map.entries());
  }, [pinnedApps, filterByWorkspace, activeWorkspaceId]);

  if (!showSidebar) {
    return null;
  }

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];
  const activeTab = tabs.find((t) => t.id === activeTabId);

  const handleLaunchApp = (appId: string) => {
    const app = pinnedApps.find((a) => a.id === appId);
    if (!app) {
      return;
    }
    const ws = workspaces.find((w) => w.id === app.workspaceId) ?? activeWorkspace;
    if (app.appType === 'desktop-app' || isDesktopAppUrl(app.url)) {
      const parsed = parseDesktopAppUrl(app.url);
      openDesktopAppTab({
        name: app.name,
        executablePath: app.executablePath ?? parsed?.executablePath,
        args: app.launchArgs ?? parsed?.args,
        windowTitleHint: app.windowTitleHint ?? parsed?.windowTitleHint ?? app.name,
        mode: app.desktopMode ?? parsed?.mode ?? 'interactive',
        autoLaunch: app.autoLaunch ?? parsed?.autoLaunch ?? true,
        workspaceId: ws.id,
      });
      return;
    }
    const existingTab = tabs.find(
      (t) => !t.isIncognito && t.url === app.url && t.workspaceId === ws.id
    );
    if (existingTab) {
      activateTab(existingTab.id);
      return;
    }
    openTab({
      url: app.url,
      title: app.name,
      workspaceId: ws.id,
      partition: ws.partition,
    });
  };

  return (
    <aside
      aria-label="App Dock dan Workspace"
      className="flex h-full w-[224px] shrink-0 flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-chrome)] max-md:w-[56px]"
    >
      {/* Workspace switcher with session partition indicator */}
      <div className="border-b border-[var(--border-hairline)] p-2.5 max-md:px-1.5">
        <div className="mb-2 hidden items-center justify-between md:flex">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--fg-muted)]">
            Workspace
          </span>
          <button
            type="button"
            onClick={() => setFilterByWorkspace((prev) => !prev)}
            className="fm-transition rounded px-1.5 py-0.5 text-[11px] text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)]"
            title="Saring aplikasi berdasarkan workspace aktif"
          >
            {filterByWorkspace ? 'Aktif saja' : 'Semua'}
          </button>
        </div>

        <div className="flex flex-col gap-1">
          {workspaces.map((ws) => {
            const isSelected = ws.id === activeWorkspaceId;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => setActiveWorkspace(ws.id)}
                title={`${ws.name} — ${ws.partition}`}
                className={[
                  'fm-transition flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-[12px] max-md:justify-center max-md:px-0',
                  isSelected
                    ? 'bg-[var(--bg-surface)] font-medium text-[var(--fg-primary)] shadow-[var(--shadow-sm)]'
                    : 'text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)]/70 hover:text-[var(--fg-primary)]',
                ].join(' ')}
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: ws.color }}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 truncate max-md:hidden">{ws.name}</span>
              </button>
            );
          })}
        </div>

        <p className="mt-2 hidden truncate font-mono text-[10px] text-[var(--fg-muted)] md:block">
          {activeWorkspace.partition}
        </p>
      </div>

      {/* Pinned App Groups */}
      <div className="fm-scrollbar min-h-0 flex-1 overflow-y-auto p-2 max-md:px-1.5">
        <div className="mb-1.5 hidden items-center justify-between px-1 md:flex">
          <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--fg-muted)]">
            Aplikasi
          </span>
          <button
            type="button"
            id="btn-add-app-sidebar"
            onClick={() => openAppModal(null)}
            aria-label="Tambah aplikasi kustom"
            title="Tambah aplikasi kustom"
            className="fm-transition flex h-6 w-6 items-center justify-center rounded-[5px] text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)]"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {groupedApps.length === 0 ? (
          <div className="hidden rounded-[8px] border border-dashed border-[var(--border-strong)] p-3 text-center text-[12px] text-[var(--fg-muted)] md:block">
            Belum ada aplikasi di workspace ini.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {groupedApps.map(([folder, apps]) => {
              const isCollapsed = Boolean(collapsedFolders[folder]);
              return (
                <div key={folder}>
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedFolders((prev) => ({ ...prev, [folder]: !prev[folder] }))
                    }
                    className="fm-transition mb-1 hidden w-full items-center gap-1 rounded px-1 py-0.5 text-[11px] font-medium text-[var(--fg-muted)] hover:text-[var(--fg-primary)] md:flex"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="w-3 h-3" />
                    ) : (
                      <ChevronDown className="w-3 h-3" />
                    )}
                    <span className="truncate">{folder}</span>
                  </button>

                  {!isCollapsed ? (
                    <div className="flex flex-col gap-1">
                      {apps.map((app) => {
                        const isCurrent = activeTab?.url === app.url && !activeTab.isIncognito;
                        return (
                          <div
                            key={app.id}
                            className={[
                              'group fm-transition flex items-center gap-1 rounded-[7px] pr-1',
                              isCurrent
                                ? 'bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]'
                                : 'hover:bg-[var(--bg-hover)]/70',
                            ].join(' ')}
                          >
                            <button
                              type="button"
                              onClick={() => handleLaunchApp(app.id)}
                              title={`${app.name} (${app.url})`}
                              className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-1.5 text-left text-[13px] max-md:justify-center max-md:px-0"
                            >
                              <span
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-white"
                                style={{ backgroundColor: app.color }}
                              >
                                <AppIcon name={app.icon} className="w-3.5 h-3.5" />
                              </span>
                              <span
                                className={`min-w-0 flex-1 truncate max-md:hidden ${
                                  isCurrent
                                    ? 'font-medium text-[var(--fg-primary)]'
                                    : 'text-[var(--fg-secondary)]'
                                }`}
                              >
                                {app.name}
                              </span>
                            </button>

                            <div className="hidden shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 md:flex">
                              <button
                                type="button"
                                onClick={() => openAppModal(app.id)}
                                aria-label={`Edit ${app.name}`}
                                className="flex h-6 w-6 items-center justify-center rounded text-[var(--fg-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--fg-primary)]"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deletePinnedApp(app.id)}
                                aria-label={`Hapus ${app.name}`}
                                className="flex h-6 w-6 items-center justify-center rounded text-[var(--fg-muted)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger)]"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={() => openAppModal(null)}
          aria-label="Tambah aplikasi"
          className="fm-transition mt-2 flex w-full items-center justify-center gap-1.5 rounded-[7px] border border-dashed border-[var(--border-strong)] py-1.5 text-[12px] text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] md:hidden"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Footer Quick Tools */}
      <nav
        aria-label="Manajemen Browser"
        className="flex flex-col gap-0.5 border-t border-[var(--border-hairline)] p-2 max-md:px-1.5"
      >
        <button
          type="button"
          onClick={() => togglePanel('desktop-apps')}
          className="fm-transition flex items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-[12px] text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] max-md:justify-center max-md:px-0"
          title="Aplikasi Desktop & Jendela Lokal"
        >
          <Monitor className="w-3.5 h-3.5 shrink-0" />
          <span className="max-md:hidden">Aplikasi Desktop</span>
        </button>
        <button
          type="button"
          onClick={() => togglePanel('extensions')}
          className="fm-transition flex items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-[12px] text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] max-md:justify-center max-md:px-0"
          title="Ekstensi & Plugin Chrome"
        >
          <Puzzle className="w-3.5 h-3.5 shrink-0" />
          <span className="flex flex-1 items-center justify-between max-md:hidden">
            <span>Ekstensi</span>
            {extensions.filter((e) => e.enabled).length > 0 ? (
              <span className="tabular-nums rounded bg-[var(--accent-soft)] px-1.5 py-0.2 font-mono text-[10px] font-medium text-[var(--accent)]">
                {extensions.filter((e) => e.enabled).length}
              </span>
            ) : null}
          </span>
        </button>
        <button
          type="button"
          onClick={() => togglePanel('bookmarks')}
          className="fm-transition flex items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-[12px] text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] max-md:justify-center max-md:px-0"
          title="Bookmark"
        >
          <Bookmark className="w-3.5 h-3.5 shrink-0" />
          <span className="max-md:hidden">Bookmark</span>
        </button>
        <button
          type="button"
          onClick={() => togglePanel('history')}
          className="fm-transition flex items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-[12px] text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] max-md:justify-center max-md:px-0"
          title="Riwayat"
        >
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span className="max-md:hidden">Riwayat</span>
        </button>
        <button
          type="button"
          onClick={() => togglePanel('settings')}
          className="fm-transition flex items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-[12px] text-[var(--fg-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--fg-primary)] max-md:justify-center max-md:px-0"
          title="Pengaturan"
        >
          <Settings className="w-3.5 h-3.5 shrink-0" />
          <span className="max-md:hidden">Pengaturan</span>
        </button>
      </nav>
    </aside>
  );
}
