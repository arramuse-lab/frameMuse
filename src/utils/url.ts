import type { DesktopAppViewMode } from '../../electron/types';
import type { SearchEngine, SecurityStatus } from '../types/browser';

const BLOCKED_SCHEMES = new Set([
  'javascript:',
  'vbscript:',
  'file:',
  'data:',
  'chrome:',
  'electron:',
]);

const ALLOWED_INTERNAL_ROUTES = new Set([
  'framemuse://home',
  'framemuse://app/docs',
  'framemuse://app/mail',
  'framemuse://app/news',
  'framemuse://app/notes',
  'framemuse://settings',
  'framemuse://extensions',
  'framemuse://desktop-app',
]);

export const DESKTOP_APP_BASE_URL = 'framemuse://desktop-app';
export const EXTENSIONS_URL = 'framemuse://extensions';
export const MUSE_EXTENSION_ID = 'jnakhhjmpmoohbjgfccbccfoifnmbdjd';
export const MUSE_WEBSTORE_URL =
  'https://chromewebstore.google.com/detail/jnakhhjmpmoohbjgfccbccfoifnmbdjd';

export const SEARCH_ENGINE_CONFIG: Record<
  SearchEngine,
  { label: string; template: string; origin: string }
> = {
  google: {
    label: 'Google',
    template: 'https://www.google.com/search?q=',
    origin: 'https://www.google.com',
  },
  duckduckgo: {
    label: 'DuckDuckGo',
    template: 'https://duckduckgo.com/?q=',
    origin: 'https://duckduckgo.com',
  },
  bing: {
    label: 'Bing',
    template: 'https://www.bing.com/search?q=',
    origin: 'https://www.bing.com',
  },
};

export interface DesktopAppUrlParams {
  name?: string;
  executablePath?: string;
  args?: string;
  windowTitleHint?: string;
  hwnd?: string;
  sourceId?: string;
  mode?: DesktopAppViewMode;
  autoLaunch?: boolean;
}

export interface ParsedOmniboxInput {
  mode: 'internal' | 'desktop-app' | 'url' | 'search' | 'blocked' | 'invalid';
  url: string;
  displayLabel: string;
  reason?: string;
  desktopApp?: DesktopAppUrlParams;
}

function stripQueryAndSlash(rawUrl: string): string {
  const withoutQuery = rawUrl.trim().split('?')[0].split('#')[0];
  return withoutQuery.replace(/\/+$/, '').toLowerCase();
}

export function isDesktopAppUrl(rawUrl: string): boolean {
  return stripQueryAndSlash(rawUrl) === DESKTOP_APP_BASE_URL;
}

export function isExtensionUrl(rawUrl: string): boolean {
  return rawUrl.trim().toLowerCase().startsWith('chrome-extension://');
}

export function isInternalUrl(rawUrl: string): boolean {
  const normalized = stripQueryAndSlash(rawUrl);
  return ALLOWED_INTERNAL_ROUTES.has(normalized);
}

export function getInternalRouteKey(rawUrl: string): string | null {
  const normalized = stripQueryAndSlash(rawUrl);
  if (!ALLOWED_INTERNAL_ROUTES.has(normalized)) {
    return null;
  }
  return normalized.slice('framemuse://'.length);
}

export function deriveAppNameFromPath(executablePath: string): string {
  const cleaned = executablePath.trim().replace(/^"(.*)"$/, '$1');
  const parts = cleaned.split(/[\\/]+/).filter(Boolean);
  const file = parts[parts.length - 1] ?? 'Aplikasi Desktop';
  return file.replace(/\.(exe|lnk|bat|cmd|msi|app|sh|bin)$/i, '') || file;
}

export function buildDesktopAppUrl(params: DesktopAppUrlParams): string {
  const search = new URLSearchParams();
  if (params.name?.trim()) search.set('name', params.name.trim());
  if (params.executablePath?.trim()) {
    search.set('path', params.executablePath.trim().replace(/^"(.*)"$/, '$1'));
  }
  if (params.args?.trim()) search.set('args', params.args.trim());
  if (params.windowTitleHint?.trim()) search.set('windowTitle', params.windowTitleHint.trim());
  if (params.hwnd?.trim()) search.set('hwnd', params.hwnd.trim());
  if (params.sourceId?.trim()) search.set('sourceId', params.sourceId.trim());
  if (params.mode) search.set('mode', params.mode);
  if (params.autoLaunch === false) search.set('autoLaunch', '0');
  const qs = search.toString();
  return qs ? `${DESKTOP_APP_BASE_URL}?${qs}` : DESKTOP_APP_BASE_URL;
}

export function parseDesktopAppUrl(rawUrl: string): DesktopAppUrlParams | null {
  if (!isDesktopAppUrl(rawUrl)) {
    return null;
  }
  try {
    const queryIdx = rawUrl.indexOf('?');
    const params = new URLSearchParams(queryIdx >= 0 ? rawUrl.slice(queryIdx + 1) : '');
    const executablePath = params.get('path') ?? undefined;
    const windowTitleHint = params.get('windowTitle') ?? undefined;
    const name =
      params.get('name') ??
      windowTitleHint ??
      (executablePath ? deriveAppNameFromPath(executablePath) : 'Aplikasi Desktop');
    const modeParam = params.get('mode');
    return {
      name,
      executablePath,
      args: params.get('args') ?? undefined,
      windowTitleHint,
      hwnd: params.get('hwnd') ?? undefined,
      sourceId: params.get('sourceId') ?? undefined,
      mode: modeParam === 'native-dock' ? 'native-dock' : 'interactive',
      autoLaunch: params.get('autoLaunch') !== '0',
    };
  } catch {
    return { name: 'Aplikasi Desktop' };
  }
}

/**
 * Detects Windows drive paths (e.g. `C:\Program Files (x86)\vMix\vMix64.exe`),
 * UNC network paths (`\\server\share\app.exe`), and macOS/Linux executable paths.
 */
export function looksLikeLocalExecutablePath(rawInput: string): boolean {
  const trimmed = rawInput.trim().replace(/^"(.*)"$/, '$1');
  if (!trimmed) {
    return false;
  }
  // Windows drive path: C:\... or D:/...
  if (/^[a-zA-Z]:[\\/]/.test(trimmed)) {
    return true;
  }
  // Windows UNC path: \\host\share\...
  if (/^\\\\[^\\]+\\[^\\]+/.test(trimmed)) {
    return true;
  }
  // macOS/Linux absolute or home path
  if (/^(\/(Applications|usr|opt|bin|home|Users|System|var|snap)\/|~\/)/i.test(trimmed)) {
    return true;
  }
  return false;
}

export function extractChromeWebStoreId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    if (host !== 'chromewebstore.google.com' && host !== 'chrome.google.com') {
      return null;
    }
    const segments = parsed.pathname.split('/').filter(Boolean);
    for (let i = segments.length - 1; i >= 0; i -= 1) {
      const seg = segments[i].toLowerCase();
      if (/^[a-p]{32}$/.test(seg)) {
        return seg;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function getInternalTitle(rawUrl: string): string {
  if (isDesktopAppUrl(rawUrl)) {
    const parsed = parseDesktopAppUrl(rawUrl);
    return parsed?.name || 'Aplikasi Desktop';
  }
  switch (getInternalRouteKey(rawUrl)) {
    case 'home':
      return 'Tab Baru';
    case 'app/docs':
      return 'Docs';
    case 'app/mail':
      return 'Mail';
    case 'app/news':
      return 'Portal Berita';
    case 'app/notes':
      return 'Notes';
    case 'settings':
      return 'Pengaturan';
    case 'extensions':
      return 'Ekstensi & Plugin';
    default:
      return 'Halaman Internal';
  }
}

function hasExplicitScheme(input: string): string | null {
  const match = /^([a-z][a-z0-9+.-]*):/i.exec(input);
  return match ? `${match[1].toLowerCase()}:` : null;
}

function looksLikeDomainOrLocalhost(input: string): boolean {
  if (/\s/.test(input)) {
    return false;
  }
  if (/^localhost(:\d{1,5})?(\/.*)?$/i.test(input)) {
    return true;
  }
  if (/^(\d{1,3}\.){3}\d{1,3}(:\d{1,5})?(\/.*)?$/.test(input)) {
    return true;
  }
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:[0-9]{1,5})?(\/.*)?$/i.test(
    input
  );
}

/**
 * Parses Omnibox input across four automatic modes:
 * 1. Local Desktop Application paths (`C:\...\vMix64.exe`, `/Applications/...`, `localapp://...`)
 * 2. Direct web URL / domain / localhost
 * 3. Internal `framemuse://` & installed `chrome-extension://` pages
 * 4. Search engine query
 */
export function parseOmniboxInput(
  rawInput: string,
  searchEngine: SearchEngine
): ParsedOmniboxInput {
  const input = rawInput.trim();
  if (!input) {
    return {
      mode: 'internal',
      url: 'framemuse://home',
      displayLabel: 'Tab Baru',
    };
  }

  // Detect local desktop application paths BEFORE checking URL schemes so `C:\...` is never treated as scheme "c:".
  if (looksLikeLocalExecutablePath(input)) {
    const cleanPath = input.replace(/^"(.*)"$/, '$1');
    const name = deriveAppNameFromPath(cleanPath);
    const desktopApp: DesktopAppUrlParams = {
      name,
      executablePath: cleanPath,
      windowTitleHint: name,
      mode: 'interactive',
      autoLaunch: true,
    };
    return {
      mode: 'desktop-app',
      url: buildDesktopAppUrl(desktopApp),
      displayLabel: name,
      desktopApp,
    };
  }

  const scheme = hasExplicitScheme(input);
  if (scheme) {
    if (scheme === 'localapp:' || scheme === 'desktop:') {
      const stripped = input.slice(scheme.length).replace(/^\/\//, '').trim();
      const name = deriveAppNameFromPath(stripped);
      const desktopApp: DesktopAppUrlParams = {
        name,
        executablePath: stripped,
        windowTitleHint: name,
        mode: 'interactive',
        autoLaunch: true,
      };
      return {
        mode: 'desktop-app',
        url: buildDesktopAppUrl(desktopApp),
        displayLabel: name,
        desktopApp,
      };
    }

    if (scheme === 'chrome-extension:') {
      try {
        const parsed = new URL(input);
        return {
          mode: 'url',
          url: parsed.toString(),
          displayLabel: `Ekstensi (${parsed.hostname.slice(0, 8)})`,
        };
      } catch {
        return {
          mode: 'invalid',
          url: input,
          displayLabel: input,
          reason: 'Format URL ekstensi tidak valid.',
        };
      }
    }

    if (BLOCKED_SCHEMES.has(scheme)) {
      return {
        mode: 'blocked',
        url: input,
        displayLabel: input,
        reason: `Skema "${scheme}" diblokir demi keamanan aplikasi.`,
      };
    }

    if (scheme === 'framemuse:') {
      const base = stripQueryAndSlash(input);
      if (base === DESKTOP_APP_BASE_URL) {
        const parsedDesktop = parseDesktopAppUrl(input) ?? { name: 'Aplikasi Desktop' };
        return {
          mode: 'desktop-app',
          url: input,
          displayLabel: parsedDesktop.name || 'Aplikasi Desktop',
          desktopApp: parsedDesktop,
        };
      }
      if (ALLOWED_INTERNAL_ROUTES.has(base)) {
        return {
          mode: 'internal',
          url: base,
          displayLabel: getInternalTitle(base),
        };
      }
      return {
        mode: 'invalid',
        url: input,
        displayLabel: input,
        reason: 'Rute internal framemuse:// tidak dikenal.',
      };
    }

    if (scheme === 'https:' || scheme === 'http:') {
      try {
        const parsed = new URL(input);
        return {
          mode: 'url',
          url: parsed.toString(),
          displayLabel: parsed.hostname,
        };
      } catch {
        return {
          mode: 'invalid',
          url: input,
          displayLabel: input,
          reason: 'Format URL tidak valid. Periksa kembali protokol dan nama domain.',
        };
      }
    }

    return {
      mode: 'blocked',
      url: input,
      displayLabel: input,
      reason: `Skema "${scheme}" tidak didukung di dalam frame penjelajahan.`,
    };
  }

  if (looksLikeDomainOrLocalhost(input)) {
    const isLocal =
      /^localhost(:\d+)?/i.test(input) || /^(\d{1,3}\.){3}\d{1,3}(:\d+)?/.test(input);
    const candidate = `${isLocal ? 'http' : 'https'}://${input}`;
    try {
      const parsed = new URL(candidate);
      return {
        mode: 'url',
        url: parsed.toString(),
        displayLabel: parsed.hostname,
      };
    } catch {
      return {
        mode: 'invalid',
        url: input,
        displayLabel: input,
        reason: 'Alamat domain tidak valid.',
      };
    }
  }

  const engine = SEARCH_ENGINE_CONFIG[searchEngine];
  return {
    mode: 'search',
    url: `${engine.template}${encodeURIComponent(input)}`,
    displayLabel: `Cari "${input}" di ${engine.label}`,
  };
}

export function classifyUrlSecurity(rawUrl: string): SecurityStatus {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return 'internal';
  }
  if (isDesktopAppUrl(trimmed) || looksLikeLocalExecutablePath(trimmed)) {
    return 'desktop-app';
  }
  if (isExtensionUrl(trimmed)) {
    return 'extension';
  }
  const scheme = hasExplicitScheme(trimmed);
  if (!scheme) {
    return 'invalid';
  }
  if (BLOCKED_SCHEMES.has(scheme)) {
    return 'blocked';
  }
  if (scheme === 'framemuse:') {
    return isInternalUrl(trimmed) ? 'internal' : 'invalid';
  }
  if (scheme === 'https:') {
    return 'secure';
  }
  if (scheme === 'http:') {
    return 'insecure';
  }
  return 'blocked';
}

export function extractDomain(rawUrl: string): string {
  if (isDesktopAppUrl(rawUrl)) {
    const parsed = parseDesktopAppUrl(rawUrl);
    return parsed?.executablePath || parsed?.windowTitleHint || 'Aplikasi Desktop';
  }
  if (isInternalUrl(rawUrl)) {
    return 'frameMuse';
  }
  if (isExtensionUrl(rawUrl)) {
    return 'Ekstensi Chrome';
  }
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

export function extractOrigin(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

export function formatUrlForDisplay(rawUrl: string): string {
  if (rawUrl === 'framemuse://home') {
    return '';
  }
  if (isDesktopAppUrl(rawUrl)) {
    const parsed = parseDesktopAppUrl(rawUrl);
    if (parsed?.executablePath) {
      return parsed.executablePath;
    }
    return `desktop://${parsed?.windowTitleHint || parsed?.name || 'app'}`;
  }
  return rawUrl;
}

export function canOpenExternally(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
