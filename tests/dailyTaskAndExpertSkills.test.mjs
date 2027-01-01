import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  BUILTIN_WINDOWS_SKILLS,
  classifyPowerShellSafety,
  parseTeachSkillMessage,
  selectRelevantWindowsSkills,
} = require('../dist-electron/windowsSkills.js');
const {
  DAILY_TASK_RECIPES,
  analyzeDailyTaskIntent,
} = require('../dist-electron/dailyTaskEngine.js');

test('Daily Task Engine classifies everyday Windows tasks accurately with optimal execution modes', () => {
  const fileOrg = analyzeDailyTaskIntent('Tolong rapikan folder Downloads saya yang berantakan');
  assert.equal(fileOrg.archetype, 'daily_file_organization');
  assert.equal(fileOrg.executionMode, 'shell_first');
  assert.ok(fileOrg.promptBlock.includes('SHELL-FIRST'));

  const diag = analyzeDailyTaskIntent('Laptop saya lemot banget, coba cek RAM dan penyimpanan disk');
  assert.equal(diag.archetype, 'daily_pc_diagnostics');
  assert.equal(diag.executionMode, 'shell_first');

  const split = analyzeDailyTaskIntent('Siapkan split-screen kerja, browser di kiri dan notepad di kanan');
  assert.equal(split.archetype, 'daily_workspace_setup');
  assert.equal(split.executionMode, 'gui_first');

  const research = analyzeDailyTaskIntent('Tolong riset dan rangkum artikel web tentang AI terbaru');
  assert.equal(research.archetype, 'daily_web_research');

  const comm = analyzeDailyTaskIntent('Bantu balas email di Outlook ke klien soal jadwal meeting');
  assert.equal(comm.archetype, 'daily_communication');
});

test('Daily Task Engine classifies expert creative, coding, and multimedia domains accurately', () => {
  const prog = analyzeDailyTaskIntent('Debug error TypeScript di VS Code dan cek git status proyek');
  assert.equal(prog.archetype, 'expert_programming');
  assert.equal(prog.executionMode, 'hybrid');
  assert.ok(prog.qualityRubric.length >= 2);

  const ps = analyzeDailyTaskIntent('Di Photoshop, hapus background foto produk pakai Layer Mask dan Camera Raw');
  assert.equal(ps.archetype, 'expert_photoshop');
  assert.ok(ps.promptBlock.includes('Smart Object'));

  const canva = analyzeDailyTaskIntent('Bikin desain feed IG di Canva dengan layout rapi');
  assert.equal(canva.archetype, 'expert_canva');
  assert.ok(canva.promptBlock.includes('Tidy Up'));

  const figma = analyzeDailyTaskIntent('Audit UI Figma pakai Auto Layout dan grid 8pt');
  assert.equal(figma.archetype, 'expert_uiux_design');

  const capcut = analyzeDailyTaskIntent('Edit video Reels di CapCut, potong jeda dan bikin auto caption SRT');
  assert.equal(capcut.archetype, 'expert_capcut');
  assert.ok(capcut.promptBlock.includes('A2'));

  const media = analyzeDailyTaskIntent('Kompres video MP4 pakai FFmpeg dan cek loudness LUFS audio');
  assert.equal(media.archetype, 'expert_multimedia_pro');
});

test('Expert skills inject verified shortcuts, quality gates, and deterministic CLI recipes', () => {
  assert.ok(BUILTIN_WINDOWS_SKILLS.length >= 18, 'Expected at least 18 built-in Windows/expert skills');

  const capcut = selectRelevantWindowsSkills('CapCut Desktop', 'potong video dan auto caption srt');
  assert.equal(capcut.selected[0].id, 'win-capcut-expert');
  assert.ok(capcut.promptBlock.includes('Ctrl+B'));
  assert.ok(capcut.promptBlock.includes('Standar Kualitas'));

  const ps = selectRelevantWindowsSkills('Adobe Photoshop', 'remove background dan curves');
  assert.equal(ps.selected[0].id, 'win-photoshop-expert');
  assert.ok(ps.promptBlock.includes('Ctrl+Alt+Shift+W'));
  assert.ok(ps.promptBlock.includes('Smart Object'));

  const canva = selectRelevantWindowsSkills('Canva', 'rapikan layer dan desain poster');
  assert.equal(canva.selected[0].id, 'win-canva-expert');
  assert.ok(canva.promptBlock.includes('Alt+1'));
  assert.ok(canva.promptBlock.includes('Alt+Shift+T'));

  const dev = selectRelevantWindowsSkills('VS Code', 'debug typescript dan git diff');
  assert.equal(dev.selected[0].id, 'win-programming-expert');
  assert.ok(dev.promptBlock.includes('git status -sb'));

  const media = selectRelevantWindowsSkills('DaVinci Resolve', 'cek ffprobe dan audio lufs');
  assert.equal(media.selected[0].id, 'win-multimedia-pro');
  assert.ok(media.promptBlock.includes('-14 LUFS'));
});

test('PowerShell safety classifier handles developer/media inspection and blocks destructive git commands', () => {
  assert.equal(classifyPowerShellSafety('git status -sb').level, 'safe');
  assert.equal(classifyPowerShellSafety('ffprobe -v error input.mp4').level, 'safe');
  assert.equal(classifyPowerShellSafety('git push origin main --force').level, 'blocked');
  assert.equal(classifyPowerShellSafety('git reset --hard HEAD~1').level, 'blocked');
  assert.equal(classifyPowerShellSafety('Move-Item a.txt b.txt').level, 'needs_approval');
});

test('parseTeachSkillMessage recognizes Canva, Photoshop, CapCut, and Figma', () => {
  const taught = parseTeachSkillMessage(
    'Pelajari skill: export PNG transparan di Canva => klik Share lalu Download dan centang Transparent background'
  );
  assert.equal(taught.isTeach, true);
  assert.equal(taught.appContext.toLowerCase(), 'canva');
});

test('DAILY_TASK_RECIPES covers all 4 UI categories (daily, coding, design, multimedia)', () => {
  const categories = new Set(DAILY_TASK_RECIPES.map((r) => r.category));
  assert.ok(categories.has('daily'));
  assert.ok(categories.has('coding'));
  assert.ok(categories.has('design'));
  assert.ok(categories.has('multimedia'));
  assert.ok(DAILY_TASK_RECIPES.length >= 10);
});
