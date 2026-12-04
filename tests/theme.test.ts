import { describe, expect, it } from 'vitest';
import {
  ACCENT_PRESETS,
  contrastRatio,
  DEFAULT_LIGHT_ACCENT,
  normalizeHexColor,
  resolveSafeAccent,
} from '../src/shared/theme';
import { DEFAULT_ACCENT_COLOR } from '../src/shared/types';

describe('AMOLED theme & WCAG AA accent contrast fallback', () => {
  it('normalizes 3-digit and 6-digit hex colors and rejects invalid input', () => {
    expect(normalizeHexColor('#ABC')).toBe('#aabbcc');
    expect(normalizeHexColor(' #6ee7b7 ')).toBe('#6ee7b7');
    expect(normalizeHexColor('red')).toBeNull();
    expect(normalizeHexColor('#12345')).toBeNull();
  });

  it('passes WCAG AA contrast for all 8 presets on dark and AMOLED (#000000) surfaces', () => {
    for (const preset of ACCENT_PRESETS) {
      const darkRes = resolveSafeAccent(preset.hex, 'dark');
      const amoledRes = resolveSafeAccent(preset.hex, 'amoled');
      expect(darkRes.fellBack).toBe(false);
      expect(amoledRes.fellBack).toBe(false);
      expect(contrastRatio(amoledRes.accent, '#000000')).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(amoledRes.accent, amoledRes.onAccent)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('falls back safely on unreadable or invalid hex accents without breaking contrast', () => {
    // Near-black on AMOLED fails AA -> falls back to default dark accent
    const lowOnAmoled = resolveSafeAccent('#111111', 'amoled');
    expect(lowOnAmoled.fellBack).toBe(true);
    expect(lowOnAmoled.accent).toBe(DEFAULT_ACCENT_COLOR);

    // Near-white on Light fails AA -> falls back to default light accent
    const lowOnLight = resolveSafeAccent('#f5f5f5', 'light');
    expect(lowOnLight.fellBack).toBe(true);
    expect(lowOnLight.accent).toBe(DEFAULT_LIGHT_ACCENT);

    // Invalid hex falls back cleanly
    const invalid = resolveSafeAccent('not-a-hex', 'dark');
    expect(invalid.fellBack).toBe(true);
    expect(invalid.accent).toBe(DEFAULT_ACCENT_COLOR);
  });
});
