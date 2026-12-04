import { DEFAULT_ACCENT_COLOR, type ThemeMode } from './types';

export interface AccentPreset {
  id: string;
  label: string;
  hex: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { id: 'proton-violet', label: 'Proton Violet', hex: '#b9a6ff' },
  { id: 'electric-indigo', label: 'Electric Indigo', hex: '#9fa8ff' },
  { id: 'mint-emerald', label: 'Mint Emerald', hex: '#6ee7b7' },
  { id: 'cyan-pulse', label: 'Cyan Pulse', hex: '#67e8f9' },
  { id: 'sky-azure', label: 'Sky Azure', hex: '#7dd3fc' },
  { id: 'amber-glow', label: 'Amber Glow', hex: '#fcd34d' },
  { id: 'coral-rose', label: 'Coral Rose', hex: '#fda4af' },
  { id: 'orchid-pink', label: 'Orchid Pink', hex: '#f0abfc' },
];

export const DEFAULT_LIGHT_ACCENT = '#5b3ce6';
export const THEME_PREF_LOCAL_KEY = 'proton_vpn_theme_pref';
export const ACCENT_PREF_LOCAL_KEY = 'proton_vpn_accent_pref';

const HEX_6_RE = /^#([0-9a-f]{6})$/i;
const HEX_3_RE = /^#([0-9a-f]{3})$/i;

export function normalizeHexColor(raw: string): string | null {
  const trimmed = raw.trim();
  const six = HEX_6_RE.exec(trimmed);
  if (six) return `#${six[1].toLowerCase()}`;
  const three = HEX_3_RE.exec(trimmed);
  if (three) {
    const [r, g, b] = three[1].toLowerCase().split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function channelLuminance(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

/**
 * WCAG 2.1 contrast ratio between two #rrggbb colors (1.0 .. 21.0).
 */
export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function blendHex(baseHex: string, mixHex: string, mixRatio: number): string {
  const [r1, g1, b1] = hexToRgb(baseHex);
  const [r2, g2, b2] = hexToRgb(mixHex);
  const mix = (a: number, b: number) =>
    Math.round(a * (1 - mixRatio) + b * mixRatio)
      .toString(16)
      .padStart(2, '0');
  return `#${mix(r1, r2)}${mix(g1, g2)}${mix(b1, b2)}`;
}

export type ResolvedTheme = 'dark' | 'light' | 'amoled';

export interface ResolvedAccentPalette {
  accent: string;
  onAccent: string;
  container: string;
  onContainer: string;
  contrastWithSurface: number;
  fellBack: boolean;
}

const SURFACE_HEX: Record<ResolvedTheme, string> = {
  dark: '#111018',
  amoled: '#000000',
  light: '#fbf8ff',
};

const WCAG_AA_TEXT_RATIO = 4.5;

/**
 * Validates the user's accent hex and enforces >= 4.5:1 WCAG AA contrast
 * against the active theme surface and primary button text pair.
 * Falls back to the theme's default accent on invalid hex or low contrast.
 */
export function resolveSafeAccent(
  rawHex: string,
  resolvedTheme: ResolvedTheme,
): ResolvedAccentPalette {
  const surface = SURFACE_HEX[resolvedTheme];
  const fallbackAccent = resolvedTheme === 'light' ? DEFAULT_LIGHT_ACCENT : DEFAULT_ACCENT_COLOR;
  const normalized = normalizeHexColor(rawHex);

  const buildPalette = (accentHex: string, fellBack: boolean): ResolvedAccentPalette => {
    const onDark = '#111018';
    const onLight = '#ffffff';
    const ratioDark = contrastRatio(accentHex, onDark);
    const ratioLight = contrastRatio(accentHex, onLight);
    const onAccent = ratioDark >= ratioLight ? onDark : onLight;
    const container =
      resolvedTheme === 'light'
        ? blendHex('#ffffff', accentHex, 0.18)
        : resolvedTheme === 'amoled'
          ? blendHex('#000000', accentHex, 0.24)
          : blendHex('#1e1c2a', accentHex, 0.32);
    const onContainer =
      contrastRatio(container, '#ffffff') >= contrastRatio(container, '#111018')
        ? '#f5f2ff'
        : '#1a1429';
    return {
      accent: accentHex,
      onAccent,
      container,
      onContainer,
      contrastWithSurface: Number(contrastRatio(accentHex, surface).toFixed(2)),
      fellBack,
    };
  };

  if (!normalized) {
    return buildPalette(fallbackAccent, true);
  }

  const surfaceContrast = contrastRatio(normalized, surface);
  const bestTextContrast = Math.max(
    contrastRatio(normalized, '#ffffff'),
    contrastRatio(normalized, '#111018'),
  );

  if (surfaceContrast < WCAG_AA_TEXT_RATIO || bestTextContrast < WCAG_AA_TEXT_RATIO) {
    return buildPalette(fallbackAccent, true);
  }

  return buildPalette(normalized, false);
}

export function resolveThemeMode(theme: ThemeMode): ResolvedTheme {
  if (theme === 'system') {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
    return 'dark';
  }
  return theme;
}

export function applyThemeAndAccent(theme: ThemeMode, accentColor: string): ResolvedAccentPalette {
  const resolved = resolveThemeMode(theme);
  const palette = resolveSafeAccent(accentColor, resolved);

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.style.setProperty('--accent', palette.accent);
    root.style.setProperty('--md-sys-color-primary', palette.accent);
    root.style.setProperty('--md-sys-color-on-primary', palette.onAccent);
    root.style.setProperty('--md-sys-color-primary-container', palette.container);
    root.style.setProperty('--md-sys-color-on-primary-container', palette.onContainer);
  }

  try {
    localStorage.setItem(THEME_PREF_LOCAL_KEY, theme);
    localStorage.setItem(ACCENT_PREF_LOCAL_KEY, accentColor);
  } catch {
    // Ignore storage quota / private mode restrictions
  }

  return palette;
}
