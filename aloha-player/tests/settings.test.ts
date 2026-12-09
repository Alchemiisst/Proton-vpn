import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  clampRate,
  mergeSettings,
  sanitizeSubfolder,
  sanitizeTemplate,
} from '../src/shared/settings';

describe('mergeSettings', () => {
  it('returns the defaults for empty or garbage input', () => {
    expect(mergeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(mergeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(mergeSettings('nope')).toEqual(DEFAULT_SETTINGS);
    expect(mergeSettings(42)).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid stored values', () => {
    const merged = mergeSettings({
      autoLandscape: false,
      fitMode: 'fill',
      theme: 'midnight',
      defaultRate: 1.5,
      doubleTapSeekSeconds: 20,
      downloadSubfolder: 'Clips/2026',
      filenameTemplate: '{name}-{date}',
    });
    expect(merged.autoLandscape).toBe(false);
    expect(merged.fitMode).toBe('fill');
    expect(merged.theme).toBe('midnight');
    expect(merged.defaultRate).toBe(1.5);
    expect(merged.doubleTapSeekSeconds).toBe(20);
    expect(merged.downloadSubfolder).toBe('Clips/2026');
    expect(merged.filenameTemplate).toBe('{name}-{date}');
  });

  it('replaces unknown enum values with defaults', () => {
    const merged = mergeSettings({ fitMode: 'stretch', theme: 'neon' });
    expect(merged.fitMode).toBe(DEFAULT_SETTINGS.fitMode);
    expect(merged.theme).toBe(DEFAULT_SETTINGS.theme);
  });

  it('clamps numbers into range', () => {
    const merged = mergeSettings({ doubleTapSeekSeconds: 400, minImagePx: 4, defaultRate: 9 });
    expect(merged.doubleTapSeekSeconds).toBe(30);
    expect(merged.minImagePx).toBe(64);
    expect(merged.defaultRate).toBe(2);
  });

  it('ignores non-boolean flags', () => {
    const merged = mergeSettings({ autoLandscape: 'yes', loop: 1 });
    expect(merged.autoLandscape).toBe(DEFAULT_SETTINGS.autoLandscape);
    expect(merged.loop).toBe(DEFAULT_SETTINGS.loop);
  });

  it('ships PixelStyle defaults for the new playback controls', () => {
    const merged = mergeSettings({});
    expect(merged.playbackMode).toBe('float');
    expect(merged.chromeTimeoutSeconds).toBe(10);
    expect(merged.muted).toBe(false);
    expect(merged.resumePosition).toBe(true);
    expect(merged.swipeToClose).toBe(true);
    expect(merged.longPressBoost).toBe(true);
  });

  it('clamps the chrome timeout and rejects unknown engines', () => {
    expect(mergeSettings({ chromeTimeoutSeconds: 1 }).chromeTimeoutSeconds).toBe(3);
    expect(mergeSettings({ chromeTimeoutSeconds: 90 }).chromeTimeoutSeconds).toBe(30);
    expect(mergeSettings({ playbackMode: 'teleport' }).playbackMode).toBe('float');
  });

  it('drops __proto__ pollution attempts', () => {
    const merged = mergeSettings(JSON.parse('{"__proto__": {"polluted": true}}'));
    expect((merged as unknown as { polluted?: boolean }).polluted).toBeUndefined();
  });
});

describe('clampRate', () => {
  it('snaps to an offered playback rate', () => {
    expect(clampRate(1.1)).toBe(1);
    expect(clampRate(1.3)).toBe(1.25);
    expect(clampRate(0.1)).toBe(0.5);
    expect(clampRate('1.5')).toBe(1.5);
    expect(clampRate(undefined)).toBe(1);
  });
});

describe('sanitizeTemplate', () => {
  it('keeps known tokens', () => {
    expect(sanitizeTemplate('{site}-{name}-{date}')).toBe('{site}-{name}-{date}');
  });

  it('drops unknown tokens and path separators', () => {
    expect(sanitizeTemplate('../{bogus}/{name}')).toBe('{name}');
  });

  it('falls back when the template would be empty', () => {
    expect(sanitizeTemplate('///')).toBe(DEFAULT_SETTINGS.filenameTemplate);
    expect(sanitizeTemplate('')).toBe(DEFAULT_SETTINGS.filenameTemplate);
    expect(sanitizeTemplate(undefined)).toBe(DEFAULT_SETTINGS.filenameTemplate);
  });
});

describe('sanitizeSubfolder', () => {
  it('allows nested folders', () => {
    expect(sanitizeSubfolder('Aloha Player/Video')).toBe('Aloha Player/Video');
  });

  it('strips traversal segments', () => {
    expect(sanitizeSubfolder('../etc/../media')).toBe('etc/media');
    expect(sanitizeSubfolder('..')).toBe('');
  });

  it('normalises Windows separators', () => {
    expect(sanitizeSubfolder('Aloha\\Video')).toBe('Aloha/Video');
  });

  it('truncates very long paths', () => {
    expect(sanitizeSubfolder('a'.repeat(200)).length).toBeLessThanOrEqual(96);
  });
});
