import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

interface BuildState {
  isBuilding: boolean;
  isCancelling: boolean;
  outcome: 'idle' | 'finished' | 'failed' | 'cancelled';
  cancelBuild: () => void;
  isRunning: boolean;
  setBuilding: (v: boolean) => void;
  setRunning: (v: boolean) => void;
}

const BuildStateContext = createContext<BuildState | undefined>(undefined);

export const BuildStateProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isBuilding, setIsBuilding] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [outcome, setOutcome] = useState<'idle' | 'finished' | 'failed' | 'cancelled'>('idle');
  const [isRunning, setIsRunning] = useState(false);

  useEffect(() => {
    if (!window.electronAPI || !window.electronAPI.on) return;

    const compileProgress = (_e: any, payload: any) => {
      try {
        const status = payload && payload.status ? payload.status : null;
        if (status === 'started' || status === 'running') { setIsBuilding(true); setOutcome('idle'); }
        if (status === 'cancelling') { setIsBuilding(true); setIsCancelling(true); }
        if (status === 'finished' || status === 'cancelled' || status === 'failed') { setOutcome(status); setIsBuilding(false); setIsCancelling(false); }
      } catch (e) {}
    };

    const compileError = (_e: any, payload: any) => {
      // The session's terminal event releases controls after cleanup, not error logs.
    };

    const emulatorStarted = () => setIsRunning(true);
    const emulatorStopped = () => setIsRunning(false);

    window.electronAPI.on('compile-progress', compileProgress);
    window.electronAPI.on('compile-error', compileError);
    window.electronAPI.on('emulator-started', emulatorStarted);
    window.electronAPI.on('emulator-stopped', emulatorStopped);

    return () => {
      try { window.electronAPI.removeListener('compile-progress', compileProgress); } catch (e) {}
      try { window.electronAPI.removeListener('compile-error', compileError); } catch (e) {}
      try { window.electronAPI.removeListener('emulator-started', emulatorStarted); } catch (e) {}
      try { window.electronAPI.removeListener('emulator-stopped', emulatorStopped); } catch (e) {}
    };
  }, []);

  const setBuilding = useCallback((v: boolean) => setIsBuilding(v), []);
  const setRunning = useCallback((v: boolean) => setIsRunning(v), []);
  const cancelBuild = useCallback(() => {
    setIsCancelling(true);
    window.electronAPI.send('stop-build', null);
  }, []);
  const contextValue = useMemo(() => ({ isBuilding, isCancelling, outcome, cancelBuild, isRunning, setBuilding, setRunning }), [isBuilding, isCancelling, outcome, cancelBuild, isRunning, setBuilding, setRunning]);

  return (
    <BuildStateContext.Provider value={contextValue}>
      {children}
    </BuildStateContext.Provider>
  );
};

export function useBuildState() {
  const ctx = useContext(BuildStateContext);
  if (!ctx) throw new Error('useBuildState must be used within BuildStateProvider');
  return ctx;
}
