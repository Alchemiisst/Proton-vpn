import { MAX_PAGE_MEDIA, MIN_IMAGE_EDGE_PX } from '../config';
import {
  classifySource,
  hostLabel,
  isLikelyTinyImage,
  resolveMediaUrl,
  type MediaRef,
} from '../shared/media';

export interface DetectOptions {
  includeImages?: boolean;
  minImagePx?: number;
  max?: number;
}

export interface DetectedMedia {
  media: MediaRef[];
  videos: MediaRef[];
  images: MediaRef[];
}

/** Stable, short id so the overlay can re-find the exact page element. */
export function mediaId(kind: string, src: string): string {
  let hash = 2166136261;
  const input = `${kind}:${src}`;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${kind[0]}${(hash >>> 0).toString(36)}`;
}

export interface SrcsetCandidate {
  url: string;
  width: number;
  density: number;
}

export function parseSrcset(srcset: string | null | undefined, base?: string): SrcsetCandidate[] {
  if (!srcset) return [];
  return srcset
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [rawUrl, ...descriptors] = part.split(/\s+/);
      const url = resolveMediaUrl(rawUrl, base);
      let width = 0;
      let density = 1;
      for (const descriptor of descriptors) {
        if (/^\d+w$/i.test(descriptor)) width = Number.parseInt(descriptor, 10);
        if (/^[\d.]+x$/i.test(descriptor)) density = Number.parseFloat(descriptor);
      }
      return { url: url ?? '', width, density };
    })
    .filter((candidate) => Boolean(candidate.url));
}

/** Picks the largest declared candidate; ties resolve to the last one (usually the best). */
export function bestSrcsetCandidate(srcset: string | null | undefined, base?: string): string | null {
  const candidates = parseSrcset(srcset, base);
  if (!candidates.length) return null;
  return candidates.reduce((best, current) => {
    const bestScore = best.width || best.density;
    const currentScore = current.width || current.density;
    return currentScore >= bestScore ? current : best;
  }).url;
}

function absolute(raw: string | null | undefined, base: string): string | null {
  return resolveMediaUrl(raw, base);
}

function sizeOf(el: Element): { width: number; height: number } {
  const width = Number((el as HTMLImageElement).naturalWidth) || el.clientWidth || 0;
  const height = Number((el as HTMLImageElement).naturalHeight) || el.clientHeight || 0;
  return { width, height };
}

function pushUnique(list: MediaRef[], seen: Set<string>, ref: MediaRef): boolean {
  const key = `${ref.kind}:${ref.src}`;
  if (seen.has(key)) return false;
  seen.add(key);
  list.push(ref);
  return true;
}

function collectVideoElements(doc: Document, pageUrl: string, out: MediaRef[], seen: Set<string>): void {
  const videos = Array.from(doc.querySelectorAll('video'));
  videos.forEach((video, videoIndex) => {
    const element = video as HTMLVideoElement;
    const poster = absolute(element.getAttribute('poster'), pageUrl) ?? undefined;
    const title =
      element.getAttribute('title') ??
      element.getAttribute('aria-label') ??
      `Video ${videoIndex + 1}`;

    const candidates: string[] = [];
    const push = (value: string | null | undefined) => {
      const url = absolute(value, pageUrl);
      if (url && !candidates.includes(url)) candidates.push(url);
    };

    push(element.currentSrc);
    push(element.getAttribute('src'));
    for (const source of Array.from(element.querySelectorAll('source'))) {
      push(source.getAttribute('src'));
      const srcset = source.getAttribute('srcset');
      if (srcset) push(bestSrcsetCandidate(srcset, pageUrl));
    }

    if (!candidates.length) return;

    candidates.forEach((src, index) => {
      const id = mediaId('video', src);
      const ref: MediaRef = {
        id,
        kind: 'video',
        src,
        poster,
        title: index === 0 ? title : `${title} · source ${index + 1}`,
        width: element.videoWidth || undefined,
        height: element.videoHeight || undefined,
        duration: Number.isFinite(element.duration) ? element.duration : undefined,
        pageUrl,
        site: hostLabel(pageUrl),
      };
      if (pushUnique(out, seen, ref)) {
        // Tag the element so the player can lift the *real* video into the overlay,
        // which keeps blob:/MSE/DRM streams working.
        element.dataset.alohaMedia = id;
      }
    });
  });
}

function metaContent(doc: Document, selectors: string[]): string[] {
  const values: string[] = [];
  for (const selector of selectors) {
    for (const node of Array.from(doc.querySelectorAll(selector))) {
      const value = node.getAttribute('content');
      if (value) values.push(value);
    }
  }
  return values;
}

function walkJsonLd(value: unknown, visit: (node: Record<string, unknown>) => void, depth = 0): void {
  if (depth > 6 || !value) return;
  if (Array.isArray(value)) {
    value.forEach((entry) => walkJsonLd(entry, visit, depth + 1));
    return;
  }
  if (typeof value !== 'object') return;
  const node = value as Record<string, unknown>;
  visit(node);
  if (node['@graph']) walkJsonLd(node['@graph'], visit, depth + 1);
}

function collectStructuredVideos(doc: Document, pageUrl: string, out: MediaRef[], seen: Set<string>): void {
  const scriptNodes = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
  for (const node of scriptNodes) {
    const text = node.textContent?.trim();
    if (!text) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      continue;
    }
    walkJsonLd(parsed, (entry) => {
      const type = String(entry['@type'] ?? '');
      if (!/video/i.test(type)) return;
      const urls = [entry.contentUrl, entry.embedUrl, entry.url]
        .filter((value): value is string => typeof value === 'string')
        .map((value) => absolute(value, pageUrl))
        .filter((value): value is string => Boolean(value));
      const poster = typeof entry.thumbnailUrl === 'string' ? absolute(entry.thumbnailUrl, pageUrl) : null;
      const name = typeof entry.name === 'string' ? entry.name : 'Video';
      for (const src of urls) {
        pushUnique(out, seen, {
          id: mediaId('video', src),
          kind: 'video',
          src,
          poster: poster ?? undefined,
          title: name,
          pageUrl,
          site: hostLabel(pageUrl),
        });
      }
    });
  }
}

function collectMediaLinks(doc: Document, pageUrl: string, out: MediaRef[], seen: Set<string>): void {
  const nodes = Array.from(doc.querySelectorAll('a[href]'));
  for (const node of nodes) {
    const href = node.getAttribute('href');
    const url = absolute(href, pageUrl);
    if (!url || classifySource(url) === 'unknown') continue;
    if (!/\.(mp4|webm|ogv|m4v|mov|m3u8|mpd)(?:$|[?#])/i.test(url)) continue;
    pushUnique(out, seen, {
      id: mediaId('video', url),
      kind: 'video',
      src: url,
      title: (node.textContent ?? '').trim().slice(0, 80) || 'Linked video',
      pageUrl,
      site: hostLabel(pageUrl),
    });
  }
}

function collectMetaVideos(doc: Document, pageUrl: string, out: MediaRef[], seen: Set<string>): void {
  const urls = metaContent(doc, [
    'meta[property="og:video:secure_url"]',
    'meta[property="og:video:url"]',
    'meta[property="og:video"]',
    'meta[name="twitter:player:stream"]',
    'meta[itemprop="contentUrl"]',
  ]);
  for (const raw of urls) {
    const src = absolute(raw, pageUrl);
    if (!src) continue;
    if (!/^https?:/i.test(src)) continue;
    pushUnique(out, seen, {
      id: mediaId('video', src),
      kind: 'video',
      src,
      poster: absolute(doc.querySelector('meta[property="og:image"]')?.getAttribute('content'), pageUrl) ?? undefined,
      title: doc.title || 'Page video',
      pageUrl,
      site: hostLabel(pageUrl),
    });
  }
}

function collectImages(
  doc: Document,
  pageUrl: string,
  out: MediaRef[],
  seen: Set<string>,
  minEdge: number,
): void {
  const pushImage = (src: string | null, el: Element | null, title?: string) => {
    if (!src) return;
    if (/^data:/i.test(src)) return;
    const { width, height } = el ? sizeOf(el) : { width: 0, height: 0 };
    // Unknown dimensions are allowed through (lazy-loaded images report 0 until decoded),
    // but clearly tiny rendered images are dropped.
    if (width && height && isLikelyTinyImage(width, height, minEdge)) return;
    pushUnique(out, seen, {
      id: mediaId('image', src),
      kind: 'image',
      src,
      title: title ?? el?.getAttribute('alt') ?? 'Image',
      width: width || undefined,
      height: height || undefined,
      pageUrl,
      site: hostLabel(pageUrl),
    });
  };

  for (const img of Array.from(doc.querySelectorAll('img'))) {
    const element = img as HTMLImageElement;
    const best =
      bestSrcsetCandidate(element.getAttribute('srcset'), pageUrl) ??
      absolute(element.currentSrc, pageUrl) ??
      absolute(element.getAttribute('src'), pageUrl) ??
      absolute(element.getAttribute('data-src'), pageUrl) ??
      absolute(element.getAttribute('data-original'), pageUrl);
    pushImage(best, element, element.getAttribute('alt') ?? undefined);
  }

  for (const picture of Array.from(doc.querySelectorAll('picture'))) {
    for (const source of Array.from(picture.querySelectorAll('source'))) {
      pushImage(bestSrcsetCandidate(source.getAttribute('srcset'), pageUrl), picture);
    }
  }

  for (const node of Array.from(doc.querySelectorAll('[style*="background-image"]'))) {
    const style = node.getAttribute('style') ?? '';
    const match = /background-image\s*:\s*url\((['"]?)([^'")]+)\1\)/i.exec(style);
    if (match) pushImage(absolute(match[2], pageUrl), node);
  }

  for (const raw of metaContent(doc, [
    'meta[property="og:image:secure_url"]',
    'meta[property="og:image"]',
    'meta[name="twitter:image"]',
  ])) {
    pushImage(absolute(raw, pageUrl), null, doc.title || 'Page image');
  }

  for (const link of Array.from(doc.querySelectorAll('link[rel="image_src"], link[rel="preload"][as="image"]'))) {
    pushImage(absolute(link.getAttribute('href'), pageUrl), null);
  }
}

/** Best-effort media inventory for the current document. */
export function detectMedia(doc: Document, pageUrl: string, options: DetectOptions = {}): DetectedMedia {
  const includeImages = options.includeImages ?? true;
  const minImagePx = options.minImagePx ?? Math.max(MIN_IMAGE_EDGE_PX, 160);
  const max = options.max ?? MAX_PAGE_MEDIA;

  const videos: MediaRef[] = [];
  const seenVideos = new Set<string>();
  collectVideoElements(doc, pageUrl, videos, seenVideos);
  collectMetaVideos(doc, pageUrl, videos, seenVideos);
  collectStructuredVideos(doc, pageUrl, videos, seenVideos);
  collectMediaLinks(doc, pageUrl, videos, seenVideos);

  const images: MediaRef[] = [];
  const seenImages = new Set<string>();
  if (includeImages) {
    collectImages(doc, pageUrl, images, seenImages, minImagePx);
  }

  // Videos first: the overlay prefers a playable video over an image.
  const media = [...videos, ...images].slice(0, max);
  return {
    media,
    videos: media.filter((ref) => ref.kind === 'video'),
    images: media.filter((ref) => ref.kind === 'image'),
  };
}

/** Count of playable-looking videos, used to decide whether to show the launcher. */
export function countPageVideos(doc: Document): number {
  return doc.querySelectorAll('video, a[href$=".mp4"], a[href$=".webm"]').length;
}
