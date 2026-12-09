import { describe, expect, it, beforeEach } from 'vitest';
import { bestSrcsetCandidate, detectMedia, mediaId, parseSrcset } from '../src/content/detectMedia';

const PAGE = 'https://site.test/watch/page';

function stubSize(img: Element, width: number, height: number): void {
  Object.defineProperty(img, 'naturalWidth', { value: width, configurable: true });
  Object.defineProperty(img, 'naturalHeight', { value: height, configurable: true });
}

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  document.title = 'Test page';
});

describe('parseSrcset', () => {
  it('parses width descriptors and resolves URLs', () => {
    const candidates = parseSrcset('/a.jpg 320w, /b.jpg 1280w', PAGE);
    expect(candidates.map((entry) => entry.width)).toEqual([320, 1280]);
    expect(candidates[1].url).toBe('https://site.test/a.jpg'.replace('/a.jpg', '/b.jpg'));
  });

  it('parses density descriptors', () => {
    const candidates = parseSrcset('a.jpg 1x, b.jpg 3x', PAGE);
    expect(candidates[1].density).toBe(3);
  });

  it('picks the largest candidate', () => {
    expect(bestSrcsetCandidate('/s.jpg 200w, /m.jpg 800w, /l.jpg 1600w', PAGE)).toBe(
      'https://site.test/l.jpg',
    );
  });

  it('returns null for empty input', () => {
    expect(bestSrcsetCandidate('', PAGE)).toBeNull();
    expect(parseSrcset(null, PAGE)).toEqual([]);
  });
});

describe('mediaId', () => {
  it('is stable for the same source', () => {
    expect(mediaId('video', 'https://a/1.mp4')).toBe(mediaId('video', 'https://a/1.mp4'));
  });

  it('differs across kinds', () => {
    expect(mediaId('video', 'https://a/1')).not.toBe(mediaId('image', 'https://a/1'));
  });
});

describe('detectMedia', () => {
  it('finds video elements, sources and posters', () => {
    document.body.innerHTML = `
      <video poster="/poster.jpg" width="1280" height="720">
        <source src="/media/clip.webm" type="video/webm">
        <source src="/media/clip.mp4" type="video/mp4">
      </video>
    `;
    const result = detectMedia(document, PAGE);
    const sources = result.videos.map((ref) => ref.src);
    expect(sources).toContain('https://site.test/media/clip.mp4');
    expect(sources).toContain('https://site.test/media/clip.webm');
    expect(result.videos[0].poster).toBe('https://site.test/poster.jpg');
    expect(result.videos[0].kind).toBe('video');
  });

  it('tags video elements so the player can adopt them', () => {
    document.body.innerHTML = `<video src="/media/clip.mp4"></video>`;
    detectMedia(document, PAGE);
    const element = document.querySelector('video');
    expect(element?.dataset.alohaMedia).toBeTruthy();
  });

  it('collects og:video and JSON-LD videos', () => {
    document.head.innerHTML = `
      <meta property="og:video" content="https://cdn.test/og.mp4">
      <meta property="og:image" content="https://cdn.test/og.jpg">
      <script type="application/ld+json">
        {"@type":"VideoObject","name":"Structured clip","contentUrl":"https://cdn.test/structured.mp4","thumbnailUrl":"https://cdn.test/thumb.jpg"}
      </script>
    `;
    const result = detectMedia(document, PAGE);
    const bySrc = new Map(result.videos.map((ref) => [ref.src, ref]));
    expect(bySrc.get('https://cdn.test/og.mp4')?.poster).toBe('https://cdn.test/og.jpg');
    expect(bySrc.get('https://cdn.test/structured.mp4')?.title).toBe('Structured clip');
    expect(bySrc.get('https://cdn.test/structured.mp4')?.poster).toBe('https://cdn.test/thumb.jpg');
  });

  it('survives invalid JSON-LD', () => {
    document.head.innerHTML = `<script type="application/ld+json">{ not json ]</script>`;
    expect(() => detectMedia(document, PAGE)).not.toThrow();
  });

  it('collects links that point at video files', () => {
    document.body.innerHTML = `<a href="/files/movie.m3u8">Watch</a>`;
    const result = detectMedia(document, PAGE);
    expect(result.videos.some((ref) => ref.src.endsWith('/files/movie.m3u8'))).toBe(true);
  });

  it('deduplicates the same source reported twice', () => {
    document.body.innerHTML = `
      <video src="/same.mp4"></video>
      <a href="/same.mp4">same</a>
    `;
    const result = detectMedia(document, PAGE);
    expect(result.videos.filter((ref) => ref.src.endsWith('/same.mp4'))).toHaveLength(1);
  });

  it('keeps the best srcset candidate for images', () => {
    document.body.innerHTML = `
      <img src="/small.jpg" srcset="/small.jpg 320w, /large.jpg 1600w" alt="Hero">
    `;
    const result = detectMedia(document, PAGE);
    expect(result.images).toHaveLength(1);
    expect(result.images[0].src).toBe('https://site.test/large.jpg');
    expect(result.images[0].title).toBe('Hero');
  });

  it('reads picture sources and background images', () => {
    document.body.innerHTML = `
      <picture><source srcset="/p1.jpg 1200w"><img src="/p2.jpg" alt="p"></picture>
      <div style="background-image: url('/bg.jpg')"></div>
    `;
    const sources = detectMedia(document, PAGE).images.map((ref) => ref.src);
    expect(sources).toContain('https://site.test/p1.jpg');
    expect(sources).toContain('https://site.test/bg.jpg');
  });

  it('filters out tiny rendered images', () => {
    document.body.innerHTML = `<img id="tiny" src="/icon.png"><img id="big" src="/photo.jpg">`;
    const tiny = document.getElementById('tiny') as HTMLImageElement;
    const big = document.getElementById('big') as HTMLImageElement;
    stubSize(tiny, 16, 16);
    stubSize(big, 1200, 800);
    const sources = detectMedia(document, PAGE, { minImagePx: 160 }).images.map((ref) => ref.src);
    expect(sources).not.toContain('https://site.test/icon.png');
    expect(sources).toContain('https://site.test/photo.jpg');
  });

  it('skips data: images and inline base64 pixels', () => {
    document.body.innerHTML = `<img src="data:image/gif;base64,R0lGOD">`;
    expect(detectMedia(document, PAGE).images).toHaveLength(0);
  });

  it('includes og:image when no DOM images exist', () => {
    document.head.innerHTML = `<meta property="og:image" content="https://cdn.test/social.jpg">`;
    const images = detectMedia(document, PAGE).images;
    expect(images.map((ref) => ref.src)).toContain('https://cdn.test/social.jpg');
  });

  it('can skip images entirely', () => {
    document.head.innerHTML = `<meta property="og:image" content="https://cdn.test/social.jpg">`;
    document.body.innerHTML = `<video src="/v.mp4"></video><img src="/i.jpg">`;
    const result = detectMedia(document, PAGE, { includeImages: false });
    expect(result.images).toHaveLength(0);
    expect(result.videos.length).toBeGreaterThan(0);
  });

  it('caps the number of reported items', () => {
    document.body.innerHTML = Array.from(
      { length: 60 },
      (_, index) => `<img src="/img-${index}.jpg" alt="i">`,
    ).join('');
    const result = detectMedia(document, PAGE, { max: 12 });
    expect(result.media).toHaveLength(12);
  });

  it('returns videos before images', () => {
    document.body.innerHTML = `<img src="/first.jpg"><video src="/v.mp4"></video>`;
    const result = detectMedia(document, PAGE);
    expect(result.media[0].kind).toBe('video');
  });
});
