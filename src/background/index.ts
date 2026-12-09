import { verifyMaskedIp } from '../shared/relays';
import type { RuntimeMessage } from '../shared/types';
import { createProxyEngine } from './proxyEngine';
import { createVpnStateMachine } from './stateMachine';
import { getCachedCredentialsSync, getOrFetchProxyCredentials } from './tokenService';

const machine = createVpnStateMachine({
  // Extension fetches honour proxy.onRequest, so this round trip actually travels
  // through the relay and proves the local port is listening.
  probeRelay: (target) => verifyMaskedIp(target),
});

const proxyEngine = createProxyEngine({
  getSnapshot: () => machine.getEngineSnapshot(),
  getCredentialsSync: () => getCachedCredentialsSync(),
  fetchCredentialsAsync: (forceRefresh) => getOrFetchProxyCredentials({ forceRefresh }),
  getRelayCredentialsSync: (relayId) => machine.getRelayCredentialsSync(relayId),
  onCredentialsFailure: async (err) => {
    await machine.handleConnectionError(err);
  },
});

/**
 * Firefox MV3 Event Page Requirement:
 * ALL WebExtension listeners MUST be registered synchronously at top-level evaluation
 * so Firefox wakes the dormant Event Page when any request, auth challenge, alarm,
 * or popup message fires.
 */
if (typeof browser !== 'undefined') {
  if (browser.proxy?.onRequest) {
    browser.proxy.onRequest.addListener(
      (details) =>
        proxyEngine.handleProxyRequest({
          url: details.url,
          requestId: details.requestId,
          type: details.type,
        }),
      { urls: ['<all_urls>'] },
    );
  }

  if (browser.proxy?.onError) {
    let recentProxyErrors: number[] = [];
    browser.proxy.onError.addListener((err) => {
      console.warn('[ProtonVPN-FF] Proxy error:', err.message);

      // A local relay that dies mid-session would otherwise black-hole browsing.
      // After a burst of proxy failures, re-probe the active relay and recover.
      const now = Date.now();
      recentProxyErrors = recentProxyErrors.filter((t) => now - t < 8_000);
      recentProxyErrors.push(now);
      if (recentProxyErrors.length >= 3) {
        recentProxyErrors = [];
        void machine.probeActiveRelay();
      }
    });
  }

  if (browser.webRequest?.onAuthRequired) {
    browser.webRequest.onAuthRequired.addListener(
      (details) =>
        proxyEngine.handleAuthRequired({
          requestId: details.requestId,
          isProxy: details.isProxy,
          url: details.url,
        }),
      { urls: ['<all_urls>'] },
      ['blocking'],
    );
  }

  if (browser.webRequest?.onCompleted) {
    browser.webRequest.onCompleted.addListener(
      (details) => proxyEngine.clearAuthRetry(details.requestId),
      { urls: ['<all_urls>'] },
    );
  }

  if (browser.webRequest?.onErrorOccurred) {
    browser.webRequest.onErrorOccurred.addListener(
      (details) => {
        proxyEngine.clearAuthRetry(details.requestId);

        // When Kill Switch blocks a top-level HTTP(S) page via 127.0.0.1:9, show friendly interstitial
        const snap = machine.getEngineSnapshot();
        if (
          snap.status === 'kill_switch' &&
          details.type === 'main_frame' &&
          details.tabId >= 0 &&
          (details.url.startsWith('http://') || details.url.startsWith('https://')) &&
          details.error.includes('PROXY')
        ) {
          const blockedUrl = browser.runtime.getURL(
            `blocked.html?target=${encodeURIComponent(details.url)}`,
          );
          browser.tabs.update(details.tabId, { url: blockedUrl }).catch(() => undefined);
        }
      },
      { urls: ['<all_urls>'] },
    );
  }

  if (browser.runtime?.onMessage) {
    browser.runtime.onMessage.addListener((message: unknown) => {
      if (!message || typeof message !== 'object' || !('type' in message)) {
        return undefined;
      }
      return machine.handleMessage(message as RuntimeMessage);
    });
  }

  if (browser.alarms?.onAlarm) {
    browser.alarms.onAlarm.addListener((alarm) => {
      void machine.handleAlarm(alarm.name);
    });
  }

  const dnrApi = browser.declarativeNetRequest as
    | (typeof browser.declarativeNetRequest & {
        onRuleMatchedDebug?: {
          addListener: (cb: (info: { rule: { ruleId: number } }) => void) => void;
        };
      })
    | undefined;
  if (dnrApi?.onRuleMatchedDebug) {
    dnrApi.onRuleMatchedDebug.addListener((info) => {
      if (typeof info?.rule?.ruleId === 'number') {
        machine.handleNetshieldRuleMatched(info.rule.ruleId);
      }
    });
  }

  if (browser.idle?.onStateChanged) {
    browser.idle.onStateChanged.addListener((newState) => {
      // On wake/active after system sleep, proactively refresh Proton proxy credentials if connected
      const snap = machine.getEngineSnapshot();
      if (
        newState === 'active' &&
        snap.status === 'connected' &&
        snap.activeTarget?.source !== 'relay'
      ) {
        const creds = getCachedCredentialsSync();
        if (!creds || Date.now() >= creds.renewAt) {
          getOrFetchProxyCredentials({ forceRefresh: true }).catch((err) =>
            machine.handleConnectionError(err),
          );
        }
      }
    });
  }

  if (browser.runtime?.onStartup) {
    browser.runtime.onStartup.addListener(() => {
      void machine.handleBrowserStartup().finally(() => proxyEngine.markHydrated());
    });
  }

  if (browser.runtime?.onInstalled) {
    browser.runtime.onInstalled.addListener(() => {
      void machine.hydrate().finally(() => proxyEngine.markHydrated());
    });
  }
}

// Hydrate persisted state immediately on Event Page boot, then run the same
// start-at-launch auto-connect path. Firefox for Android does not always fire
// runtime.onStartup, so without this the VPN would stay off until a manual tap.
void machine
  .hydrate()
  .finally(() => {
    proxyEngine.markHydrated();
    void machine.handleBrowserStartup().catch(() => undefined);
  });
