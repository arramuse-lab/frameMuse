const BLOCKED_SCHEMES = new Set([
  'javascript:',
  'vbscript:',
  'file:',
  'data:',
  'chrome:',
  'chrome-extension:',
  'electron:',
]);

const ALLOWED_EXTERNAL_SCHEMES = new Set(['https:', 'http:', 'mailto:', 'tel:']);

const ALLOWED_INTERNAL_PATHS = new Set([
  'home',
  'app/docs',
  'app/mail',
  'app/news',
  'app/notes',
  'settings',
  'desktop-app',
  'extensions',
]);

// Known OAuth / SSO providers that rely on window.opener popups for callback handshakes.
const OAUTH_HOST_PATTERNS: RegExp[] = [
  /(^|\.)accounts\.google\.com$/i,
  /(^|\.)login\.microsoftonline\.com$/i,
  /(^|\.)login\.live\.com$/i,
  /(^|\.)github\.com$/i,
  /(^|\.)appleid\.apple\.com$/i,
  /(^|\.)auth0\.com$/i,
  /(^|\.)okta\.com$/i,
  /(^|\.)clerk\.accounts\.dev$/i,
  /(^|\.)facebook\.com$/i,
  /(^|\.)meta\.com$/i,
  /(^|\.)auth\.meta\.com$/i,
  /(^|\.)muse\.ai$/i,
  /(^|\.)instagram\.com$/i,
];

const OAUTH_PATH_PATTERN = /\/(oauth|oauth2|authorize|auth\/|login\/oauth|sso|saml|signin|login)/i;

// Compact baseline list of common advertising and analytics tracker domains.
export const TRACKER_DOMAINS: string[] = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'google-analytics.com',
  'googletagmanager.com',
  'connect.facebook.net',
  'pixel.facebook.com',
  'analytics.tiktok.com',
  'ads-twitter.com',
  'bat.bing.com',
  'scorecardresearch.com',
  'taboola.com',
  'outbrain.com',
  'criteo.com',
  'adnxs.com',
  'pubmatic.com',
  'hotjar.com',
  'mixpanel.com',
  'segment.io',
  'quantserve.com',
];

export const DESKTOP_USER_AGENT_SUFFIX = '';
export const MOBILE_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

export function isAllowedWebUrl(rawUrl: string): boolean {
  if (rawUrl === 'about:blank') {
    return true;
  }
  try {
    const parsed = new URL(rawUrl);
    if (BLOCKED_SCHEMES.has(parsed.protocol)) {
      return false;
    }
    if (parsed.protocol === 'framemuse:') {
      const target = `${parsed.hostname}${parsed.pathname}`.replace(/\/+$/, '').toLowerCase();
      return ALLOWED_INTERNAL_PATHS.has(target);
    }
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (BLOCKED_SCHEMES.has(parsed.protocol)) {
      return false;
    }
    return ALLOWED_EXTERNAL_SCHEMES.has(parsed.protocol);
  } catch {
    return false;
  }
}

/**
 * Normalizes a requested Electron session partition.
 * Persistent profiles always carry the `persist:` prefix, while incognito
 * sessions stay strictly in memory (no `persist:` prefix).
 */
export function sanitizePartition(rawPartition: string | undefined): string {
  const fallback = 'persist:ws-default';
  if (!rawPartition) {
    return fallback;
  }
  const trimmed = rawPartition.trim();
  if (/^persist:ws-[a-z0-9_-]{1,40}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  if (/^incognito-[a-z0-9_-]{1,48}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return fallback;
}

export function isIncognitoPartition(partition: string): boolean {
  return partition.startsWith('incognito-');
}

export function isLikelyOAuthPopup(rawUrl: string, features?: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const hostMatch = OAUTH_HOST_PATTERNS.some((pattern) => pattern.test(parsed.hostname));
    const pathMatch = OAUTH_PATH_PATTERN.test(parsed.pathname);
    const hasWindowDimensions = Boolean(features && /width=\d+|height=\d+/i.test(features));

    if (hostMatch && pathMatch) {
      return true;
    }
    if (pathMatch && hasWindowDimensions) {
      return true;
    }
    if (parsed.searchParams.has('client_id') && parsed.searchParams.has('redirect_uri')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isTrackerUrl(rawUrl: string): boolean {
  try {
    const { hostname } = new URL(rawUrl);
    const lower = hostname.toLowerCase();
    return TRACKER_DOMAINS.some((domain) => lower === domain || lower.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

export function normalizeOrigin(rawOrigin: string): string | null {
  try {
    const parsed = new URL(rawOrigin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}
