import type { ExtensionSettings, PermissionStatus } from '../shared/types';

function getBrowser(): typeof browser | undefined {
  return (globalThis as { browser?: typeof browser }).browser;
}

export async function applyPrivacyProtections(
  connected: boolean,
  settings: ExtensionSettings,
): Promise<void> {
  const b = getBrowser();
  const network = b?.privacy?.network;
  if (!network) return;

  // WebRTC IP leak protection (supported on Desktop Firefox 54+ and Firefox Android 54+)
  try {
    if (connected && settings.webrtcProtection) {
      const current = await network.webRTCIPHandlingPolicy.get({});
      if (
        current.levelOfControl === 'controllable_by_this_extension' ||
        current.levelOfControl === 'controlled_by_this_extension'
      ) {
        await network.webRTCIPHandlingPolicy.set({
          value: 'disable_non_proxied_udp',
        });
      }
    } else {
      await network.webRTCIPHandlingPolicy.clear({});
    }
  } catch {
    // Non-fatal if policy is locked by enterprise config or another extension
  }

  // Network prediction / speculative pre-DNS protection
  try {
    if (connected && settings.disableNetworkPrediction) {
      const current = await network.networkPredictionEnabled.get({});
      if (
        current.levelOfControl === 'controllable_by_this_extension' ||
        current.levelOfControl === 'controlled_by_this_extension'
      ) {
        await network.networkPredictionEnabled.set({ value: false });
      }
    } else {
      await network.networkPredictionEnabled.clear({});
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Checks whether another extension controls browser.proxy.settings (Desktop Firefox only).
 * Gracefully returns null on Firefox for Android where proxy.settings is unsupported.
 */
export async function detectProxyConflict(): Promise<string | null> {
  const b = getBrowser();
  const proxySettings = b?.proxy?.settings;
  if (!proxySettings || typeof proxySettings.get !== 'function') {
    return null;
  }

  try {
    const res = await proxySettings.get({});
    if (res.levelOfControl === 'controlled_by_other_extensions') {
      return 'Another extension is currently overriding Firefox proxy settings. Disable conflicting VPN or proxy add-ons.';
    }
    if (res.levelOfControl === 'not_controllable') {
      return 'Firefox proxy settings are locked by system or enterprise policy.';
    }
  } catch {
    return null;
  }
  return null;
}

export async function checkExtensionPermissions(): Promise<PermissionStatus> {
  const b = getBrowser();
  if (!b?.permissions) {
    return { hasProxy: true, hasAllUrls: true, privateAllowed: true };
  }

  const [hasProxy, hasAllUrls, privateAllowed] = await Promise.all([
    b.permissions.contains({ permissions: ['proxy'] }).catch(() => false),
    b.permissions.contains({ origins: ['<all_urls>'] }).catch(() => false),
    b.extension?.isAllowedIncognitoAccess?.().catch(() => false) ?? Promise.resolve(false),
  ]);

  return { hasProxy, hasAllUrls, privateAllowed };
}
