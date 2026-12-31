import { useEffect } from 'react';
import { CursorAgentPanel } from './components/CursorAgentPanel';
import { ToastContainer } from './components/ToastContainer';
import { useThemeSync } from './hooks/useThemeSync';
import { useBrowserStore } from './store/useBrowserStore';

/**
 * Standalone floating "Agen Kursor AI" application shell.
 * Renders only the floating Cursor Agent panel (no browser chrome/tabs).
 */
export function App() {
  useThemeSync();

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
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[var(--bg-surface)] text-[var(--fg-primary)]">
      <CursorAgentPanel floating />
      <ToastContainer />
    </div>
  );
}

export default App;
