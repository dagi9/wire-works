import React, { useEffect, useState } from 'react';
import { getDesktopBridge, type DesktopUpdateState } from '../desktop/updateBridge';

export function DesktopUpdateStatus() {
  const bridge = getDesktopBridge();
  const [appVersion, setAppVersion] = useState<string | undefined>();
  const [state, setState] = useState<DesktopUpdateState>({ status: bridge ? 'idle' : 'development' });

  useEffect(() => {
    if (!bridge) return undefined;
    let mounted = true;
    bridge.getAppInfo().then((info) => {
      if (!mounted) return;
      setAppVersion(info.version);
      setState(info.updateState ?? { status: 'idle' });
    }).catch((error) => {
      if (!mounted) return;
      setState({ status: 'error', message: error instanceof Error ? error.message : String(error) });
    });
    const unsubscribe = bridge.onUpdateState(setState);
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [bridge]);

  if (!bridge) return null;

  const ready = state.status === 'downloaded';
  const statusLabel = state.status === 'available' || state.status === 'downloading'
    ? `Update ${state.percent === undefined ? '' : `${state.percent}%`}`.trim()
    : state.status === 'up-to-date'
      ? 'Up to date'
      : state.status === 'checking'
        ? 'Checking…'
        : state.status === 'error'
          ? 'Update unavailable'
          : 'Auto-update on';

  return (
    <span className="desktop-update" title={state.message ?? 'koko wire works desktop updates'}>
      <span className="mono">v{appVersion ?? '…'}</span>
      <button type="button" onClick={() => void bridge.checkForUpdates()}>{statusLabel}</button>
      {ready && <button type="button" className="update-ready" onClick={() => void bridge.installUpdate()}>Restart & update</button>}
    </span>
  );
}
