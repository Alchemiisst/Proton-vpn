import { useEffect, useState } from 'react';
import { ArrowRight, RefreshCw, ShieldOff } from 'lucide-react';
import { applyThemeAttribute, sendRuntimeMessage } from '../../shared/browserApi';
import type { VpnPublicState } from '../../shared/types';
import { ScallopShield } from '../components/ScallopShield';

interface BlockedAppProps {
  demoTargetUrl?: string;
  onResolved?: (action: 'reconnected' | 'disconnected') => void;
}

function getSafeTargetUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

export function BlockedApp({ demoTargetUrl, onResolved }: BlockedAppProps) {
  const [busy, setBusy] = useState<'reconnect' | 'disconnect' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastServer, setLastServer] = useState<string | null>(null);

  const queryTarget =
    demoTargetUrl ??
    (typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('target')
      : null);
  const safeTarget = getSafeTargetUrl(queryTarget);

  useEffect(() => {
    sendRuntimeMessage<VpnPublicState>({ type: 'GET_STATE' }).then((state) => {
      applyThemeAttribute(state.settings.theme, state.settings.accentColor);
      setLastServer(state.lastTarget?.name ?? null);
      if (state.lastError) setErrorMsg(state.lastError);
    });
  }, []);

  async function handleReconnect() {
    setBusy('reconnect');
    setErrorMsg(null);
    try {
      const next = await sendRuntimeMessage<VpnPublicState>({ type: 'RECONNECT' });
      if (next.status === 'connected') {
        if (onResolved) {
          onResolved('reconnected');
          return;
        }
        if (safeTarget) {
          window.location.replace(safeTarget);
        }
      } else {
        setErrorMsg(next.lastError ?? 'Could not reconnect yet. Check your internet connection.');
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleDisconnect() {
    setBusy('disconnect');
    try {
      await sendRuntimeMessage<VpnPublicState>({ type: 'DISCONNECT' });
      if (onResolved) {
        onResolved('disconnected');
        return;
      }
      if (safeTarget) {
        window.location.replace(safeTarget);
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="flex min-h-[520px] items-center justify-center p-4">
      <section
        aria-labelledby="blocked-heading"
        className="w-full max-w-md rounded-[32px] p-6 text-center"
        style={{ backgroundColor: 'var(--md-sys-color-surface-container)' }}
      >
        <div className="flex justify-center">
          <ScallopShield status="kill_switch" size={88} />
        </div>

        <h1
          id="blocked-heading"
          className="mt-4 text-2xl font-bold tracking-tight"
          style={{ color: 'var(--md-sys-color-error)' }}
        >
          Traffic Blocked by Kill Switch
        </h1>

        <p className="mt-2 text-sm" style={{ color: 'var(--md-sys-color-on-surface-variant)' }}>
          Your Proton VPN tunnel was interrupted. To keep your real IP address private, Firefox
          halted this request instead of falling back to a direct connection.
        </p>

        {safeTarget && (
          <div
            className="font-mono-num mt-4 break-all rounded-2xl px-3.5 py-2.5 text-left text-xs"
            style={{
              backgroundColor: 'var(--md-sys-color-surface-container-low)',
              color: 'var(--md-sys-color-on-surface-variant)',
            }}
          >
            {safeTarget}
          </div>
        )}

        {errorMsg && (
          <p
            role="alert"
            className="mt-3 rounded-xl px-3 py-2 text-xs font-medium"
            style={{
              backgroundColor: 'var(--md-sys-color-error-container)',
              color: 'var(--md-sys-color-on-error-container)',
            }}
          >
            {errorMsg}
          </p>
        )}

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleReconnect}
            className="m3e-interactive m3e-hero-cta flex min-h-12 items-center justify-center gap-2 px-5 py-3 text-sm font-semibold disabled:opacity-60"
            style={{
              backgroundColor: 'var(--md-sys-color-primary)',
              color: 'var(--md-sys-color-on-primary)',
            }}
          >
            <RefreshCw size={16} className={busy === 'reconnect' ? 'animate-spin' : ''} />
            <span>
              {busy === 'reconnect'
                ? 'Reconnecting...'
                : lastServer
                  ? `Reconnect to ${lastServer} & Resume`
                  : 'Reconnect Proton VPN & Resume'}
            </span>
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={handleDisconnect}
            className="m3e-interactive flex min-h-11 items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-semibold disabled:opacity-60"
            style={{
              backgroundColor: 'var(--md-sys-color-surface-container-highest)',
              color: 'var(--md-sys-color-on-surface)',
            }}
          >
            <ShieldOff size={16} />
            <span>Disconnect &amp; Continue Unprotected</span>
            <ArrowRight size={15} />
          </button>
        </div>
      </section>
    </main>
  );
}
