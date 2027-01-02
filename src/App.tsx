import { useEffect } from 'react';
import { CursorAgentPanel } from './components/CursorAgentPanel';
import { ToastContainer } from './components/ToastContainer';
import { useThemeSync } from './hooks/useThemeSync';
import { useBrowserStore } from './store/useBrowserStore';
import { isElectronRuntime } from './utils/runtime';

/**
 * Standalone webcam-anchored iPhone Liquid Glass Dynamic Island shell.
 * Transparent in Electron desktop mode so it floats horizontally right beneath
 * the webcam; shows a subtle glass-refraction desktop backdrop in browser preview.
 */
export function App() {
  useThemeSync();
  const isElectron = isElectronRuntime();

  useEffect(() => {
    const bridge = window.frameMuse;
    if (!bridge) {
      return undefined;
    }

    const offCursorAgent = bridge.onCursorAgentState((agentState) => {
      useBrowserStore.getState().setCursorAgentState(agentState);
    });

    void bridge
      .getCursorAgentState()
      .then((agentState) => {
        useBrowserStore.getState().setCursorAgentState(agentState);
      })
      .catch(() => undefined);

    return () => {
      offCursorAgent();
    };
  }, []);

  return (
    <div
      className={
        isElectron
          ? 'flex h-[100dvh] w-full flex-col items-center justify-start overflow-hidden bg-transparent px-1.5 pt-1 text-[var(--fg-primary)]'
          : 'liquid-preview-backdrop flex h-[100dvh] w-full flex-col items-center justify-start overflow-hidden px-4 pt-2 text-[var(--fg-primary)]'
      }
    >
      {/* Subtle webcam lens indicator only in browser preview to show alignment */}
      {!isElectron ? (
        <div
          aria-hidden="true"
          className="mb-1.5 flex items-center gap-1.5 rounded-full bg-black/80 px-2.5 py-0.5 text-[9.5px] font-medium text-white/75 shadow-sm"
        >
          <span className="h-2 w-2 rounded-full bg-slate-700 ring-1 ring-sky-400/50" />
          <span>Webcam Anchor · frameMuse Liquid Island</span>
        </div>
      ) : null}
      <CursorAgentPanel floating />
      <ToastContainer />
    </div>
  );
}

export default App;
