/**
 * Content script injected at document_start on https://account.proton.me/* and
 * https://account.protonvpn.com/* to relay Proton's session-fork postMessage
 * to the Firefox MV3 Event Page background script.
 */
(() => {
  const ALLOWED_ROOTS = ['proton.me', 'protonvpn.com'];

  function isTrustedOrigin(origin: string): boolean {
    try {
      const parsed = new URL(origin);
      if (parsed.protocol !== 'https:') return false;
      const host = parsed.hostname.toLowerCase();
      return ALLOWED_ROOTS.some((root) => host === root || host.endsWith(`.${root}`));
    } catch {
      return false;
    }
  }

  window.addEventListener(
    'message',
    (event: MessageEvent) => {
      if (event.source !== window) return;
      if (!isTrustedOrigin(event.origin)) return;

      const data = event.data as
        | {
            type?: string;
            token?: string;
            extension?: string;
            payload?: { selector?: string; state?: string; persistent?: boolean };
          }
        | undefined;

      if (!data || typeof data !== 'object') return;
      const payload = data.payload;
      if (!payload || typeof payload.selector !== 'string' || typeof payload.state !== 'string') {
        return;
      }

      browser.runtime
        .sendMessage({
          type: 'PROTON_FORK_RELAY',
          payload: {
            selector: payload.selector,
            state: payload.state,
            persistent: payload.persistent,
          },
          token: data.token,
          extension: data.extension,
        })
        .then((response) => {
          if (response) {
            window.postMessage(response, event.origin);
          }
        })
        .catch(() => {
          window.postMessage(
            {
              ...(data.token ? { token: data.token } : {}),
              type: 'error',
              payload: { message: 'Could not reach Proton VPN for Firefox background worker.' },
            },
            event.origin,
          );
        });
    },
    false,
  );
})();
