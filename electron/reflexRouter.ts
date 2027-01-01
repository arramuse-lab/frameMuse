import type {
  AgentMemorySkill,
  CursorAgentAction,
  CursorAgentActionType,
} from './types';

export interface ReflexMatchResult {
  matched: boolean;
  /**
   * - `direct_done`: executes deterministically and can finish immediately in 0 LLM calls.
   * - `bootstrap_step`: executes Step 1 instantly (0 LLM latency) then hands the new state to the LLM for follow-up steps.
   */
  kind?: 'direct_done' | 'bootstrap_step';
  reflexName?: string;
  action?: CursorAgentAction;
  completionMessage?: string;
  estimatedMsSaved: number;
}

export interface AdaptiveCaptureProfile {
  maxWidth: number;
  jpegQuality: number;
  mode: 'compact_fast' | 'high_detail';
}

const KNOWN_SIMPLE_APPS: Record<string, string> = {
  notepad: 'notepad',
  catatan: 'notepad',
  kalkulator: 'calc',
  calculator: 'calc',
  calc: 'calc',
  word: 'word',
  excel: 'excel',
  powerpoint: 'powerpoint',
  outlook: 'outlook',
  chrome: 'chrome',
  edge: 'edge',
  firefox: 'firefox',
  explorer: 'explorer',
  'file explorer': 'explorer',
  vscode: 'vscode',
  'vs code': 'vscode',
  cursor: 'cursor',
  terminal: 'terminal',
  powershell: 'powershell',
  capcut: 'capcut',
  photoshop: 'photoshop',
  canva: 'canva',
  figma: 'figma',
  premiere: 'premiere',
  davinci: 'davinci',
  resolve: 'davinci',
  obs: 'obs',
  vmix: 'vmix',
  paint: 'paint',
  whatsapp: 'whatsapp',
  spotify: 'spotify',
  settings: 'settings',
  pengaturan: 'settings',
  'task manager': 'task manager',
};

/**
 * Zero-Latency Reflex Router (System-0):
 * Intercepts deterministic, unambiguous Windows commands BEFORE hitting the LLM API,
 * executing in <50ms instead of waiting 1.5s-4.0s for a vision-model round trip.
 */
export function evaluateZeroLatencyReflex(
  prompt: string,
  _learnedSkills: AgentMemorySkill[] = []
): ReflexMatchResult {
  const trimmed = prompt.trim();
  if (!trimmed || trimmed.length > 300) {
    return { matched: false, estimatedMsSaved: 0 };
  }

  // 1. Pure single-app launch: "buka notepad", "open capcut", "jalankan photoshop"
  const pureLaunchRe =
    /^(?:tolong\s+|coba\s+|please\s+)?(?:buka|bukakan|open|launch|jalankan)\s+(?:aplikasi\s+)?([a-z0-9 .-]{2,28})[.!]?$/i;
  const launchMatch = pureLaunchRe.exec(trimmed);
  if (launchMatch?.[1]) {
    const appKey = launchMatch[1]
      .trim()
      .toLowerCase()
      .replace(/\s+(?:sekarang|dong|dulu|ya|saja|aja|please|now)$/i, '')
      .trim();
    const mapped = KNOWN_SIMPLE_APPS[appKey];
    if (mapped) {
      return {
        matched: true,
        kind: 'direct_done',
        reflexName: `Reflex Launch (${mapped})`,
        action: {
          thought: `Reflex System-0: langsung meluncurkan ${mapped} tanpa delay LLM.`,
          strategy: 'app_switch',
          action: 'launch_app',
          app_target: mapped,
          confidence_score: 99,
        },
        completionMessage: `Aplikasi ${mapped} telah dibuka secara instan via Reflex Router.`,
        estimatedMsSaved: 2400,
      };
    }
  }

  // 2. Compound prompt starting with "buka <app> lalu/dan ..." -> Bootstrap Step 1 in 0ms!
  const bootstrapLaunchRe =
    /^(?:tolong\s+|coba\s+|please\s+)?(?:buka|bukakan|open|launch|jalankan)\s+(?:aplikasi\s+)?(notepad|kalkulator|calculator|word|excel|powerpoint|chrome|edge|vscode|vs code|cursor|capcut|photoshop|canva|figma|obs|vmix|premiere|davinci|paint|explorer)\s+(?:lalu|dan|terus|kemudian|then|and)\s+.+/i;
  const bootMatch = bootstrapLaunchRe.exec(trimmed);
  if (bootMatch?.[1]) {
    const mapped = KNOWN_SIMPLE_APPS[bootMatch[1].trim().toLowerCase()];
    if (mapped) {
      return {
        matched: true,
        kind: 'bootstrap_step',
        reflexName: `Reflex Bootstrap (${mapped})`,
        action: {
          thought: `Reflex System-0: langsung membuka ${mapped} pada langkah 1 sebelum meneruskan instruksi lanjutan.`,
          strategy: 'app_switch',
          action: 'launch_app',
          app_target: mapped,
          confidence_score: 96,
        },
        estimatedMsSaved: 2100,
      };
    }
  }

  // 3. Direct URL open: "buka https://..."
  const directUrlRe =
    /^(?:tolong\s+|please\s+)?(?:buka|open|akses|kunjungi)\s+(https?:\/\/[^\s]+)[.!]?$/i;
  const urlMatch = directUrlRe.exec(trimmed);
  if (urlMatch?.[1]) {
    return {
      matched: true,
      kind: 'direct_done',
      reflexName: 'Reflex Open URL',
      action: {
        thought: `Reflex System-0: langsung membuka URL ${urlMatch[1]}.`,
        strategy: 'deterministic_shortcut',
        action: 'open_url',
        url: urlMatch[1],
        confidence_score: 99,
      },
      completionMessage: `URL ${urlMatch[1]} telah dibuka secara instan.`,
      estimatedMsSaved: 2200,
    };
  }

  // 4. Instant read-only PC health / RAM / Disk diagnostics bootstrap
  const pcDiagRe =
    /(?:^(?:tolong\s+|coba\s+)?(?:cek|periksa|lihat)\s+(?:kesehatan\s+pc|performa\s+pc|ram\s+dan\s+disk|ram|cpu|penyimpanan|kapasitas\s+disk)\b|\b(?:laptop|pc|komputer|windows)\b.*\b(?:lemot|lambat|lag|berat|hang)\b|\b(?:cek|periksa|diagnosa)\b.*\b(?:cpu|ram|memori|proses\s+berat)\b)/i;
  if (pcDiagRe.test(trimmed)) {
    return {
      matched: true,
      kind: 'bootstrap_step',
      reflexName: 'Reflex PC Diagnostics',
      action: {
        thought: 'Reflex System-0: langsung mengumpulkan data nyata Top 8 RAM/CPU & kapasitas drive via PowerShell read-only.',
        strategy: 'shell_automation',
        action: 'run_command',
        command:
          'Get-Volume | Where-Object DriveLetter | Select-Object DriveLetter,@{N="Free_GB";E={[math]::Round($_.SizeRemaining/1GB,2)}},@{N="Total_GB";E={[math]::Round($_.Size/1GB,2)}} | Format-Table -AutoSize; Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 8 Name,@{N="RAM_MB";E={[math]::Round($_.WorkingSet64/1MB,1)}} | Format-Table -AutoSize',
        confidence_score: 98,
      },
      estimatedMsSaved: 2500,
    };
  }

  // 5. Instant read-only Downloads audit bootstrap when asked to organize Downloads
  const dlAuditRe =
    /^(?:tolong\s+|coba\s+)?(?:inspeksi|cek|rapikan|bereskan|organisir)\s+(?:folder\s+)?downloads\b/i;
  if (dlAuditRe.test(trimmed)) {
    return {
      matched: true,
      kind: 'bootstrap_step',
      reflexName: 'Reflex Downloads Audit',
      action: {
        thought: 'Reflex System-0: langsung menginspeksi distribusi ekstensi file di folder Downloads secara read-only.',
        strategy: 'shell_automation',
        action: 'run_command',
        command:
          'Get-ChildItem "$env:USERPROFILE\\Downloads" -File | Group-Object Extension | Select-Object Name,Count | Sort-Object Count -Descending | Format-Table -AutoSize',
        confidence_score: 98,
      },
      estimatedMsSaved: 2500,
    };
  }

  return { matched: false, estimatedMsSaved: 0 };
}

/**
 * Adaptive Settle Delay: eliminates dead wait time after instant non-GUI actions
 * while giving heavy app launches enough time to paint their window.
 */
export function computeAdaptiveSettleMs(
  actionType: CursorAgentActionType,
  configuredBaseMs: number,
  fastMode = true
): number {
  const base = Math.max(80, Math.min(2000, configuredBaseMs || 250));
  if (!fastMode) return base;

  switch (actionType) {
    case 'run_command':
    case 'clipboard_read':
    case 'clipboard_write':
    case 'learn_skill':
      return 35;
    case 'press_key':
    case 'type_text':
    case 'dom_action':
    case 'scroll':
    case 'move':
      return Math.min(base, 115);
    case 'window_control':
    case 'click':
    case 'double_click':
    case 'right_click':
    case 'drag':
    case 'batch_actions':
      return Math.min(base, 190);
    case 'switch_window':
    case 'open_url':
      return Math.min(Math.max(base, 260), 420);
    case 'launch_app':
      return Math.min(Math.max(base, 500), 800);
    default:
      return base;
  }
}

/**
 * Adaptive Vision Bandwidth Profile:
 * Uses faster compact 960px JPEG when UIA Set-of-Mark or DOM elements already provide
 * exact grounding in System-1 Fast mode, and scales up to razor-sharp 1280px Q80 in
 * System-2 Deep / visual-only creative apps (Photoshop, CapCut, Canva, Figma).
 */
export function getAdaptiveCaptureProfile(params: {
  cognitiveMode: 'system1_fast' | 'system2_deep';
  hasRichStructuredElements: boolean;
  activeAppContext?: string;
}): AdaptiveCaptureProfile {
  const appLower = (params.activeAppContext ?? '').toLowerCase();
  const isVisualCreativeCanvas =
    /\b(photoshop|capcut|canva|figma|illustrator|premiere|resolve|davinci|blender|paint)\b/i.test(
      appLower
    );

  if (params.cognitiveMode === 'system2_deep' || isVisualCreativeCanvas || !params.hasRichStructuredElements) {
    return {
      maxWidth: 1280,
      jpegQuality: 80,
      mode: 'high_detail',
    };
  }

  return {
    maxWidth: 960,
    jpegQuality: 64,
    mode: 'compact_fast',
  };
}
