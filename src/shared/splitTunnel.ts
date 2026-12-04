import { API_EXCLUDED_HOSTS } from '../config';
import type { SplitTunnelConfig, SplitTunnelRule } from './types';

const IPV4_REGEX = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
const IPV4_CIDR_REGEX = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/;
const HOSTNAME_REGEX = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/;

function ipv4ToInt(ip: string): number | null {
  const match = IPV4_REGEX.exec(ip);
  if (!match) return null;
  let value = 0;
  for (let i = 1; i <= 4; i++) {
    const octet = Number(match[i]);
    if (octet < 0 || octet > 255) return null;
    value = (value << 8) | octet;
  }
  return value >>> 0;
}

function matchesIpv4Cidr(ip: string, cidr: string): boolean {
  const ipInt = ipv4ToInt(ip);
  if (ipInt === null) return false;
  const match = IPV4_CIDR_REGEX.exec(cidr);
  if (!match) return false;
  const baseIp = `${match[1]}.${match[2]}.${match[3]}.${match[4]}`;
  const prefixLen = Number(match[5]);
  if (prefixLen < 0 || prefixLen > 32) return false;
  const baseInt = ipv4ToInt(baseIp);
  if (baseInt === null) return false;
  if (prefixLen === 0) return true;
  const mask = (~0 << (32 - prefixLen)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

/**
 * Normalizes a user-supplied domain or IPv4 CIDR string for Split Tunneling.
 * Strips scheme, wildcard prefix, paths, query, fragment, port, and trailing dot.
 * Returns null if the input cannot be parsed as a valid domain, IPv4, or IPv4 CIDR.
 */
export function normalizeDomainInput(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > 255) return null;

  // Check IPv4 CIDR directly before URL stripping
  const cidrMatch = IPV4_CIDR_REGEX.exec(trimmed);
  if (cidrMatch) {
    const baseIp = `${cidrMatch[1]}.${cidrMatch[2]}.${cidrMatch[3]}.${cidrMatch[4]}`;
    const prefix = Number(cidrMatch[5]);
    if (ipv4ToInt(baseIp) !== null && prefix >= 0 && prefix <= 32) {
      return `${baseIp}/${prefix}`;
    }
    return null;
  }

  let candidate = trimmed
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .replace(/^\*\./, '')
    .replace(/^\./, '');

  // Drop path, query, hash
  const slashIdx = candidate.search(/[/?#]/);
  if (slashIdx !== -1) {
    candidate = candidate.slice(0, slashIdx);
  }

  // Drop userinfo@ if present
  const atIdx = candidate.lastIndexOf('@');
  if (atIdx !== -1) {
    candidate = candidate.slice(atIdx + 1);
  }

  // Drop :port for non-IPv6 hosts
  if (!candidate.startsWith('[')) {
    const colonIdx = candidate.indexOf(':');
    if (colonIdx !== -1) {
      candidate = candidate.slice(0, colonIdx);
    }
  }

  // Drop trailing dot
  candidate = candidate.replace(/\.+$/, '');
  if (!candidate) return null;

  if (ipv4ToInt(candidate) !== null) {
    return candidate;
  }

  if (HOSTNAME_REGEX.test(candidate)) {
    return candidate;
  }

  return null;
}

/**
 * Returns true if the hostname is loopback, local single-label, or RFC1918 / RFC4193 private LAN.
 */
export function isPrivateOrLocalHost(rawHostname: string): boolean {
  const host = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1') {
    return true;
  }
  // Single-label intranet hosts (<local>)
  if (!host.includes('.') && !host.includes(':')) {
    return true;
  }
  // IPv6 link-local & ULA
  if (host.includes(':')) {
    return (
      host === '::1' ||
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd')
    );
  }
  // IPv4 private / loopback / link-local ranges
  if (ipv4ToInt(host) !== null) {
    return (
      matchesIpv4Cidr(host, '127.0.0.0/8') ||
      matchesIpv4Cidr(host, '10.0.0.0/8') ||
      matchesIpv4Cidr(host, '172.16.0.0/12') ||
      matchesIpv4Cidr(host, '192.168.0.0/16') ||
      matchesIpv4Cidr(host, '169.254.0.0/16')
    );
  }
  return false;
}

export function isProtonApiUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return (API_EXCLUDED_HOSTS as readonly string[]).includes(host);
  } catch {
    return false;
  }
}

export function matchesSplitTunnelRules(
  rawHostname: string,
  rules: SplitTunnelRule[],
): boolean {
  const host = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host || rules.length === 0) return false;

  for (const rule of rules) {
    const target = rule.domain.trim().toLowerCase();
    if (!target) continue;

    if (IPV4_CIDR_REGEX.test(target)) {
      if (matchesIpv4Cidr(host, target)) return true;
      continue;
    }

    if (host === target) return true;
    if (rule.includeSubdomains && host.endsWith(`.${target}`)) {
      return true;
    }
  }
  return false;
}

/**
 * Determines whether a request URL should bypass the Proton VPN proxy (return null in Firefox proxy.onRequest).
 * - Always bypasses Proton API hosts and local/LAN addresses.
 * - Exclude mode: bypasses matched domains; fails closed (false) on parse error.
 * - Include mode: proxies ONLY matched domains (bypasses everything else); fails open (true) on parse error.
 */
export function shouldBypassProxy(
  rawUrl: string,
  splitTunnel: SplitTunnelConfig | undefined,
): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();

    if ((API_EXCLUDED_HOSTS as readonly string[]).includes(host)) {
      return true;
    }
    if (isPrivateOrLocalHost(host)) {
      return true;
    }
    if (!splitTunnel || !splitTunnel.enabled) {
      return false;
    }

    const matched = matchesSplitTunnelRules(host, splitTunnel.rules);
    return splitTunnel.mode === 'exclude' ? matched : !matched;
  } catch {
    return splitTunnel?.enabled === true && splitTunnel.mode === 'include';
  }
}

/**
 * Extracts a clean suggested domain from a browser tab URL (strips www. prefix, preserves registrable host).
 */
export function suggestDomainFromTabUrl(tabUrl: string | undefined): string | null {
  if (!tabUrl) return null;
  try {
    const parsed = new URL(tabUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (isPrivateOrLocalHost(host)) return null;
    return normalizeDomainInput(host);
  } catch {
    return null;
  }
}
