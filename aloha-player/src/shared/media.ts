import type { FitMode } from './settings';

export type MediaKind = 'video' | 'image';
export type SourceClass = 'direct' | 'hls' | 'blob' | 'data' | 'unknown';

export interface MediaRef {
  id: string;
  kind: MediaKind;
  src: string;
  poster?: string;
  title?: string;
  width?: number;
  height?: number;
  duration?: number;
  mime?: string;
  pageUrl?: string;
  site?: string;
}

export type DownloadStrategy = 'download' | 'open-in-tab' | 'unsupported';

export interface DownloadPlan {
  strategy: DownloadStrategy;
  reason?: string;
}

const MIME_EXTENSION: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/ogg': 'ogv',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
  'video/mp2t': 'ts',
  'application/vnd.apple.mpegurl': 'm3u8',
  'application/x-mpegurl': 'm3u8',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
};

export function isHlsUrl(url: string): boolean {
  return /\.m3u8(?:$|[?#])/i.test(url) || /[?&](?:format|type)=hls/i.test(url);
}

export function isBlobUrl(url: string): boolean {
  return /^blob:/i.test(url);
}

export function isDataUrl(url: string): boolean {
  return /^data:/i.test(url);
}

export function isHttpUrl(url: string): boolean {
  return /^https?:/i.test(url);
}

export function classifySource(url: string | undefined | null): SourceClass {
  if (!url) return 'unknown';
  if (isBlobUrl(url)) return 'blob';
  if (isDataUrl(url)) return 'data';
  if (isHlsUrl(url)) return 'hls';
  if (isHttpUrl(url)) return 'direct';
  return 'unknown';
}

/** Absolute URL for relative media sources, or null when the base is unusable. */
export function resolveMediaUrl(raw: string | undefined | null, base?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^(blob:|data:)/i.test(trimmed)) return trimmed;
  try {
    return new URL(trimmed, base ?? undefined).href;
  } catch {
    return null;
  }
}

function pathExtension(url: string): string | null {
  const match = /\.([a-z0-9]{2,5})(?:$|[?#])/i.exec(url);
  if (!match) return null;
  const ext = match[1].toLowerCase();
  if (ext === 'jpeg') return 'jpg';
  return ext;
}

export function extensionFromUrl(url: string): string | null {
  return pathExtension(url);
}

export function guessExtension(
  kind: MediaKind,
  mime: string | undefined,
  url: string,
  sourceClass: SourceClass = classifySource(url),
): string {
  const fromMime = mime ? MIME_EXTENSION[mime.split(';')[0].trim().toLowerCase()] : undefined;
  if (fromMime) return fromMime;
  const fromUrl = pathExtension(url);
  if (fromUrl) return fromUrl;
  if (sourceClass === 'hls') return 'm3u8';
  return kind === 'video' ? 'mp4' : 'jpg';
}

/** Removes characters that are invalid in filenames on Windows, macOS and Android. */
export function sanitizeFilename(name: string, maxLength = 120): string {
  const cleaned = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*\.\s*/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/^[.\-\s]+/, '')
    .replace(/[.\-\s]+$/, '');

  if (!cleaned) return 'media';
  if (cleaned.length <= maxLength) return cleaned;

  // Keep the extension when truncating
  const dot = cleaned.lastIndexOf('.');
  const ext = dot > 0 && cleaned.length - dot <= 6 ? cleaned.slice(dot) : '';
  return `${cleaned.slice(0, Math.max(1, maxLength - ext.length))}${ext}`;
}

export function hostLabel(url: string | undefined): string {
  if (!url) return 'page';
  try {
    return new URL(url).hostname.replace(/^www\./i, '') || 'page';
  } catch {
    return 'page';
  }
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function baseNameFromUrl(url: string): string {
  let pathname = '';
  try {
    pathname = new URL(url).pathname;
  } catch {
    pathname = url;
  }
  const last = pathname.split('/').filter(Boolean).pop() ?? '';
  const withoutExt = last.replace(/\.[a-z0-9]{2,5}$/i, '');
  try {
    return decodeURIComponent(withoutExt);
  } catch {
    return withoutExt;
  }
}

export interface FilenameInput {
  url: string;
  kind: MediaKind;
  template: string;
  pageTitle?: string;
  pageUrl?: string;
  mime?: string;
  index?: number;
  now?: Date;
}

/**
 * Builds a download filename from the template.
 * Supported tokens: {site} {name} {date} {index} {kind}.
 */
export function deriveFilename(input: FilenameInput): string {
  const { url, kind, template, pageTitle, mime } = input;
  const now = input.now ?? new Date();
  const sourceClass = classifySource(url);
  const ext = guessExtension(kind, mime, url, sourceClass);

  const rawName = baseNameFromUrl(url);
  const fallbackName = pageTitle ? slug(pageTitle) : '';
  const name = sanitizeFilename(
    rawName && !/^(index|play|video|media|stream|master)$/i.test(rawName)
      ? rawName
      : fallbackName || (kind === 'video' ? 'video' : 'image'),
    60,
  );

  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;

  const site = slug(hostLabel(input.pageUrl ?? url)) || 'page';

  const tokens: Record<string, string> = {
    site,
    name,
    date,
    index: String((input.index ?? 0) + 1).padStart(2, '0'),
    kind,
  };

  const rendered = template
    .replace(/\{([a-z]+)\}/gi, (match, key: string) => tokens[key.toLowerCase()] ?? match)
    .trim();

  const stem = sanitizeFilename(rendered || `${site}-${name}-${date}`, 96);
  const withExt = stem.toLowerCase().endsWith(`.${ext}`) ? stem : `${stem}.${ext}`;
  return sanitizeFilename(withExt, 120);
}

export function buildDownloadPlan(
  ref: Pick<MediaRef, 'src'> & { sourceClass?: SourceClass },
): DownloadPlan {
  const sourceClass = ref.sourceClass ?? classifySource(ref.src);
  if (sourceClass === 'direct') return { strategy: 'download' };
  if (sourceClass === 'hls') {
    return {
      strategy: 'open-in-tab',
      reason:
        'This is an HLS playlist (.m3u8). Browsers cannot save a single video file from it directly, so the playlist is opened instead.',
    };
  }
  if (sourceClass === 'blob') {
    return {
      strategy: 'unsupported',
      reason:
        'This video is streamed through an internal blob: URL, which cannot be re-downloaded. Use Picture-in-Picture or the site download button.',
    };
  }
  if (sourceClass === 'data') {
    return {
      strategy: 'unsupported',
      reason: 'Inline data: images are part of the page itself and cannot be saved as a file.',
    };
  }
  return {
    strategy: 'unsupported',
    reason: 'This source is not a downloadable media file.',
  };
}

export function formatBytes(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = unit === 0 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded} ${units[unit]}`;
}

export function formatTime(seconds: number | undefined): string {
  if (!Number.isFinite(seconds) || (seconds ?? 0) < 0) return '0:00';
  const total = Math.floor(seconds as number);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function isLikelyTinyImage(width: number, height: number, minEdge: number): boolean {
  if (!width || !height) return true;
  if (width < minEdge || height < minEdge) return true;
  // Skip spacers and 1x1 / 2x2 tracking pixels that were scaled up with CSS.
  return width * height < minEdge * minEdge * 0.5;
}

export function fitModeLabel(mode: FitMode): string {
  if (mode === 'fill') return 'Fill';
  if (mode === 'zoom') return 'Zoom';
  return 'Fit';
}

export function fitModeIcon(mode: FitMode): string {
  if (mode === 'fill') return '⤢';
  if (mode === 'zoom') return '⌕';
  return '▭';
}
