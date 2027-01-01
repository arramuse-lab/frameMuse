import type { DesktopUiElementInfo } from './types';

export interface SetOfMarkElement {
  markId: string; // e.g. "M1", "M2"
  uiaId: string; // original element id e.g. "uia-1"
  name: string;
  controlType: string;
  quadrant: 'top-left' | 'top-right' | 'center' | 'bottom-left' | 'bottom-right';
  centerX: number; // 0..1000
  centerY: number; // 0..1000
  box: { x: number; y: number; w: number; h: number }; // 0..1000
  value?: string;
  hasKeyboardFocus?: boolean;
  isEnabled: boolean;
}

export interface SetOfMarkMap {
  marks: SetOfMarkElement[];
  promptBlock: string;
}

function getQuadrant(cx: number, cy: number): SetOfMarkElement['quadrant'] {
  if (cx >= 330 && cx <= 670 && cy >= 300 && cy <= 700) return 'center';
  if (cy < 500) return cx < 500 ? 'top-left' : 'top-right';
  return cx < 500 ? 'bottom-left' : 'bottom-right';
}

const HIGH_VALUE_CONTROLS = new Set([
  'Button',
  'Edit',
  'ComboBox',
  'CheckBox',
  'RadioButton',
  'MenuItem',
  'TabItem',
  'Hyperlink',
  'ListItem',
  'TreeItem',
  'Slider',
  'Document',
  'SplitButton',
]);

/**
 * Builds a Set-of-Mark (SoM) indexed visual grounding table from Windows UIA elements.
 * Prioritizes interactive, focused, and labeled controls, assigns compact `[M1]..[Mn]` tags
 * with spatial quadrants, and allows deterministic resolution by either `M<n>` or `uia-<n>`.
 */
export function buildSetOfMarkIndex(
  uiElements: DesktopUiElementInfo[],
  maxMarks = 60
): SetOfMarkMap {
  if (!uiElements || uiElements.length === 0) {
    return {
      marks: [],
      promptBlock: '(Tidak ada elemen Set-of-Mark UIA terdeteksi — gunakan DOM / Shortcut / Analisis Visual.)',
    };
  }

  // Prioritize focused, enabled, high-value interactive controls with labels
  const ranked = [...uiElements]
    .filter((el) => el.normW > 0 && el.normH > 0)
    .sort((a, b) => {
      const score = (e: DesktopUiElementInfo) => {
        let s = 0;
        if (e.hasKeyboardFocus) s += 20;
        if (e.isEnabled) s += 5;
        if (HIGH_VALUE_CONTROLS.has(e.controlType)) s += 8;
        if (e.name && e.name.trim().length > 0) s += 6;
        if (e.value) s += 3;
        return s;
      };
      return score(b) - score(a);
    })
    .slice(0, maxMarks);

  const marks: SetOfMarkElement[] = ranked.map((el, idx) => {
    const cx = Math.max(0, Math.min(1000, Math.round((el.normX + el.normW / 2) * 1000)));
    const cy = Math.max(0, Math.min(1000, Math.round((el.normY + el.normH / 2) * 1000)));
    return {
      markId: `M${idx + 1}`,
      uiaId: el.id,
      name: (el.name || el.automationId || el.controlType).trim().slice(0, 64),
      controlType: el.controlType,
      quadrant: getQuadrant(cx, cy),
      centerX: cx,
      centerY: cy,
      box: {
        x: Math.round(el.normX * 1000),
        y: Math.round(el.normY * 1000),
        w: Math.round(el.normW * 1000),
        h: Math.round(el.normH * 1000),
      },
      value: el.value ? el.value.slice(0, 48) : undefined,
      hasKeyboardFocus: el.hasKeyboardFocus,
      isEnabled: el.isEnabled,
    };
  });

  const lines = marks.map((m) => {
    const focus = m.hasKeyboardFocus ? ' [FOKUS]' : '';
    const val = m.value ? ` val="${m.value}"` : '';
    const dis = m.isEnabled ? '' : ' [nonaktif]';
    return `- [${m.markId}|${m.uiaId}|${m.controlType}] "${m.name}"${val} @(${m.centerX},${m.centerY}) <${m.quadrant}>${focus}${dis}`;
  });

  return {
    marks,
    promptBlock: lines.join('\n'),
  };
}

/**
 * Resolves an element reference (`M5`, `uia-5`, or fuzzy label) into exact 0..1000 center coordinates.
 */
export function resolveSetOfMarkTarget(
  marks: SetOfMarkElement[],
  ref: string
): SetOfMarkElement | null {
  if (!ref || marks.length === 0) return null;
  const clean = ref.trim().toLowerCase();

  const exact = marks.find(
    (m) => m.markId.toLowerCase() === clean || m.uiaId.toLowerCase() === clean
  );
  if (exact) return exact;

  // Fuzzy match by element name if model supplied label text
  const byName = marks.find((m) => m.name.toLowerCase() === clean);
  if (byName) return byName;

  return marks.find((m) => m.name.toLowerCase().includes(clean)) ?? null;
}
