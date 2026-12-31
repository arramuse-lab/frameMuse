import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { unzipSync } from 'fflate';

export interface ParsedExtensionManifest {
  name: string;
  description: string;
  version: string;
  manifestVersion: number;
  iconDataUrl?: string;
  hasSidePanel: boolean;
  sidePanelPath?: string;
  hasPopup: boolean;
  popupPath?: string;
  optionsPage?: string;
  homepageUrl?: string;
}

export interface UnpackedCrxResult {
  extensionId: string;
  version: string;
  installDir: string;
  manifest: ParsedExtensionManifest;
}

const EXTENSION_ID_PATTERN = /^[a-p]{32}$/;

/**
 * Extracts a 32-character Chrome Web Store extension ID from either a full Web Store URL
 * or a raw extension ID string.
 */
export function extractChromeExtensionId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }
  const lower = trimmed.toLowerCase();
  if (EXTENSION_ID_PATTERN.test(lower)) {
    return lower;
  }
  try {
    const parsed = new URL(trimmed);
    const segments = parsed.pathname.split('/').filter(Boolean);
    for (let i = segments.length - 1; i >= 0; i -= 1) {
      const candidate = segments[i].toLowerCase();
      if (EXTENSION_ID_PATTERN.test(candidate)) {
        return candidate;
      }
    }
    const idParam = parsed.searchParams.get('id')?.toLowerCase();
    if (idParam && EXTENSION_ID_PATTERN.test(idParam)) {
      return idParam;
    }
  } catch {
    // Fallback regex for pasted partial URLs.
    const match = trimmed.toLowerCase().match(/\b([a-p]{32})\b/);
    if (match) {
      return match[1];
    }
  }
  return null;
}

function readVarint(buf: Buffer, offset: number): [number, number] {
  let value = 0n;
  let shift = 0n;
  let cursor = offset;
  while (cursor < buf.length) {
    const byte = BigInt(buf[cursor]);
    cursor += 1;
    value |= (byte & 0x7fn) << shift;
    if ((byte & 0x80n) === 0n) {
      break;
    }
    shift += 7n;
    if (shift > 56n) {
      break;
    }
  }
  return [Number(value), cursor];
}

function parseProtobufFields(buf: Buffer): Array<{ fieldNum: number; data: Buffer }> {
  const fields: Array<{ fieldNum: number; data: Buffer }> = [];
  let cursor = 0;
  while (cursor < buf.length) {
    const [tag, nextCursor] = readVarint(buf, cursor);
    cursor = nextCursor;
    const fieldNum = tag >>> 3;
    const wireType = tag & 7;
    if (wireType === 2) {
      const [length, start] = readVarint(buf, cursor);
      if (start + length > buf.length) {
        break;
      }
      fields.push({ fieldNum, data: buf.subarray(start, start + length) });
      cursor = start + length;
    } else if (wireType === 0) {
      const [, after] = readVarint(buf, cursor);
      cursor = after;
    } else if (wireType === 1) {
      cursor += 8;
    } else if (wireType === 5) {
      cursor += 4;
    } else {
      break;
    }
  }
  return fields;
}

export function publicKeyToExtensionId(publicKeyDer: Buffer): string {
  const digest = crypto.createHash('sha256').update(publicKeyDer).digest();
  let id = '';
  for (let i = 0; i < 16; i += 1) {
    id += String.fromCharCode(97 + (digest[i] >> 4));
    id += String.fromCharCode(97 + (digest[i] & 0x0f));
  }
  return id;
}

function crxIdBytesToExtensionId(bytes: Buffer): string {
  let id = '';
  for (let i = 0; i < Math.min(16, bytes.length); i += 1) {
    id += String.fromCharCode(97 + (bytes[i] >> 4));
    id += String.fromCharCode(97 + (bytes[i] & 0x0f));
  }
  return id;
}

export function parseCrxOrZipBuffer(
  rawBuffer: Buffer,
  expectedExtensionId?: string
): { zipBuffer: Buffer; publicKeyBase64?: string; derivedExtensionId?: string } {
  // Raw ZIP archive (PK\x03\x04)
  if (
    rawBuffer.length >= 4 &&
    rawBuffer[0] === 0x50 &&
    rawBuffer[1] === 0x4b &&
    rawBuffer[2] === 0x03 &&
    rawBuffer[3] === 0x04
  ) {
    return { zipBuffer: rawBuffer, derivedExtensionId: expectedExtensionId };
  }

  // CRX2 or CRX3 header ("Cr24")
  if (
    rawBuffer.length < 16 ||
    rawBuffer[0] !== 0x43 ||
    rawBuffer[1] !== 0x72 ||
    rawBuffer[2] !== 0x32 ||
    rawBuffer[3] !== 0x34
  ) {
    throw new Error('Berkas bukan paket CRX atau ZIP ekstensi Chrome yang valid.');
  }

  const version = rawBuffer.readUInt32LE(4);
  if (version === 2) {
    const publicKeyLen = rawBuffer.readUInt32LE(8);
    const sigLen = rawBuffer.readUInt32LE(12);
    const zipOffset = 16 + publicKeyLen + sigLen;
    if (zipOffset >= rawBuffer.length) {
      throw new Error('Header CRX2 rusak atau terpotong.');
    }
    const pubKey = rawBuffer.subarray(16, 16 + publicKeyLen);
    return {
      zipBuffer: rawBuffer.subarray(zipOffset),
      publicKeyBase64: pubKey.toString('base64'),
      derivedExtensionId: publicKeyToExtensionId(pubKey),
    };
  }

  if (version === 3) {
    const headerLen = rawBuffer.readUInt32LE(8);
    const zipOffset = 12 + headerLen;
    if (zipOffset >= rawBuffer.length) {
      throw new Error('Header CRX3 rusak atau terpotong.');
    }

    const header = rawBuffer.subarray(12, zipOffset);
    const headerFields = parseProtobufFields(header);

    let crxIdFromSignedData: string | undefined;
    for (const field of headerFields) {
      if (field.fieldNum === 10000) {
        const signedFields = parseProtobufFields(field.data);
        const crxIdField = signedFields.find((f) => f.fieldNum === 1);
        if (crxIdField && crxIdField.data.length === 16) {
          crxIdFromSignedData = crxIdBytesToExtensionId(crxIdField.data);
        }
      }
    }

    const targetId = expectedExtensionId || crxIdFromSignedData;
    let fallbackKey: { keyBase64: string; id: string } | undefined;
    let matchedKeyBase64: string | undefined;

    for (const field of headerFields) {
      // Field 2 = sha256_with_rsa, Field 3 = sha256_with_ecdsa
      if (field.fieldNum === 2 || field.fieldNum === 3) {
        const proofFields = parseProtobufFields(field.data);
        const pubKeyField = proofFields.find((f) => f.fieldNum === 1);
        if (pubKeyField && pubKeyField.data.length > 0) {
          const derived = publicKeyToExtensionId(pubKeyField.data);
          const keyBase64 = pubKeyField.data.toString('base64');
          if (!fallbackKey) {
            fallbackKey = { keyBase64, id: derived };
          }
          if (targetId && derived === targetId) {
            matchedKeyBase64 = keyBase64;
            break;
          }
        }
      }
    }

    return {
      zipBuffer: rawBuffer.subarray(zipOffset),
      publicKeyBase64: matchedKeyBase64 ?? fallbackKey?.keyBase64,
      derivedExtensionId: targetId ?? fallbackKey?.id,
    };
  }

  throw new Error(`Versi CRX tidak didukung: ${version}.`);
}

function resolveI18nPlaceholder(
  value: string | undefined,
  messages: Record<string, { message?: string }> | null
): string {
  if (!value) {
    return '';
  }
  if (!messages) {
    return value;
  }
  return value.replace(/__MSG_([a-zA-Z0-9_@]+)__/g, (full, key: string) => {
    const direct = messages[key]?.message;
    if (direct) {
      return direct;
    }
    const lowerKey = key.toLowerCase();
    for (const [k, entry] of Object.entries(messages)) {
      if (k.toLowerCase() === lowerKey && entry?.message) {
        return entry.message;
      }
    }
    return full;
  });
}

async function loadLocaleMessages(
  extensionDir: string,
  defaultLocale?: string
): Promise<Record<string, { message?: string }> | null> {
  const candidates = [
    defaultLocale,
    'id',
    'en',
    'en_US',
    'en_GB',
  ].filter((loc): loc is string => Boolean(loc));

  for (const locale of candidates) {
    const messagesPath = path.join(extensionDir, '_locales', locale, 'messages.json');
    if (existsSync(messagesPath)) {
      try {
        const raw = await fs.readFile(messagesPath, 'utf8');
        return JSON.parse(raw.replace(/^\uFEFF/, '')) as Record<string, { message?: string }>;
      } catch {
        // Try next locale fallback.
      }
    }
  }
  return null;
}

async function loadBestIconDataUrl(
  extensionDir: string,
  manifest: Record<string, unknown>
): Promise<string | undefined> {
  const iconBuckets: Array<Record<string, string> | string | undefined> = [
    manifest.icons as Record<string, string> | undefined,
    (manifest.action as { default_icon?: Record<string, string> | string } | undefined)?.default_icon,
    (manifest.browser_action as { default_icon?: Record<string, string> | string } | undefined)?.default_icon,
  ];

  const preferredSizes = ['48', '64', '128', '32', '24', '16'];
  const candidateRelPaths: string[] = [];

  for (const bucket of iconBuckets) {
    if (!bucket) {
      continue;
    }
    if (typeof bucket === 'string') {
      candidateRelPaths.push(bucket);
      continue;
    }
    for (const size of preferredSizes) {
      if (typeof bucket[size] === 'string') {
        candidateRelPaths.push(bucket[size]);
      }
    }
    for (const val of Object.values(bucket)) {
      if (typeof val === 'string') {
        candidateRelPaths.push(val);
      }
    }
  }

  for (const rel of candidateRelPaths) {
    const safeRel = rel.replace(/^\/+/, '');
    const resolved = path.resolve(extensionDir, safeRel);
    if (!resolved.startsWith(path.resolve(extensionDir) + path.sep)) {
      continue;
    }
    if (!existsSync(resolved)) {
      continue;
    }
    try {
      const data = await fs.readFile(resolved);
      const ext = path.extname(resolved).toLowerCase();
      const mime =
        ext === '.svg'
          ? 'image/svg+xml'
          : ext === '.jpg' || ext === '.jpeg'
          ? 'image/jpeg'
          : ext === '.webp'
          ? 'image/webp'
          : 'image/png';
      return `data:${mime};base64,${data.toString('base64')}`;
    } catch {
      // Try next candidate icon.
    }
  }

  return undefined;
}

export async function readExtensionManifestInfo(
  extensionDir: string
): Promise<ParsedExtensionManifest> {
  const manifestPath = path.join(extensionDir, 'manifest.json');
  const raw = await fs.readFile(manifestPath, 'utf8');
  const manifest = JSON.parse(raw.replace(/^\uFEFF/, '')) as Record<string, unknown>;
  const messages = await loadLocaleMessages(
    extensionDir,
    typeof manifest.default_locale === 'string' ? manifest.default_locale : undefined
  );

  const rawName = typeof manifest.name === 'string' ? manifest.name : path.basename(extensionDir);
  const rawDesc = typeof manifest.description === 'string' ? manifest.description : '';
  const name = resolveI18nPlaceholder(rawName, messages) || path.basename(extensionDir);
  const description = resolveI18nPlaceholder(rawDesc, messages);
  const version = typeof manifest.version === 'string' ? manifest.version : '0.0.0';
  const manifestVersion = Number(manifest.manifest_version ?? 3);

  const sidePanel = manifest.side_panel as { default_path?: string } | undefined;
  const sidePanelPath =
    typeof sidePanel?.default_path === 'string' && sidePanel.default_path.trim()
      ? sidePanel.default_path.replace(/^\/+/, '')
      : undefined;

  const actionObj = (manifest.action ?? manifest.browser_action) as
    | { default_popup?: string }
    | undefined;
  const popupPath =
    typeof actionObj?.default_popup === 'string' && actionObj.default_popup.trim()
      ? actionObj.default_popup.replace(/^\/+/, '')
      : undefined;

  const optionsUi = manifest.options_ui as { page?: string } | undefined;
  const rawOptions =
    typeof manifest.options_page === 'string'
      ? manifest.options_page
      : typeof optionsUi?.page === 'string'
      ? optionsUi.page
      : undefined;
  const optionsPage = rawOptions ? rawOptions.replace(/^\/+/, '') : undefined;

  const homepageUrl =
    typeof manifest.homepage_url === 'string' ? manifest.homepage_url : undefined;

  const iconDataUrl = await loadBestIconDataUrl(extensionDir, manifest);

  return {
    name,
    description,
    version,
    manifestVersion,
    iconDataUrl,
    hasSidePanel: Boolean(sidePanelPath),
    sidePanelPath,
    hasPopup: Boolean(popupPath),
    popupPath,
    optionsPage,
    homepageUrl,
  };
}

/**
 * Safely unpacks a CRX or ZIP buffer into `<baseDir>/<extId>/<version>` while preventing
 * path traversal and injecting the CRX signing public key into `manifest.json` so Electron
 * assigns the authentic Chrome Web Store extension ID.
 */
export async function unpackExtensionArchive(
  rawBuffer: Buffer,
  baseDir: string,
  expectedExtensionId?: string
): Promise<UnpackedCrxResult> {
  const { zipBuffer, publicKeyBase64, derivedExtensionId } = parseCrxOrZipBuffer(
    rawBuffer,
    expectedExtensionId
  );

  const entries = unzipSync(new Uint8Array(zipBuffer));
  const entryNames = Object.keys(entries);
  if (entryNames.length === 0) {
    throw new Error('Arsip ekstensi kosong.');
  }

  // Locate manifest.json (either at root or nested inside a single top-level directory).
  let stripPrefix = '';
  if (!entries['manifest.json']) {
    const manifestEntry = entryNames.find(
      (name) => name.endsWith('/manifest.json') && name.split('/').length === 2
    );
    if (!manifestEntry) {
      throw new Error('Berkas manifest.json tidak ditemukan di dalam paket ekstensi.');
    }
    stripPrefix = manifestEntry.slice(0, manifestEntry.length - 'manifest.json'.length);
  }

  const rawManifestBytes = entries[`${stripPrefix}manifest.json`];
  const parsedManifest = JSON.parse(
    Buffer.from(rawManifestBytes).toString('utf8').replace(/^\uFEFF/, '')
  ) as Record<string, unknown>;

  if (publicKeyBase64 && !parsedManifest.key) {
    parsedManifest.key = publicKeyBase64;
  }

  const manifestKeyId =
    typeof parsedManifest.key === 'string'
      ? publicKeyToExtensionId(Buffer.from(parsedManifest.key, 'base64'))
      : undefined;

  const extensionId =
    derivedExtensionId ??
    manifestKeyId ??
    expectedExtensionId ??
    crypto.createHash('sha256').update(rawBuffer).digest('hex').slice(0, 32);

  const safeVersion = String(parsedManifest.version ?? '1.0.0').replace(/[^a-zA-Z0-9._-]/g, '_');
  const installDir = path.resolve(baseDir, extensionId, safeVersion);
  const stagingDir = `${installDir}.staging-${Date.now()}`;

  await fs.mkdir(stagingDir, { recursive: true });

  try {
    const resolvedStaging = path.resolve(stagingDir);
    for (const [entryName, content] of Object.entries(entries)) {
      if (stripPrefix && !entryName.startsWith(stripPrefix)) {
        continue;
      }
      const relative = stripPrefix ? entryName.slice(stripPrefix.length) : entryName;
      if (!relative || relative.endsWith('/')) {
        continue;
      }
      const normalizedRel = relative.replace(/\\/g, '/').replace(/^\/+/, '');
      if (normalizedRel.includes('..')) {
        throw new Error(`Path tidak valid di dalam arsip ekstensi: ${relative}`);
      }
      const destPath = path.resolve(resolvedStaging, normalizedRel);
      if (!destPath.startsWith(resolvedStaging + path.sep)) {
        throw new Error(`Path traversal ditolak saat mengekstrak: ${relative}`);
      }
      await fs.mkdir(path.dirname(destPath), { recursive: true });
      if (normalizedRel === 'manifest.json') {
        await fs.writeFile(destPath, JSON.stringify(parsedManifest, null, 2), 'utf8');
      } else {
        await fs.writeFile(destPath, Buffer.from(content));
      }
    }

    await fs.rm(installDir, { recursive: true, force: true });
    await fs.mkdir(path.dirname(installDir), { recursive: true });
    await fs.rename(stagingDir, installDir);
  } catch (error) {
    await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }

  const manifest = await readExtensionManifestInfo(installDir);
  return {
    extensionId,
    version: manifest.version,
    installDir,
    manifest,
  };
}

function getCrxOsParam(): string {
  if (process.platform === 'win32') return 'win';
  if (process.platform === 'darwin') return 'mac';
  return 'linux';
}

function getCrxArchParam(): string {
  if (process.arch === 'arm64') return 'arm64';
  if (process.arch === 'ia32') return 'x86';
  return 'x64';
}

/**
 * Downloads the signed CRX3 package for a Chrome Web Store extension ID directly from
 * Google's extension update endpoint.
 */
export async function downloadChromeWebStoreCrx(
  extensionId: string,
  chromiumVersion: string
): Promise<Buffer> {
  const cleanId = extractChromeExtensionId(extensionId);
  if (!cleanId) {
    throw new Error('ID atau tautan Chrome Web Store tidak valid.');
  }
  const prodVersion = /^\d+\.\d+\.\d+\.\d+$/.test(chromiumVersion)
    ? chromiumVersion
    : '145.0.0.0';
  const os = getCrxOsParam();
  const arch = getCrxArchParam();

  const crxUrl =
    `https://clients2.google.com/service/update2/crx` +
    `?response=redirect` +
    `&os=${encodeURIComponent(os)}` +
    `&arch=${encodeURIComponent(arch)}` +
    `&os_arch=${encodeURIComponent(arch)}` +
    `&nacl_arch=${encodeURIComponent(arch)}` +
    `&prod=chromiumcrx` +
    `&prodchannel=stable` +
    `&prodversion=${encodeURIComponent(prodVersion)}` +
    `&acceptformat=crx2,crx3` +
    `&x=id%3D${encodeURIComponent(cleanId)}%26uc`;

  const response = await fetch(crxUrl, {
    redirect: 'follow',
    headers: {
      'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${prodVersion} Safari/537.36`,
    },
  });

  if (!response.ok) {
    if (response.status === 204) {
      throw new Error(
        `Ekstensi "${cleanId}" tidak tersedia untuk diunduh (HTTP 204). Pastikan ekstensi publik di Chrome Web Store atau gunakan folder unpacked.`
      );
    }
    throw new Error(`Gagal mengunduh paket ekstensi dari Chrome Web Store (HTTP ${response.status}).`);
  }

  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 32) {
    throw new Error('Paket ekstensi yang diterima kosong atau tidak valid.');
  }
  return bytes;
}
