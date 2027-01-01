import type { AgentMemoryFact, AgentMemorySkill } from './types';

export const SKILL_BUNDLE_SCHEMA_VERSION = 'frameMuse-skill-bundle-v1';
const MAX_BUNDLE_BYTES = 2 * 1024 * 1024; // 2 MB hard safety cap
const MAX_SKILLS_PER_BUNDLE = 200;
const MAX_FACTS_PER_BUNDLE = 200;
const MAX_PLAYBOOKS_PER_BUNDLE = 50;

export interface PortablePlaybookEntry {
  filename: string;
  content: string;
}

export interface PortableSkillBundle {
  schemaVersion: string;
  exportedAt: string;
  sourceVersion: string;
  skills: AgentMemorySkill[];
  facts: AgentMemoryFact[];
  customPlaybooks: PortablePlaybookEntry[];
}

export interface SkillBundleMergeResult {
  ok: boolean;
  importedSkills: number;
  upgradedSkills: number;
  skippedSkills: number;
  importedFacts: number;
  skippedFacts: number;
  importedPlaybooks: number;
  warnings: string[];
  error?: string;
}

/**
 * Zero-Trust secret & PII scrubber for portable skill bundles shared between PCs.
 */
export function scrubSensitiveTextForExport(text: string): string {
  if (!text) return '';
  return text
    .replace(/\b(AIza[0-9A-Za-z\-_]{20,})\b/g, '[REDACTED_API_KEY]')
    .replace(/\b(sk-[a-zA-Z0-9\-_]{16,})\b/g, '[REDACTED_API_KEY]')
    .replace(/\b(ghp_[a-zA-Z0-9]{20,})\b/g, '[REDACTED_TOKEN]')
    .replace(/\bBearer\s+[A-Za-z0-9\-._~+/]+=*\b/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/\b(password|passwd|pwd|secret|token)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]');
}

export function sanitizePlaybookFilename(filename: string): string | null {
  const base = filename.trim().replace(/\\/g, '/');
  if (!base || base.includes('..') || base.includes('/') || base.startsWith('.')) {
    return null;
  }
  const clean = base.replace(/[^a-zA-Z0-9._-]/g, '-');
  if (!clean.toLowerCase().endsWith('.md')) {
    return `${clean}.md`;
  }
  return clean.slice(0, 80);
}

/**
 * Builds a clean, privacy-scrubbed portable skill bundle ready for cross-PC transfer.
 */
export function createPortableSkillBundle(params: {
  skills: AgentMemorySkill[];
  facts?: AgentMemoryFact[];
  customPlaybooks?: PortablePlaybookEntry[];
  sourceVersion?: string;
}): PortableSkillBundle {
  const cleanSkills: AgentMemorySkill[] = params.skills
    .slice(0, MAX_SKILLS_PER_BUNDLE)
    .map((s) => ({
      ...s,
      appContext: scrubSensitiveTextForExport(s.appContext),
      intent: scrubSensitiveTextForExport(s.intent),
      procedureSummary: scrubSensitiveTextForExport(s.procedureSummary),
      lesson: scrubSensitiveTextForExport(s.lesson),
    }));

  const cleanFacts: AgentMemoryFact[] = (params.facts ?? [])
    .slice(0, MAX_FACTS_PER_BUNDLE)
    .map((f) => ({
      ...f,
      topic: scrubSensitiveTextForExport(f.topic),
      fact: scrubSensitiveTextForExport(f.fact),
      appContext: scrubSensitiveTextForExport(f.appContext),
    }));

  const cleanPlaybooks: PortablePlaybookEntry[] = [];
  for (const pb of (params.customPlaybooks ?? []).slice(0, MAX_PLAYBOOKS_PER_BUNDLE)) {
    const safeName = sanitizePlaybookFilename(pb.filename);
    if (!safeName) continue;
    cleanPlaybooks.push({
      filename: safeName,
      content: scrubSensitiveTextForExport(pb.content).slice(0, 64_000),
    });
  }

  return {
    schemaVersion: SKILL_BUNDLE_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    sourceVersion: params.sourceVersion ?? 'frameMuse-v8',
    skills: cleanSkills,
    facts: cleanFacts,
    customPlaybooks: cleanPlaybooks,
  };
}

/**
 * Validates raw JSON text from an imported bundle file with strict size & schema checks.
 */
export function parseAndValidateSkillBundle(rawJson: string): {
  ok: boolean;
  bundle?: PortableSkillBundle;
  warnings: string[];
  error?: string;
} {
  const warnings: string[] = [];
  if (Buffer.byteLength(rawJson, 'utf8') > MAX_BUNDLE_BYTES) {
    return {
      ok: false,
      warnings,
      error: 'Ukuran file bundle melebihi batas aman 2 MB.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, warnings, error: 'Format JSON tidak valid.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, warnings, error: 'Isi bundle bukan objek JSON yang sah.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== SKILL_BUNDLE_SCHEMA_VERSION) {
    return {
      ok: false,
      warnings,
      error: `Versi skema bundle tidak didukung (${String(obj.schemaVersion ?? 'unknown')}).`,
    };
  }

  const rawSkills = Array.isArray(obj.skills) ? obj.skills : [];
  const rawFacts = Array.isArray(obj.facts) ? obj.facts : [];
  const rawPlaybooks = Array.isArray(obj.customPlaybooks) ? obj.customPlaybooks : [];

  const validSkills: AgentMemorySkill[] = [];
  for (const item of rawSkills.slice(0, MAX_SKILLS_PER_BUNDLE)) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    if (
      typeof s.appContext !== 'string' ||
      typeof s.intent !== 'string' ||
      typeof s.procedureSummary !== 'string'
    ) {
      warnings.push('Melewati 1 entri skill tidak lengkap.');
      continue;
    }
    const status =
      s.status === 'verified' || s.status === 'candidate' || s.status === 'degraded'
        ? s.status
        : 'candidate';
    validSkills.push({
      id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : `imp-skill-${Date.now()}-${validSkills.length}`,
      appContext: scrubSensitiveTextForExport(s.appContext).slice(0, 120),
      intent: scrubSensitiveTextForExport(s.intent).slice(0, 240),
      strategy: typeof s.strategy === 'string' ? s.strategy.slice(0, 60) : 'hybrid',
      procedureSummary: scrubSensitiveTextForExport(s.procedureSummary).slice(0, 800),
      lesson: typeof s.lesson === 'string' ? scrubSensitiveTextForExport(s.lesson).slice(0, 400) : '',
      status,
      successCount: typeof s.successCount === 'number' && s.successCount >= 0 ? Math.min(999, s.successCount) : 1,
      failCount: typeof s.failCount === 'number' && s.failCount >= 0 ? Math.min(999, s.failCount) : 0,
      reinforcementCount:
        typeof s.reinforcementCount === 'number' && s.reinforcementCount >= 0
          ? Math.min(999, s.reinforcementCount)
          : 1,
      createdAt: typeof s.createdAt === 'number' ? s.createdAt : Date.now(),
      lastVerifiedAt: typeof s.lastVerifiedAt === 'number' ? s.lastVerifiedAt : Date.now(),
    });
  }

  const validFacts: AgentMemoryFact[] = [];
  for (const item of rawFacts.slice(0, MAX_FACTS_PER_BUNDLE)) {
    if (!item || typeof item !== 'object') continue;
    const f = item as Record<string, unknown>;
    if (typeof f.topic !== 'string' || typeof f.fact !== 'string') continue;
    validFacts.push({
      id: typeof f.id === 'string' && f.id.trim() ? f.id.trim() : `imp-fact-${Date.now()}-${validFacts.length}`,
      topic: scrubSensitiveTextForExport(f.topic).slice(0, 120),
      fact: scrubSensitiveTextForExport(f.fact).slice(0, 400),
      appContext: typeof f.appContext === 'string' ? scrubSensitiveTextForExport(f.appContext).slice(0, 120) : 'windows',
      source: f.source === 'user' ? 'user' : 'observation',
      confidence: typeof f.confidence === 'number' ? Math.max(0.1, Math.min(1, f.confidence)) : 0.8,
      reinforcementCount: typeof f.reinforcementCount === 'number' ? Math.max(1, f.reinforcementCount) : 1,
      createdAt: typeof f.createdAt === 'number' ? f.createdAt : Date.now(),
      lastVerifiedAt: typeof f.lastVerifiedAt === 'number' ? f.lastVerifiedAt : Date.now(),
    });
  }

  const validPlaybooks: PortablePlaybookEntry[] = [];
  for (const item of rawPlaybooks.slice(0, MAX_PLAYBOOKS_PER_BUNDLE)) {
    if (!item || typeof item !== 'object') continue;
    const pb = item as Record<string, unknown>;
    if (typeof pb.filename !== 'string' || typeof pb.content !== 'string') continue;
    const safeName = sanitizePlaybookFilename(pb.filename);
    if (!safeName) {
      warnings.push(`Menolak nama playbook tidak aman: "${pb.filename}"`);
      continue;
    }
    validPlaybooks.push({
      filename: safeName,
      content: scrubSensitiveTextForExport(pb.content).slice(0, 64_000),
    });
  }

  return {
    ok: true,
    warnings,
    bundle: {
      schemaVersion: SKILL_BUNDLE_SCHEMA_VERSION,
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      sourceVersion: typeof obj.sourceVersion === 'string' ? obj.sourceVersion : 'unknown',
      skills: validSkills,
      facts: validFacts,
      customPlaybooks: validPlaybooks,
    },
  };
}

function normKey(a: string, b: string): string {
  return `${a.trim().toLowerCase()}::${b.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

/**
 * Deduplicating smart merge for cross-PC skill & fact import.
 */
export function mergeSkillBundleIntoLists(params: {
  existingSkills: AgentMemorySkill[];
  existingFacts: AgentMemoryFact[];
  bundle: PortableSkillBundle;
}): {
  skills: AgentMemorySkill[];
  facts: AgentMemoryFact[];
  importedSkills: number;
  upgradedSkills: number;
  skippedSkills: number;
  importedFacts: number;
  skippedFacts: number;
} {
  const skills = params.existingSkills.map((s) => ({ ...s }));
  const facts = params.existingFacts.map((f) => ({ ...f }));

  const skillByKey = new Map<string, AgentMemorySkill>();
  for (const s of skills) {
    skillByKey.set(normKey(s.appContext, s.intent), s);
  }

  let importedSkills = 0;
  let upgradedSkills = 0;
  let skippedSkills = 0;

  for (const incoming of params.bundle.skills) {
    const key = normKey(incoming.appContext, incoming.intent);
    const existing = skillByKey.get(key);
    if (!existing) {
      skills.push({ ...incoming });
      skillByKey.set(key, incoming);
      importedSkills += 1;
    } else if (
      (existing.status !== 'verified' && incoming.status === 'verified') ||
      incoming.successCount > existing.successCount
    ) {
      existing.procedureSummary = incoming.procedureSummary;
      if (incoming.lesson) existing.lesson = incoming.lesson;
      existing.status = incoming.status === 'verified' ? 'verified' : existing.status;
      existing.successCount = Math.max(existing.successCount, incoming.successCount);
      existing.lastVerifiedAt = Math.max(existing.lastVerifiedAt, incoming.lastVerifiedAt);
      upgradedSkills += 1;
    } else {
      skippedSkills += 1;
    }
  }

  const factKeys = new Set(facts.map((f) => normKey(f.topic, f.fact)));
  let importedFacts = 0;
  let skippedFacts = 0;
  for (const incoming of params.bundle.facts) {
    const key = normKey(incoming.topic, incoming.fact);
    if (factKeys.has(key)) {
      skippedFacts += 1;
    } else {
      facts.push({ ...incoming });
      factKeys.add(key);
      importedFacts += 1;
    }
  }

  return {
    skills: skills.slice(-200),
    facts: facts.slice(-200),
    importedSkills,
    upgradedSkills,
    skippedSkills,
    importedFacts,
    skippedFacts,
  };
}
