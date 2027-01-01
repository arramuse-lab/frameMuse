# frameMuse

**English** | [Bahasa Indonesia](README.id.md)

**A Windows AI desktop agent that operates apps using your mouse and keyboard.** Type a task in the floating panel, pick a target window, and follow every step live from the same panel.

> Open Notepad and type three meeting agenda points. Leave the document open without saving it.

## Download for Windows x64

1. Sign in to GitHub and open [Build Windows (.exe)](https://github.com/arramuse-lab/frameMuse/actions/workflows/build-windows.yml?query=branch%3Amain+is%3Asuccess).
2. Open the latest build with a green checkmark. Under **Artifacts**, click **frameMuse-windows-x64**.
3. Extract the ZIP archive. Run **Setup** to install the app, or launch the **portable** executable directly.

GitHub keeps build artifacts for 30 days. If the latest archive has expired, you can [build the package yourself](#development).

## Run your first task

1. In the **API** tab, choose Gemini, OpenAI, or **Ollama / Custom**. Pick a vision-capable model, add an API key if required, then click **Simpan Pengaturan** (Save Settings) and **Uji Koneksi** (Test Connection).
2. In the **Perintah** (Command) tab, choose a target window or screen and pick your confirmation level (**Konfirmasi tiap aksi**, **Auto PS**, or **Mode Turbo**). For a first run, enable **Konfirmasi tiap aksi** (confirm every action) and test on a blank window without personal data.
3. Type an instruction or pick a 1-click recipe under **Harian** (Daily), **Coding**, **Desain** (Design), or **Video**. Review the prompt and target before clicking **Jalankan Agen** (Run Agent) or pressing `Ctrl+Enter`.

Press **Stop Darurat** (`Ctrl+Shift+Esc`) to abort a run at any time, and `Alt+Shift+M` to bring the floating frameMuse panel forward from any Windows app. Actions already executed remain in effect.

| Task | Example prompt |
| --- | --- |
| Workspace layout | Open the browser on the left and Notepad on the right. |
| File inspection | Group the contents of Downloads by file type. Show the plan without moving any files. |
| Code review | Read the error message in VS Code and explain its cause without editing any files. |

## Turbo Mode & Auto-Approve

Speed and approval controls are available directly in the **Perintah** tab, on the **confirmation banner** during a run, and in full detail under **API → Keamanan & Eksekusi**:

| Setting | Behavior |
| --- | --- |
| **Mode Turbo** (`turboMode`) | Shortens inter-step and batch action delays while automatically enabling **Auto PS**, **routine confirmation auto-approve**, and **fast mode**. |
| **Auto PS** (`autoApprovePowerShell`) | Runs non-destructive PowerShell commands (`run_command`, such as organizing/moving files, `npm`, `ffmpeg`, or ZIP operations) without a permission prompt. Also available mid-run via **Izinkan & Auto-Approve PS** on the approval banner. |
| **Auto-Approve Routine Confirmations** (`autoApproveConfirmations`) | Skips routine confirmation dialogs (moving files, builds, clipboard access, closing windows) so multi-step tasks finish without stopping. |
| **Confirm Every Action** (`requireApproval`) | Prompts for manual approval before each click, keystroke, or command runs (automatically turns off Turbo Mode). |

**Safeguards that stay active even in Turbo Mode:**
- Destructive PowerShell commands (`Format-Volume`, `Clear-Disk`, `diskpart`, `shutdown`, `Remove-Item -Recurse -Force`, `Invoke-Expression`/`-enc`, credential access, `git push --force`, `git reset --hard`) are always **blocked by Zero-Trust rules**.
- Sensitive prompts involving **CAPTCHA / human verification, login / 2FA / passwords, payments / financial transactions, and permanent deletion** always **pause for user confirmation**.

## SuperAgent v4–v11 capabilities

- **Multi-Agent Orchestration (`electron/multiAgentOrchestrator.ts`)**: Breaks goals into a verifiable Goal DAG (**Planner**), audits proposed actions before touching the OS (**Critic**), and tracks progress while inserting recovery nodes after 3 stalled attempts (**Verifier**).
- **Set-of-Mark & Native Browser DOM Bridge (`electron/setOfMark.ts`, `electron/browserDomBridge.ts`)**: Prioritizes UIA elements as `[M1..Mn]` by focus and interactivity, executes direct WebContents `dom_action` calls, and detects CAPTCHAs for safe human handoff.
- **4-Layer Cognitive Architecture (`v5–v6`: `reflexRouter.ts`, `semanticActionCache.ts`, `cognitiveEngine.ts`, `metaCognition.ts`)**: Adds a zero-latency **System-0 Reflex Router** (`<50ms` deterministic launch/URL/diagnostics), **System-0.5 Semantic Action Cache** (`<15ms` verified replay), delta-aware context compression, Bayesian strategy bandit, and dual-model escalation.
- **Self-Healing & Simulation Benchmark (`v7`: `selfHealingEngine.ts`, `dailyTaskBenchmark.ts`)**: Classifies runtime errors with bounded exponential backoff, stale-UIA target recovery, and a 12-scenario simulation suite (`npm run benchmark`).
- **Live Scorecard & Cross-PC Skill Transfer (`v8`: `skillBundleTransfer.ts`)**: Runs the 12-scenario benchmark right inside the **Evolution** tab and exports/imports Zero-Trust redacted `.json` skill & playbook bundles between Windows PCs (2 MB limit, smart deduplicating merge).
- **Extra-High-Effort Test-Time Compute (`v9`: `testTimeComputeEngine.ts`)**: Scales lightweight models (`gemini-3.5-flash-lite`, `gemini-helium`, `gpt-4o-mini`) with a 6-stage deliberation scaffold, parallel Best-of-3 specialist tournament, 7-criterion deterministic verifier + consensus voting, optional self-critique refinement pass, **Reasoning Effort** selector (`extra_high` / `high` / `balanced`), and **Model Lock**.
- **Proactive Initiative & IF→THEN Automations (`v10`: `proactiveInitiativeEngine.ts`, `proactiveScheduler.ts`)**: Monitors local Windows telemetry (RAM pressure, `Downloads` clutter, active app, repeated workflows) with cooldown-protected rules (`suggest_first` default) plus periodic scheduled tasks while idle.
- **21 Built-In Skills, 8 SOP Playbooks & CapCut Creative Template Mastery (`v11`: `knowledge/01..08*.md`)**: Adds the bundled CapCut template mastery playbook (9:16/16:9/1:1 ratios, beat sync splits, keyframe Graphs curves, Speed Curve + Optical Flow, Motion Blur masking transitions, Adjust/HSL/Vignette grading, Auto-Caption review + SFX, placeholder clips, and Post as Template) plus 2 one-click recipes.

## Memory and privacy

In the **Memori** tab, open **Profil Lokal Muse** to manage response style and preferences. Under **6-Tier MEMORY.md**, you can teach new procedures, inspect stored facts, and delete incorrect entries.

- **On device**, frameMuse stores profiles, learned notes, custom playbooks, and schedules inside Electron's `userData` directory. These files are unencrypted—do not store passwords, API keys, or sensitive data there.
- **With cloud models**, prompts, screenshots, window metadata, and task context may be sent to your chosen AI provider. This context can include learned facts and procedures, clipboard text, or PowerShell output.

For sensitive tasks, use a trusted local model server that does not forward requests externally. Close unnecessary windows and review actions before approving them.

## Development

Requires Node.js 22 and npm on Windows x64. Run from the repository root:

```sh
npm ci
npm run electron:dev
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Preview the UI in a browser without Windows desktop control |
| `npm run typecheck` | Run TypeScript type checks |
| `npm run build:all` | Build the React renderer and Electron main process |
| `npm run benchmark` | Run the 12-scenario agent simulation benchmark |
| `node --test` | Run the full test suite after `npm run build:all` |
| `npm run electron:build:win` | Package the NSIS installer and portable `.exe` into `release/` |
