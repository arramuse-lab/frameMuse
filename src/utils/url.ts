import type { SearchEngine, SecurityStatus } from '../types/browser';

const BLOCKED_SCHEMES = new Set([
  'javascript:',
  'vbscript:',
  'file:',
  'data:',
  'chrome:',
  'chrome-extension:',
  'electron:',
]);

const ALLOWED_INTERNAL_ROUTES = new Set([
  'framemuse://home',
  'framemuse://app/docs',
  'framemuse://app/mail',
  'framemuse://app/news',
  'framemuse://app/notes',
  'framemuse://settings',
]);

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

export interface ParsedOmniboxInput {
  mode: 'internal' | 'url' | 'search' | 'blocked' | 'invalid';
  url: string;
  displayLabel: string;
  reason?: string;
}

export function isInternalUrl(rawUrl: string): boolean {
  const normalized = rawUrl.trim().replace(/\/+$/, '').toLowerCase();
  return ALLOWED_INTERNAL_ROUTES.has(normalized);
}

export function getInternalRouteKey(rawUrl: string): string | null {
  const normalized = rawUrl.trim().replace(/\/+$/, '').toLowerCase();
  if (!ALLOWED_INTERNAL_ROUTES.has(normalized)) {
    return null;
  }
  return normalized.slice('framemuse://'.length);
}

export function getInternalTitle(rawUrl: string): string {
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
  // Matches hostnames like example.com, sub.domain.co.id/path, docs.rs
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:[0-9]{1,5})?(\/.*)?$/i.test(
    input
  );
}

/**
 * Parses Omnibox input across three automatic modes (direct URL/domain,
 * search engine query, and internal app route) while blocking dangerous schemes.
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

  const scheme = hasExplicitScheme(input);
  if (scheme) {
    if (BLOCKED_SCHEMES.has(scheme)) {
      return {
        mode: 'blocked',
        url: input,
        displayLabel: input,
        reason: `Skema "${scheme}" diblokir demi keamanan aplikasi.`,
      };
    }

    if (scheme === 'framemuse:') {
      const normalized = input.replace(/\/+$/, '').toLowerCase();
      if (ALLOWED_INTERNAL_ROUTES.has(normalized)) {
        return {
          mode: 'internal',
          url: normalized,
          displayLabel: getInternalTitle(normalized),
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
  if (isInternalUrl(rawUrl)) {
    return 'frameMuse';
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
