/** Inline SVG icons for the injected player (no runtime dependency, no CSP issues). */

export const ICON_PATHS: Record<string, string> = {
  play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
  pause:
    '<rect x="7" y="5" width="3.4" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.6" y="5" width="3.4" height="14" rx="1.2" fill="currentColor" stroke="none"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  chevronDown: '<path d="M5 9l7 7 7-7"/>',
  download: '<path d="M12 4v11m0 0l4.2-4.2M12 15l-4.2-4.2"/><path d="M5 19h14"/>',
  gallery:
    '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/>',
  menu: '<circle cx="12" cy="5.5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="18.5" r="1.6" fill="currentColor" stroke="none"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.4"/><path d="M8.2 10.5V8a3.8 3.8 0 017.6 0v2.5"/>',
  unlock: '<rect x="5" y="10.5" width="14" height="10" rx="2.4"/><path d="M8.2 10.5V8a3.8 3.8 0 017.6 0"/>',
  pip: '<rect x="3" y="5" width="18" height="14" rx="2.4"/><rect x="12" y="12" width="7" height="5.6" rx="1.4" fill="currentColor" stroke="none"/>',
  volume: '<path d="M4 9.5h3.2L12 5.4v13.2L7.2 14.5H4z"/><path d="M15.6 9a4 4 0 010 6"/><path d="M18 6.4a7.5 7.5 0 010 11.2"/>',
  mute: '<path d="M4 9.5h3.2L12 5.4v13.2L7.2 14.5H4z"/><path d="M16 9.5l5 5m0-5l-5 5"/>',
  speed: '<path d="M4.6 17a8 8 0 1114.8 0"/><path d="M12 13.4l3.6-3.6"/><circle cx="12" cy="18" r="1.2" fill="currentColor" stroke="none"/>',
  fit: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M8 12h8"/>',
  fullscreen: '<path d="M4 9V4.6h4.4M20 9V4.6h-4.4M4 15v4.4h4.4M20 15v4.4h-4.4"/>',
  replay: '<path d="M4.5 10.5A8 8 0 1112 20"/><path d="M4.5 4.5v6h6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 5.5h-9a2 2 0 00-2 2v9"/>',
  refresh: '<path d="M19 12a7 7 0 11-2.4-5.3"/><path d="M19 4v4.6h-4.6"/>',
  spark: '<path d="M12 3.5l1.9 5.2 5.2 1.9-5.2 1.9L12 17.7l-1.9-5.2L4.9 10.6l5.2-1.9z"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4.5 17l4.6-4.4 3.4 3.2 3-2.8 4 4"/>',
  video: '<rect x="3" y="6" width="12.5" height="12" rx="2"/><path d="M15.5 10.5l5.5-3v9l-5.5-3z"/>',
  external: '<path d="M14 4.5h5.5V10"/><path d="M19.5 4.5L11 13"/><path d="M18 14.5v3.5a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h3.5"/>',
  warn: '<path d="M12 4.5l8.5 15h-17z"/><path d="M12 10v4.2"/><circle cx="12" cy="17" r="1" fill="currentColor" stroke="none"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"/>',
};

export type IconName = keyof typeof ICON_PATHS;

export function iconSvg(name: string, size = 22): string {
  const body = ICON_PATHS[name] ?? ICON_PATHS.play;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}
