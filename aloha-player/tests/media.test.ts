import { describe, expect, it } from 'vitest';
import {
  buildDownloadPlan,
  classifySource,
  deriveFilename,
  extensionFromUrl,
  formatBytes,
  formatTime,
  guessExtension,
  hostLabel,
  isLikelyTinyImage,
  resolveMediaUrl,
  sanitizeFilename,
} from '../src/shared/media';

describe('sanitizeFilename', () => {
  it('replaces characters that are illegal on Windows, macOS and Android', () => {
    expect(sanitizeFilename('a/b\\c:d*e?f"g<h>i|j.mp4')).toBe('a-b-c-d-e-f-g-h-i-j.mp4');
  });

  it('strips control characters and collapses whitespace', () => {
    expect(sanitizeFilename('  hello\u0000   world \n.mp4 ')).toBe('hello world.mp4');
  });

  it('keeps a trailing extension when truncating', () => {
    const result = sanitizeFilename('x'.repeat(200) + '.webm', 40);
    expect(result.length).toBeLessThanOrEqual(40);
    expect(result.endsWith('.webm')).toBe(true);
  });

  it('never returns an empty name', () => {
    expect(sanitizeFilename('///')).toBe('media');
  });

  it('strips diacritics so names survive on every filesystem', () => {
    expect(sanitizeFilename('Vidéo Été.mp4')).toBe('Video Ete.mp4');
  });
});

describe('classifySource', () => {
  it('labels each source kind', () => {
    expect(classifySource('https://cdn.test/a.mp4')).toBe('direct');
    expect(classifySource('https://cdn.test/live/master.m3u8')).toBe('hls');
    expect(classifySource('https://cdn.test/v.m3u8?token=1')).toBe('hls');
    expect(classifySource('blob:https://site.test/abc')).toBe('blob');
    expect(classifySource('data:image/png;base64,AAA')).toBe('data');
    expect(classifySource('')).toBe('unknown');
    expect(classifySource(undefined)).toBe('unknown');
  });

  it('detects HLS through query parameters too', () => {
    expect(classifySource('https://cdn.test/play?format=hls')).toBe('hls');
  });
});

describe('resolveMediaUrl', () => {
  it('resolves relative URLs against the page', () => {
    expect(resolveMediaUrl('/media/clip.mp4', 'https://site.test/watch')).toBe(
      'https://site.test/media/clip.mp4',
    );
    expect(resolveMediaUrl('clip.mp4', 'https://site.test/watch/page')).toBe(
      'https://site.test/watch/clip.mp4',
    );
  });

  it('keeps blob and data URLs untouched', () => {
    expect(resolveMediaUrl('blob:https://site.test/1')).toBe('blob:https://site.test/1');
    expect(resolveMediaUrl('data:image/gif;base64,R0')).toBe('data:image/gif;base64,R0');
  });

  it('returns null for empty values', () => {
    expect(resolveMediaUrl('')).toBeNull();
    expect(resolveMediaUrl(undefined)).toBeNull();
  });
});

describe('extension helpers', () => {
  it('reads the extension from the path, ignoring the query string', () => {
    expect(extensionFromUrl('https://cdn.test/a/b/My%20Clip.MP4?token=x.png')).toBe('mp4');
    expect(extensionFromUrl('https://cdn.test/watch')).toBeNull();
  });

  it('prefers the MIME type, then the URL', () => {
    expect(guessExtension('video', 'video/webm', 'https://cdn.test/x')).toBe('webm');
    expect(guessExtension('image', undefined, 'https://cdn.test/x.PNG')).toBe('png');
    expect(guessExtension('image', undefined, 'https://cdn.test/no-ext')).toBe('jpg');
  });

  it('falls back to a playlist extension for HLS without one', () => {
    expect(guessExtension('video', undefined, 'https://cdn.test/live/play?format=hls')).toBe('m3u8');
  });
});

describe('deriveFilename', () => {
  const now = new Date(2026, 11, 4);

  it('renders the default template with site, name and date', () => {
    const name = deriveFilename({
      url: 'https://cdn.test/media/My%20Holiday%20Clip.mp4',
      kind: 'video',
      template: '{site}-{name}-{date}',
      pageUrl: 'https://www.example.com/watch',
      now,
    });
    expect(name).toBe('example-com-My Holiday Clip-2026-12-04.mp4');
  });

  it('does not double the extension when the template already has one', () => {
    const name = deriveFilename({
      url: 'https://cdn.test/a/rain.webm',
      kind: 'video',
      template: '{name}.webm',
      now,
    });
    expect(name).toBe('rain.webm');
  });

  it('uses the page title when the URL has no useful basename', () => {
    const name = deriveFilename({
      url: 'https://cdn.test/stream/index',
      kind: 'video',
      template: '{name}',
      pageTitle: 'Episode 12 - The Long Way Home',
      now,
    });
    expect(name).toBe('episode-12-the-long-way-home.mp4');
  });

  it('supports the index and kind tokens', () => {
    const name = deriveFilename({
      url: 'https://cdn.test/photo.jpg',
      kind: 'image',
      template: '{kind}-{index}-{name}',
      index: 4,
      now,
    });
    expect(name).toBe('image-05-photo.jpg');
  });

  it('always produces a safe filename', () => {
    const name = deriveFilename({
      url: 'https://cdn.test/weird%3Aname%3F.mp4',
      kind: 'video',
      template: '{site}/{name}: {date}?',
      pageUrl: 'https://weird.site/watch',
      now,
    });
    expect(name).not.toMatch(/[\\/:*?"<>|]/);
    expect(name.endsWith('.mp4')).toBe(true);
  });
});

describe('buildDownloadPlan', () => {
  it('allows direct files', () => {
    expect(buildDownloadPlan({ src: 'https://cdn.test/a.mp4' }).strategy).toBe('download');
    expect(buildDownloadPlan({ src: 'https://cdn.test/a.jpg' }).strategy).toBe('download');
  });

  it('opens HLS playlists instead of pretending to download them', () => {
    const plan = buildDownloadPlan({ src: 'https://cdn.test/live.m3u8' });
    expect(plan.strategy).toBe('open-in-tab');
    expect(plan.reason).toMatch(/playlist/i);
  });

  it('refuses blob and data sources with an explanation', () => {
    expect(buildDownloadPlan({ src: 'blob:https://site.test/1' }).strategy).toBe('unsupported');
    expect(buildDownloadPlan({ src: 'data:image/png;base64,AA' }).strategy).toBe('unsupported');
  });
});

describe('formatting helpers', () => {
  it('formats durations', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(65)).toBe('1:05');
    expect(formatTime(3725)).toBe('1:02:05');
    expect(formatTime(-2)).toBe('0:00');
    expect(formatTime(Number.NaN)).toBe('0:00');
  });

  it('formats byte sizes', () => {
    expect(formatBytes(0)).toBe('');
    expect(formatBytes(999)).toBe('999 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5 MB');
  });

  it('extracts a friendly host label', () => {
    expect(hostLabel('https://www.example.co.uk/a')).toBe('example.co.uk');
    expect(hostLabel('not a url')).toBe('page');
    expect(hostLabel(undefined)).toBe('page');
  });

  it('drops spacer and tracking images', () => {
    expect(isLikelyTinyImage(1, 1, 160)).toBe(true);
    expect(isLikelyTinyImage(0, 0, 160)).toBe(true);
    expect(isLikelyTinyImage(120, 120, 160)).toBe(true);
    expect(isLikelyTinyImage(640, 480, 160)).toBe(false);
  });
});
