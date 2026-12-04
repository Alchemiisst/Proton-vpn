import { describe, expect, it } from 'vitest';
import {
  isPrivateOrLocalHost,
  isProtonApiUrl,
  matchesSplitTunnelRules,
  normalizeDomainInput,
  shouldBypassProxy,
  suggestDomainFromTabUrl,
} from '../src/shared/splitTunnel';
import type { SplitTunnelConfig } from '../src/shared/types';

describe('splitTunnel domain normalization & matching', () => {
  it('normalizes URLs, wildcards, ports, paths, and uppercase cleanly', () => {
    expect(normalizeDomainInput('  HTTPS://YouTube.COM/watch?v=123  ')).toBe('youtube.com');
    expect(normalizeDomainInput('*.bbc.co.uk:8443/news')).toBe('bbc.co.uk');
    expect(normalizeDomainInput('Example.ORG.')).toBe('example.org');
    expect(normalizeDomainInput('192.168.10.0/24')).toBe('192.168.10.0/24');
    expect(normalizeDomainInput('203.0.113.5')).toBe('203.0.113.5');
  });

  it('rejects malformed domains and invalid CIDRs', () => {
    expect(normalizeDomainInput('')).toBeNull();
    expect(normalizeDomainInput('not a domain')).toBeNull();
    expect(normalizeDomainInput('999.1.1.1/24')).toBeNull();
    expect(normalizeDomainInput('10.0.0.0/33')).toBeNull();
    expect(normalizeDomainInput('localhost')).toBeNull();
  });

  it('detects private LAN and loopback hosts', () => {
    expect(isPrivateOrLocalHost('localhost')).toBe(true);
    expect(isPrivateOrLocalHost('app.localhost')).toBe(true);
    expect(isPrivateOrLocalHost('127.0.0.1')).toBe(true);
    expect(isPrivateOrLocalHost('10.24.0.8')).toBe(true);
    expect(isPrivateOrLocalHost('172.20.1.5')).toBe(true);
    expect(isPrivateOrLocalHost('192.168.1.1')).toBe(true);
    expect(isPrivateOrLocalHost('[::1]')).toBe(true);
    expect(isPrivateOrLocalHost('intranet')).toBe(true);
    expect(isPrivateOrLocalHost('mozilla.org')).toBe(false);
    expect(isPrivateOrLocalHost('172.32.0.1')).toBe(false);
  });

  it('always bypasses Proton API hosts and local LAN regardless of split tunnel config', () => {
    const strictInclude: SplitTunnelConfig = {
      enabled: true,
      mode: 'include',
      rules: [{ domain: 'example.com', includeSubdomains: true }],
    };
    expect(isProtonApiUrl('https://account.proton.me/api/vpn/v1/browser/token')).toBe(true);
    expect(shouldBypassProxy('https://account.proton.me/api/vpn/v2/logicals', undefined)).toBe(true);
    expect(shouldBypassProxy('http://192.168.1.10:3000/status', strictInclude)).toBe(true);
  });

  it('respects exclude and include modes with subdomain isolation', () => {
    const rules = [{ domain: 'example.com', includeSubdomains: true }];
    expect(matchesSplitTunnelRules('sub.example.com', rules)).toBe(true);
    expect(matchesSplitTunnelRules('notexample.com', rules)).toBe(false);

    const excludeConfig: SplitTunnelConfig = {
      enabled: true,
      mode: 'exclude',
      rules: [
        { domain: 'bank.example', includeSubdomains: false },
        { domain: 'stream.example', includeSubdomains: true },
      ],
    };
    expect(shouldBypassProxy('https://bank.example/login', excludeConfig)).toBe(true);
    expect(shouldBypassProxy('https://api.bank.example/v1', excludeConfig)).toBe(false);
    expect(shouldBypassProxy('https://cdn.stream.example/video', excludeConfig)).toBe(true);

    const includeConfig: SplitTunnelConfig = {
      enabled: true,
      mode: 'include',
      rules: [{ domain: 'work.example', includeSubdomains: true }],
    };
    expect(shouldBypassProxy('https://docs.work.example', includeConfig)).toBe(false);
    expect(shouldBypassProxy('https://news.ycombinator.com', includeConfig)).toBe(true);
  });

  it('suggests clean domain from tab URL without corrupting multi-part TLDs', () => {
    expect(suggestDomainFromTabUrl('https://www.bbc.co.uk/news')).toBe('bbc.co.uk');
    expect(suggestDomainFromTabUrl('about:debugging')).toBeNull();
    expect(suggestDomainFromTabUrl('http://127.0.0.1:5173')).toBeNull();
  });
});
