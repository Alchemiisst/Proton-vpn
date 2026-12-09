import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '../icons';
import {
  clearRecent,
  loadPageMedia,
  loadRecent,
  loadSettings,
  openOptionsPage,
  previewFilename,
  requestOpenPlayer,
  saveBatch,
  saveMedia,
  type PageSnapshot,
} from '../api';
import { buildDownloadPlan, formatBytes, formatTime, hostLabel, type MediaRef } from '../../shared/media';
import { DEFAULT_SETTINGS, type AlohaSettings } from '../../shared/settings';
import type { DownloadRecord } from '../../shared/types';
import { APP_VERSION } from '../../config';

type Phase = 'loading' | 'ready' | 'error';

interface ToastState {
  message: string;
  tone: 'info' | 'error';
  key: number;
}

function kindLabel(ref: MediaRef): string {
  if (ref.kind === 'image') return 'Image';
  return 'Video';
}

function metaLabel(ref: MediaRef): string {
  if (ref.kind === 'video') {
    if (ref.duration) return formatTime(ref.duration);
    if (ref.width && ref.height) return `${ref.width}×${ref.height}`;
    return 'stream';
  }
  if (ref.width && ref.height) return `${ref.width}×${ref.height}`;
  return 'image';
}

export function PopupApp() {
  const [phase, setPhase] = useState<Phase>('loading');
  const [snapshot, setSnapshot] = useState<PageSnapshot | null>(null);
  const [settings, setSettings] = useState<AlohaSettings>(DEFAULT_SETTINGS);
  const [recent, setRecent] = useState<DownloadRecord[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [showRecent, setShowRecent] = useState(false);

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone, key: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadAll = useCallback(async () => {
    setPhase('loading');
    const [settingsResult, page, downloads] = await Promise.all([
      loadSettings(),
      loadPageMedia(),
      loadRecent(),
    ]);
    setSettings(settingsResult);
    setSnapshot(page);
    setRecent(downloads);
    setPhase(page.ok ? 'ready' : 'error');
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const media = snapshot?.media ?? [];
  const videos = useMemo(() => media.filter((item) => item.kind === 'video'), [media]);
  const images = useMemo(() => media.filter((item) => item.kind === 'image'), [media]);
  const downloadable = useMemo(
    () => media.filter((item) => buildDownloadPlan(item).strategy === 'download'),
    [media],
  );

  const openPlayer = async (ref?: MediaRef, gallery = false) => {
    setBusy('open');
    const result = await requestOpenPlayer(ref, gallery);
    setBusy(null);
    if (result.ok) {
      notify('Player opened. Rotate back to return to the page.');
      window.setTimeout(() => window.close(), 240);
    } else {
      notify(result.error ?? 'Could not open the player on this page.', 'error');
    }
  };

  const saveOne = async (ref: MediaRef) => {
    setBusy(ref.id);
    const result = await saveMedia(ref, settings);
    setBusy(null);
    if (result.ok) {
      notify(`Saved ${result.filename ?? previewFilename(ref, settings)}`);
      setRecent(await loadRecent());
    } else {
      notify(result.error ?? 'The download did not start.', 'error');
    }
  };

  const saveAll = async () => {
    if (!downloadable.length) {
      notify('Nothing on this page can be saved directly.', 'error');
      return;
    }
    setBusy('all');
    const result = await saveBatch(downloadable, settings);
    setBusy(null);
    if (result.ok) {
      notify(`Queued ${result.saved ?? downloadable.length} downloads`);
    } else {
      notify(result.error ?? 'The batch download failed.', 'error');
    }
    setRecent(await loadRecent());
  };

  const site = hostLabel(snapshot?.pageUrl);

  return (
    <div className="popup">
      <header className="popup-head">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="play" size={17} />
          </span>
          <div>
            <div className="brand-name">Aloha Player</div>
            <div className="brand-sub">Landscape media · v{APP_VERSION}</div>
          </div>
        </div>
        <button
          className="icon-btn"
          title="Extension settings"
          aria-label="Extension settings"
          onClick={openOptionsPage}
        >
          <Icon name="speed" size={18} />
        </button>
      </header>

      <main className="popup-body scroll">
        {phase === 'loading' && (
          <div className="loading">
            <span className="spinner" />
            Scanning this page for video and images…
          </div>
        )}

        {phase === 'error' && (
          <div className="stack">
            <div className="notice error">
              <Icon name="warn" size={16} />
              <span>
                {snapshot?.error ??
                  'This page cannot be scanned. Firefox blocks extensions on browser pages, add-on store pages and PDF viewers.'}
              </span>
            </div>
            <button className="btn btn-block" onClick={() => void loadAll()}>
              <Icon name="refresh" size={15} /> Try again
            </button>
            <p className="tiny muted">
              Tip: open a normal web page, then press the toolbar button again.
            </p>
          </div>
        )}

        {phase === 'ready' && (
          <div className="stack">
            <section className="card hero">
              <div className="row">
                <div className="spacer">
                  <div className="hero-site">{site}</div>
                  <div className="tiny muted hero-title">
                    {snapshot?.pageTitle || 'Untitled page'}
                  </div>
                </div>
                <span className={`pill ${videos.length ? '' : 'warn'}`}>
                  {videos.length ? `${videos.length} video${videos.length === 1 ? '' : 's'}` : 'no video'}
                </span>
              </div>

              <button
                className="btn btn-primary btn-block"
                disabled={busy === 'open' || media.length === 0}
                onClick={() => void openPlayer(videos[0] ?? media[0])}
              >
                <Icon name="fullscreen" size={16} />
                {videos.length ? 'Open landscape player' : 'Open gallery'}
              </button>

              <div className="row hero-actions">
                <button
                  className="btn"
                  disabled={!downloadable.length || busy === 'all'}
                  onClick={() => void saveAll()}
                >
                  <Icon name="download" size={15} /> Save all ({downloadable.length})
                </button>
                <button className="btn" onClick={() => void loadAll()}>
                  <Icon name="refresh" size={15} /> Rescan
                </button>
              </div>

              <p className="tiny muted">
                Rotate the phone to landscape to open the player automatically — Aloha style.
              </p>
            </section>

            {videos.length > 0 && (
              <section className="stack">
                <div className="section-head">
                  <h2>Video sources</h2>
                  <span className="tiny muted">{videos.length}</span>
                </div>
                <ul className="media-list">
                  {videos.map((ref) => {
                    const plan = buildDownloadPlan(ref);
                    return (
                      <li key={ref.id} className="media-row">
                        <button
                          className="media-thumb"
                          onClick={() => void openPlayer(ref)}
                          title="Play in Aloha Player"
                          aria-label={`Play ${ref.title ?? 'video'}`}
                        >
                          {ref.poster ? (
                            <img src={ref.poster} alt="" referrerPolicy="no-referrer" />
                          ) : (
                            <span className="ph">
                              <Icon name="video" size={20} />
                            </span>
                          )}
                        </button>
                        <div className="media-info">
                          <div className="media-title" title={ref.title ?? ref.src}>
                            {ref.title || 'Untitled video'}
                          </div>
                          <div className="tiny muted">
                            {metaLabel(ref)} · {plan.strategy === 'download' ? 'saveable' : 'stream only'}
                          </div>
                        </div>
                        <button
                          className="icon-btn"
                          title={plan.strategy === 'download' ? 'Save video' : plan.reason}
                          aria-label="Save video"
                          disabled={plan.strategy !== 'download' || busy === ref.id}
                          onClick={() => void saveOne(ref)}
                        >
                          <Icon name={plan.strategy === 'download' ? 'download' : 'warn'} size={16} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {images.length > 0 && (
              <section className="stack">
                <div className="section-head">
                  <h2>Images</h2>
                  <span className="tiny muted">{images.length}</span>
                </div>
                <div className="thumbs">
                  {images.slice(0, 18).map((ref) => (
                    <div key={ref.id} className="thumb" title={previewFilename(ref, settings)}>
                      <img src={ref.src} alt={ref.title ?? ''} referrerPolicy="no-referrer" loading="lazy" />
                      <span className="tag">{kindLabel(ref)}</span>
                      <button
                        className="save"
                        title={`Save ${previewFilename(ref, settings)}`}
                        aria-label="Save image"
                        disabled={busy === ref.id}
                        onClick={() => void saveOne(ref)}
                      >
                        <Icon name="download" size={13} />
                      </button>
                    </div>
                  ))}
                </div>
                {images.length > 18 && (
                  <p className="tiny muted">
                    +{images.length - 18} more images — open the gallery in the player to see everything.
                  </p>
                )}
              </section>
            )}

            {media.length === 0 && (
              <div className="notice">
                <Icon name="spark" size={16} />
                <span>
                  No media detected yet. Press play on the page once, then hit Rescan — streams that only
                  appear during playback show up on the next scan.
                </span>
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="popup-foot">
        <button className="link-btn" onClick={() => setShowRecent((value) => !value)}>
          <Icon name="download" size={14} />
          Recent downloads {recent.length ? `(${recent.length})` : ''}
          <Icon name={showRecent ? 'chevronDown' : 'chevronDown'} size={12} className={showRecent ? 'flip' : ''} />
        </button>
        <button className="link-btn" onClick={() => void openPlayer(undefined, true)}>
          <Icon name="gallery" size={14} /> Gallery
        </button>
      </footer>

      {showRecent && (
        <section className="recent scroll">
          <div className="section-head">
            <h2>Recent downloads</h2>
            {recent.length > 0 && (
              <button
                className="link-btn"
                onClick={async () => {
                  await clearRecent();
                  setRecent([]);
                }}
              >
                Clear
              </button>
            )}
          </div>
          {recent.length === 0 && <p className="tiny muted">Nothing saved yet.</p>}
          <ul>
            {recent.map((entry) => (
              <li key={entry.id} className="recent-row">
                <Icon name={entry.kind === 'video' ? 'video' : 'image'} size={14} />
                <span className="recent-name" title={entry.filename}>
                  {entry.filename.split('/').pop()}
                </span>
                <span className={`tiny ${entry.state === 'interrupted' ? 'bad' : 'muted'}`}>
                  {entry.state === 'complete'
                    ? formatBytes(entry.totalBytes ?? entry.bytesReceived) || 'saved'
                    : entry.state === 'interrupted'
                      ? 'failed'
                      : 'saving…'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {toast && <div className={`toast ${toast.tone === 'error' ? 'error' : ''}`}>{toast.message}</div>}
    </div>
  );
}
