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

## SuperAgent v4 capabilities

- **Multi-Agent Orchestration (`electron/multiAgentOrchestrator.ts`)**: Breaks goals into a verifiable Goal DAG (**Planner**), audits proposed actions before touching the OS (**Critic**), and tracks progress while inserting recovery nodes after 3 stalled attempts (**Verifier**).
- **Set-of-Mark & Native Browser DOM Bridge (`electron/setOfMark.ts`, `electron/browserDomBridge.ts`)**: Prioritizes UIA elements as `[M1..Mn]` by focus and interactivity, executes direct WebContents `dom_action` calls, and detects CAPTCHAs for safe human handoff.
- **System-1 / System-2 Cognitive Engine & 7 SOP Playbooks (`electron/cognitiveEngine.ts`, `knowledge/*.md`)**: Switches between fast execution and deeper reasoning based on task complexity, indexing 7 built-in playbooks (Windows/PowerShell, Programming/Git, Figma/UI/UX, Photoshop, Canva, CapCut/FFmpeg, Office) plus custom `.md` playbooks in `userData/knowledge/`.
- **Evolution Tab & Proactive Scheduler (`electron/proactiveScheduler.ts`)**: Shows evolution level and indexed shard counts, edits custom `.md` playbooks in-app, and runs scheduled tasks only while the agent is idle.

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
| `node --test` | Run the full test suite after `npm run build:all` |
| `npm run electron:build:win` | Package the NSIS installer and portable `.exe` into `release/` |
