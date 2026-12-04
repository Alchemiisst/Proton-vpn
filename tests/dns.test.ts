import { describe, expect, it, vi } from 'vitest';
import {
  formatFirefoxDohKeys,
  resolveDohEndpoint,
  testDohResolver,
  validateDohUrl,
} from '../src/shared/dns';
import type { DnsPreset } from '../src/shared/types';

describe('Custom DNS validation, Firefox DoH keys & live resolver test', () => {
  it('validates HTTPS DoH URLs and rejects plaintext or non-DoH paths', () => {
    expect(validateDohUrl('https://dns.quad9.net/dns-query').valid).toBe(true);
    expect(validateDohUrl('https://example.org/custom/dns-query').valid).toBe(true);
    expect(validateDohUrl('https://dns.nextdns.io/a1b2c3').valid).toBe(true);
    expect(validateDohUrl('https://dns.google/resolve').valid).toBe(true);

    expect(validateDohUrl('http://dns.quad9.net/dns-query').valid).toBe(false);
    expect(validateDohUrl('https://example.org/not-doh').valid).toBe(false);
    expect(validateDohUrl('not a url').valid).toBe(false);
    expect(validateDohUrl('').valid).toBe(false);
  });

  it('formats all three Firefox about:config DoH keys cleanly', () => {
    const keys = formatFirefoxDohKeys('quad9', '');
    expect(keys).toBe(
      [
        'network.trr.mode=3',
        'network.trr.uri=https://dns.quad9.net/dns-query',
        'network.trr.custom_uri=https://dns.quad9.net/dns-query',
      ].join('\n'),
    );
  });

  it('tests all five presets and reports pass/fail with fix keys', async () => {
    const okFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toContain('type=A');
      expect((init?.headers as Record<string, string>)?.Accept).toBe('application/dns-json');
      return new Response(
        JSON.stringify({ Status: 0, Answer: [{ data: '185.159.157.1' }] }),
        { status: 200, headers: { 'Content-Type': 'application/dns-json' } },
      );
    });

    const presets: DnsPreset[] = ['system', 'cloudflare', 'quad9', 'mullvad', 'custom'];
    for (const preset of presets) {
      const customUrl = preset === 'custom' ? 'https://doh.opendns.com/dns-query' : '';
      expect(resolveDohEndpoint(preset, customUrl)).toBeTruthy();
      const res = await testDohResolver(preset, customUrl, okFetch);
      expect(res.ok).toBe(true);
      expect(res.answers).toContain('185.159.157.1');
    }

    const failFetch = vi.fn(async () => new Response('Unavailable', { status: 503 }));
    const failed = await testDohResolver('cloudflare', '', failFetch);
    expect(failed.ok).toBe(false);
    expect(failed.fixKeys).toContain('network.trr.mode=3');
    expect(failed.fixKeys).toContain('network.trr.uri=https://cloudflare-dns.com/dns-query');
    expect(failed.fixKeys).toContain('network.trr.custom_uri=https://cloudflare-dns.com/dns-query');
  });
});
