import type { AlohaSettings } from './settings';
import type { MediaRef } from './media';

export type ExtensionMessage =
  | { type: 'GET_SETTINGS' }
  | { type: 'SET_SETTINGS'; patch: Partial<AlohaSettings> }
  | { type: 'RESET_SETTINGS' }
  | { type: 'DOWNLOAD_MEDIA'; media: MediaRef; template: string; subfolder: string }
  | { type: 'DOWNLOAD_BATCH'; media: MediaRef[]; template: string; subfolder: string }
  | { type: 'OPEN_PLAYER'; media?: MediaRef; gallery?: boolean; toggle?: boolean }
  | { type: 'CLOSE_PLAYER' }
  | { type: 'GET_PAGE_MEDIA' }
  | { type: 'PAGE_MEDIA'; tabId: number; media: MediaRef[] }
  | { type: 'PLAYER_STATE'; open: boolean; media?: MediaRef }
  | { type: 'DOWNLOAD_RESULT'; ok: boolean; downloadId?: number; filename?: string; error?: string }
  | { type: 'RECENT_DOWNLOADS' }
  | { type: 'CLEAR_RECENT' };

export interface DownloadRecord {
  id: number;
  filename: string;
  url: string;
  kind: 'video' | 'image';
  startedAt: number;
  state: 'in_progress' | 'complete' | 'interrupted';
  bytesReceived?: number;
  totalBytes?: number;
  error?: string;
}

export interface PageMediaReport {
  tabId: number;
  pageUrl: string;
  pageTitle: string;
  media: MediaRef[];
}

export interface PlayerOpenState {
  open: boolean;
  tabId: number;
  media?: MediaRef;
}

export type RuntimeResponse<T> = { ok: true; data: T } | { ok: false; error: string };
