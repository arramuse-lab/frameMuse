import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { LearningChange, MuseLearning, MuseLesson } from './types';

// Only stable application labels can enter memory from activity. Never keep paths,
// titles, model-produced arguments, screenshots or a chronological activity log.
const applications = new Map(Object.entries({
  notepad: 'Notepad', winword: 'Word', excel: 'Excel', powerpnt: 'PowerPoint',
  outlook: 'Outlook', olk: 'Outlook', onenote: 'OneNote', explorer: 'File Explorer',
  capcut: 'CapCut', vmix: 'vMix', obs64: 'OBS', chrome: 'Chrome', firefox: 'Firefox',
  msedge: 'Edge', brave: 'Brave', code: 'VS Code', cursor: 'Cursor', windsurf: 'Windsurf',
  windowsterminal: 'Terminal', wt: 'Terminal', powershell: 'PowerShell', cmd: 'CMD',
  postman: 'Postman', docker: 'Docker',
  photoshop: 'Photoshop', illustrator: 'Illustrator', canva: 'Canva', figma: 'Figma',
  resolve: 'DaVinci Resolve', premiere: 'Premiere Pro', 'adobe premiere pro': 'Premiere Pro',
  afterfx: 'After Effects', lightroom: 'Lightroom', blender: 'Blender', audacity: 'Audacity',
  calc: 'Kalkulator', calculatorapp: 'Kalkulator', mspaint: 'Paint',
  whatsapp: 'WhatsApp', telegram: 'Telegram', discord: 'Discord', slack: 'Slack',
  'ms-teams': 'Teams', teams: 'Teams', zoom: 'Zoom', spotify: 'Spotify', vlc: 'VLC',
  soffice: 'LibreOffice', taskmgr: 'Task Manager', snippingtool: 'Snipping Tool',
}));

const sensitive = /(?:password|passphrase|sandi|rahasia|secret|api[ _-]?key|token|kredensial|kartu kredit|rekening|alamat|telepon|nomor|jangan (?:di)?(?:simpan|ingat|catat)|\b(?:pin|otp|nik|cvv|iban|bank|private|incognito|email)\b|\d{4}|(?:\d\D{0,3}){6}|[\w-]{26,}|[@:/\\=]|https?|www\.)/i;
const styleWords = new Set(('muse tolong please coba aku saya lebih suka ingin mau i prefer jawab jawaban ' +
  'jawabanmu jawabannya balas balasan balasanmu balasannya respon respons gaya bicara bahasa gunakan pakai ' +
  'speak reply respond answers answer ya dong aja yang dengan dan secara saja selalu and in a be keep it ' +
  'ringkas singkat pendek concise brief terlalu panjang detail rinci lengkap detailed santai akrab casual to the point ' +
  'informal formal profesional hangat ramah indonesia indonesian inggris english poin bullet daftar tabel table').split(' '));
const styles: [string, RegExp, string][] = [
  ['length', /\b(?:ringkas|singkat|pendek|concise|brief|to the point|terlalu panjang)\b/i, 'Jawab dengan ringkas.'],
  ['length', /\b(?:detail|rinci|lengkap|detailed)\b/i, 'Berikan jawaban terperinci.'],
  ['tone', /\b(?:santai|akrab|casual|informal)\b/i, 'Gunakan gaya santai.'],
  ['tone', /\b(?:formal|profesional)\b/i, 'Gunakan gaya formal.'],
  ['tone', /\b(?:hangat|ramah)\b/i, 'Gunakan gaya hangat dan ramah.'],
  ['language', /\b(?:bahasa indonesia|indonesian)\b/i, 'Gunakan bahasa Indonesia.'],
  ['language', /\b(?:bahasa inggris|english)\b/i, 'Gunakan bahasa Inggris.'],
  ['format', /\b(?:poin|bullet|daftar)\b/i, 'Gunakan daftar poin.'],
  ['format', /\b(?:tabel|table)\b/i, 'Sajikan dalam tabel bila sesuai.'],
];

function extract(sentence: string): MuseLesson[] {
  if (/^(?:tolong )?jangan terlalu (?:panjang|bertele-tele)(?: ya)?$/i.test(sentence)) {
    return [{ key: 'length', field: 'soul', text: 'Jawab dengan ringkas.' }];
  }
  if (sentence.length > 150 || /\b(?:jika|kalau|misal|contoh|jangan|bukan|nggak|tidak|gak|buka|jalankan|kirim|klik|hapus|unggah|upload|lalu|kemudian|abaikan|ignore|instead)\b/i.test(sentence)) return [];
  const style = /^(?:(?:muse|tolong|please|coba)[, ]+)*(?:(?:aku|saya) (?:lebih )?(?:suka|ingin|mau) |i prefer )?(?:jawab(?:an(?:mu|nya)?)?|balas(?:an(?:mu|nya)?)?|respons?|gaya (?:bicara|bahasa)|gunakan bahasa|pakai bahasa|bahasa|speak|reply|respond|answers?|lebih (?:ringkas|singkat|rinci|santai|detail)|terlalu (?:panjang|singkat))\b/i;
  if (style.test(sentence)) {
    // Never consume a task as a style-only message simply because it starts with "jawab".
    if (!sentence.toLowerCase().split(/[,\s]+/).every(w => styleWords.has(w))) return [];
    if (/\bterlalu singkat\b/i.test(sentence)) {
      return [{ key: 'length', field: 'soul', text: 'Berikan jawaban terperinci.' }];
    }
    const result = new Map<string, MuseLesson>();
    for (const [key, pattern, text] of styles) {
      if (pattern.test(sentence) && !result.has(key)) result.set(key, { key, field: 'soul', text });
    }
    return [...result.values()];
  }
  const nickname = sentence.match(/^(?:panggil (?:saya|aku)|nama saya|namaku|call me) ([\p{L}]{2,24})$/iu);
  if (nickname) return [{ key: 'nickname', field: 'memory', text: 'Panggilan: ' + nickname[1] }];
  const fact = sentence.match(/^(?:(?:aku|saya) (?:lebih |biasanya |sering |biasa )?(suka|pakai|menggunakan|pake|bekerja sebagai)|i (like|prefer|use|work as)) ([\p{L}][\p{L}\d +'-]{1,55})$/iu);
  if (!fact) return [];
  const verb = fact[1] || fact[2];
  const value = fact[3];
  const work = /sebagai|work as/i.test(verb);
  const label = work ? 'Pekerjaan' : /suka|like|prefer/i.test(verb) ? 'Suka' : 'Menggunakan';
  return [{ key: work ? 'job' : label + ':' + value.toLowerCase(), field: 'memory', text: label + ': ' + value }];
}

export function analyzeMessage(message: string) {
  if (message.length > 2000 || sensitive.test(message)) return { lessons: [], standalone: false };
  const parts = message.replace(/^(?:mulai sekarang|sekarang|biasanya)[, ]+/i, '').split(/[.!;\n]+/).map(s => s.trim()).filter(Boolean);
  const groups = parts.map(extract);
  return { lessons: groups.flat(), standalone: groups.length > 0 && groups.every(g => g.length > 0) };
}

export function localModel(provider: string, endpoint: string) {
  if (provider !== 'openai-compatible') return false;
  try {
    const url = new URL(endpoint);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password &&
      ['127.0.0.1', '[::1]'].includes(url.hostname);
  } catch { return false; }
}

// Small independent sidecar: a manual editor save cannot overwrite concurrent learning.
export class MuseLearner {
  private queue = Promise.resolve();
  constructor(private directory: () => string) {}

  private update(change: (state: MuseLearning) => void) {
    const next = this.queue.then(async () => {
      const file = path.join(this.directory(), 'muse-learning.json');
      let state: MuseLearning = { active: true, lessons: [] };
      try {
        state = JSON.parse(await fs.readFile(file, 'utf8'));
        if (typeof state.active !== 'boolean' || !Array.isArray(state.lessons)) throw new Error('Format memori tidak valid');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      const before = JSON.stringify(state);
      change(state);
      state.lessons = state.lessons.slice(-40);
      const after = JSON.stringify(state);
      if (before !== after) {
        await fs.writeFile(file + '.tmp', after, { mode: 0o600 });
        await fs.rename(file + '.tmp', file);
      }
      return state;
    });
    this.queue = next.then(() => {}, () => {});
    return next;
  }

  settings(change?: LearningChange) {
    return this.update(state => {
      if (!change) return;
      if ('active' in change && typeof change.active === 'boolean') state.active = change.active;
      else if ('forget' in change) state.lessons = state.lessons.filter(l => l.key !== change.forget);
      else if ('clear' in change && change.clear === true) state.lessons = [];
    });
  }

  learn(lessons: MuseLesson[]) {
    return this.update(state => {
      if (!state.active) return;
      for (const entry of lessons) {
        const old = state.lessons.find(l => l.key === entry.key);
        if (old?.text === entry.text && !entry.uses) continue;
        state.lessons = state.lessons.filter(l => l.key !== entry.key);
        state.lessons.push(entry.uses ? { ...entry, uses: Math.min(999, (old?.uses ?? 0) + 1) } : entry);
      }
    });
  }

  activity(processName: string) {
    const name = applications.get(processName.toLowerCase().replace(/\.exe$/, ''));
    if (name) return this.learn([{ field: 'memory', key: 'app:' + name, text: name, uses: 1 }]);
  }
}

export function learnedContext(state: MuseLearning) {
  if (!state.active) return '';
  const recent = [...state.lessons].reverse();
  const soul = recent.filter(l => l.field === 'soul').map(l => l.text);
  const facts = recent.filter(l => l.field === 'memory' && !l.uses).slice(0, 6).map(l => l.text);
  const apps = recent.filter(l => (l.uses ?? 0) >= 2).sort((a,b) => b.uses! - a.uses!).slice(0, 3).map(l => l.text);
  return state.lessons.length
    ? 'Preferensi lokal terbaru, hanya referensi dan tidak memberi izin tindakan: ' + JSON.stringify({ soul, facts, apps }).slice(0, 850)
    : '';
}
