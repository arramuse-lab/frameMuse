import type { WebContents } from 'electron';

export interface DomInteractiveElement {
  domId: string; // e.g. "dom-1"
  tag: string;
  role: string;
  label: string;
  selector: string;
  value?: string;
  normX: number; // 0..1000
  normY: number; // 0..1000
}

export interface DomActionRequest {
  op: 'click' | 'type' | 'extract_text' | 'scroll_to' | 'press_enter';
  selector?: string;
  domId?: string;
  text?: string;
}

export interface DomActionResult {
  ok: boolean;
  message: string;
  extractedText?: string;
}

/**
 * Extracts real interactive DOM elements directly from an Electron WebContents tab
 * (Playwright-style zero-drift DOM grounding without needing an external browser binary).
 */
export async function inspectWebContentsDom(
  wc: WebContents,
  maxElements = 50
): Promise<{ elements: DomInteractiveElement[]; promptBlock: string }> {
  try {
    const script = `(() => {
      const vw = Math.max(1, window.innerWidth || 1280);
      const vh = Math.max(1, window.innerHeight || 720);
      const nodes = Array.from(document.querySelectorAll(
        'a[href], button, input:not([type="hidden"]), textarea, select, [role="button"], [role="textbox"], [role="tab"], [role="menuitem"], [contenteditable="true"]'
      ));
      const out = [];
      let idx = 0;
      for (const el of nodes) {
        if (out.length >= ${Math.max(10, Math.min(80, maxElements))}) break;
        const rect = el.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4) continue;
        if (rect.bottom < 0 || rect.top > vh || rect.right < 0 || rect.left > vw) continue;
        const style = window.getComputedStyle(el);
        if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') continue;
        idx += 1;
        const domId = 'dom-' + idx;
        el.setAttribute('data-fm-dom-id', domId);
        const tag = el.tagName.toLowerCase();
        const role = el.getAttribute('role') || tag;
        const label = (
          el.getAttribute('aria-label') ||
          el.getAttribute('placeholder') ||
          el.getAttribute('title') ||
          el.innerText ||
          el.value ||
          ''
        ).replace(/\\s+/g, ' ').trim().slice(0, 64);
        const isPassword = tag === 'input' && (el.getAttribute('type') || '').toLowerCase() === 'password';
        const val = isPassword ? '[PROTECTED]' : (typeof el.value === 'string' && el.value ? el.value.slice(0, 48) : undefined);
        out.push({
          domId,
          tag,
          role,
          label: label || tag,
          selector: '[data-fm-dom-id="' + domId + '"]',
          value: val,
          normX: Math.max(0, Math.min(1000, Math.round(((rect.left + rect.width / 2) / vw) * 1000))),
          normY: Math.max(0, Math.min(1000, Math.round(((rect.top + rect.height / 2) / vh) * 1000))),
        });
      }
      return out;
    })()`;

    const elements = (await wc.executeJavaScript(script, true)) as DomInteractiveElement[];
    if (!Array.isArray(elements) || elements.length === 0) {
      return { elements: [], promptBlock: '' };
    }

    const lines = [
      'ELEMEN DOM BROWSER LANGSUNG (Gunakan `dom_action` untuk presisi 100% bebas meleset):',
      ...elements.map(
        (el) =>
          `- [${el.domId}|${el.role}] "${el.label}"${el.value ? ` val="${el.value}"` : ''} @(${el.normX},${el.normY})`
      ),
    ];
    return { elements, promptBlock: lines.join('\n') };
  } catch {
    return { elements: [], promptBlock: '' };
  }
}

/**
 * Executes a deterministic DOM operation directly inside an Electron WebContents tab.
 */
export async function executeWebContentsDomAction(
  wc: WebContents,
  req: DomActionRequest
): Promise<DomActionResult> {
  const selector =
    req.selector || (req.domId ? `[data-fm-dom-id="${req.domId.replace(/"/g, '')}"]` : '');

  try {
    if (req.op === 'extract_text') {
      const selJson = JSON.stringify(selector || 'body');
      const extracted = (await wc.executeJavaScript(
        `(() => {
          const el = document.querySelector(${selJson}) || document.body;
          return (el?.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 2000);
        })()`,
        true
      )) as string;
      return {
        ok: true,
        message: `Ekstrak teks DOM berhasil (${extracted.length} karakter).`,
        extractedText: extracted,
      };
    }

    if (!selector) {
      return { ok: false, message: 'dom_action memerlukan dom_id (mis. "dom-3") atau css selector.' };
    }

    const selJson = JSON.stringify(selector);
    const textJson = JSON.stringify(req.text ?? '');
    const opJson = JSON.stringify(req.op);

    const res = (await wc.executeJavaScript(
      `(() => {
        const el = document.querySelector(${selJson});
        if (!el) return { ok: false, message: 'Elemen DOM tidak ditemukan: ' + ${selJson} };
        el.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
        const op = ${opJson};
        if (op === 'scroll_to') {
          return { ok: true, message: 'Scroll DOM ke elemen berhasil.' };
        }
        if (op === 'click') {
          el.focus?.();
          el.click();
          return { ok: true, message: 'Klik DOM berhasil pada ' + (el.innerText || el.getAttribute('aria-label') || el.tagName).slice(0, 48) };
        }
        if (op === 'type') {
          el.focus?.();
          const val = ${textJson};
          if ('value' in el) {
            const proto = Object.getPrototypeOf(el);
            const desc = Object.getOwnPropertyDescriptor(proto, 'value');
            if (desc && desc.set) desc.set.call(el, val);
            else el.value = val;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
          } else if (el.isContentEditable) {
            el.textContent = val;
            el.dispatchEvent(new Event('input', { bubbles: true }));
          }
          return { ok: true, message: 'Input teks DOM berhasil (' + val.length + ' karakter).' };
        }
        if (op === 'press_enter') {
          el.focus?.();
          el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          el.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          if (el.form && typeof el.form.requestSubmit === 'function') el.form.requestSubmit();
          return { ok: true, message: 'Enter DOM terkirim.' };
        }
        return { ok: false, message: 'Operasi DOM tidak dikenal: ' + op };
      })()`,
      true
    )) as DomActionResult;

    return res ?? { ok: false, message: 'Respons DOM kosong.' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Gagal menjalankan aksi DOM.',
    };
  }
}

/**
 * Detects whether a page or UI title displays a CAPTCHA / human-verification challenge
 * so the agent pauses immediately for Human-in-the-Loop (HITL) handoff instead of
 * looping or attempting unauthorized automation.
 */
export function detectCaptchaForHandoff(pageTextOrTitle: string): {
  detected: boolean;
  reason?: string;
} {
  const text = (pageTextOrTitle || '').toLowerCase();
  const patterns = [
    /\b(recaptcha|hcaptcha|turnstile|captcha|verify you are human|verifikasi manusia|bukan robot|i'm not a robot|cloudflare.*challenge|security check)\b/i,
  ];
  for (const re of patterns) {
    if (re.test(text)) {
      return {
        detected: true,
        reason:
          'Tantangan verifikasi manusia / CAPTCHA terdeteksi. Agen menjeda eksekusi agar Anda menyelesaikannya secara manual, lalu klik Lanjut untuk meneruskan tugas.',
      };
    }
  }
  return { detected: false };
}
