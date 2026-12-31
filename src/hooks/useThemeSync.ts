import { useEffect } from 'react';
import { useBrowserStore } from '../store/useBrowserStore';

export function useThemeSync(): void {
  const theme = useBrowserStore((s) => s.settings.theme);
  const activeTabId = useBrowserStore((s) => s.activeTabId);
  const isIncognito = useBrowserStore(
    (s) => s.tabs.find((t) => t.id === s.activeTabId)?.isIncognito ?? false
  );

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const shouldBeDark = theme === 'dark' || (theme === 'system' && media.matches);
      root.classList.toggle('dark', shouldBeDark || isIncognito);
      root.setAttribute('data-incognito', isIncognito ? 'true' : 'false');
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [theme, isIncognito, activeTabId]);
}
