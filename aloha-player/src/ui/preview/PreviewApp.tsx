import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../icons';
import { AlohaPlayer } from '../../content/player';
import { Launcher } from '../../content/launcher';
import { mediaId } from '../../content/detectMedia';
import { deriveFilename, type MediaRef } from '../../shared/media';
import { DEFAULT_SETTINGS, type AlohaSettings } from '../../shared/settings';
import { APP_VERSION } from '../../config';
import './preview.css';

const SAMPLES = [1, 2, 3, 4, 5, 6].map((index) => ({
  index,
  url: new URL(`/preview-assets/sample-${index}.png`, location.href).href,
}));

const DEMO_VIDEO_CANDIDATES = [
  'https://mdn.github.io/shared-assets/videos/flower.mp4',
  'https://www.w3schools.com/html/mov_bbb.mp4',
];

export function PreviewApp() {
  const [settings] = useState<AlohaSettings>(DEFAULT_SETTINGS);
  const [landscape, setLandscape] = useState(false);
  const [toast, setToast] = useState<{ message: string; key: number } | null>(null);
  const [playerOpen, setPlayerOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerRef = useRef<AlohaPlayer | null>(null);
  const launcherRef = useRef<Launcher | null>(null);

  const videoSrc = DEMO_VIDEO_CANDIDATES[0];

  const media = useMemo<MediaRef[]>(() => {
    const video: MediaRef = {
      id: mediaId('video', videoSrc),
      kind: 'video',
      src: videoSrc,
      poster: SAMPLES[0].url,
      title: 'Harbour lights — 4K sample clip',
      width: 1280,
      height: 720,
      duration: 28,
      pageUrl: location.href,
      site: 'demo.aloha.player',
    };
    const images = SAMPLES.map<MediaRef>((sample) => ({
      id: mediaId('image', sample.url),
      kind: 'image',
      src: sample.url,
      title: `Sample photo ${sample.index}`,
      width: 720,
      height: 540,
      pageUrl: location.href,
      site: 'demo.aloha.player',
    }));
    return [video, ...images];
  }, [videoSrc]);

  const notify = useCallback((message: string) => {
    setToast({ message, key: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const video = videoRef.current;
    if (video) video.dataset.alohaMedia = media[0].id;
  }, [media]);

  const download = useCallback(
    async (ref: MediaRef) => {
      const filename = deriveFilename({
        url: ref.src,
        kind: ref.kind,
        template: settings.filenameTemplate,
        pageTitle: ref.title,
        pageUrl: ref.pageUrl ?? location.href,
      });
      const anchor = document.createElement('a');
      anchor.href = ref.src;
      anchor.download = filename;
      anchor.rel = 'noopener';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      notify(`Demo download: ${filename}`);
      return { ok: true, filename };
    },
    [notify, settings.filenameTemplate],
  );

  const ensurePlayer = useCallback(() => {
    if (playerRef.current) return playerRef.current;
    const instance = new AlohaPlayer({
      settings,
      media,
      pageUrl: location.href,
      pageTitle: 'Harbour lights — Aloha Player workbench',
      onDownload: download,
      onClose: () => {
        setPlayerOpen(false);
        launcherRef.current?.show(media.length, 'video');
      },
    });
    playerRef.current = instance;
    return instance;
  }, [download, media, settings]);

  const openPlayer = useCallback(
    (ref?: MediaRef) => {
      const instance = ensurePlayer();
      instance.updateSettings(settings);
      instance.updateMedia(media);
      if (ref) instance.setMediaAndPlay(ref);
      instance.open();
      setPlayerOpen(true);
      launcherRef.current?.hide();
    },
    [ensurePlayer, media, settings],
  );

  const openGallery = useCallback(() => {
    openPlayer();
    window.setTimeout(() => playerRef.current?.openGallerySheet(), 80);
  }, [openPlayer]);

  useEffect(() => {
    const launcher = new Launcher({
      onOpen: () => openPlayer(),
      onOpenGallery: () => openGallery(),
      onDismiss: () => undefined,
    });
    launcherRef.current = launcher;
    const timer = window.setTimeout(() => launcher.show(media.length, 'video'), 1400);
    return () => {
      window.clearTimeout(timer);
      launcher.destroy();
    };
  }, [media.length, openGallery, openPlayer]);

  const simulateRotation = () => {
    setLandscape(true);
    notify('Landscape detected — Aloha Player is taking over the video.');
    window.setTimeout(() => openPlayer(media[0]), 520);
  };

  return (
    <>
      <div className="shell">
        <header className="topbar">
          <div className="brand">
            <span className="brand-mark">
              <Icon name="play" size={18} />
            </span>
            <div>
              <div className="brand-name">Aloha Player</div>
              <div className="brand-sub">Firefox add-on · live workbench</div>
            </div>
          </div>
          <span className="tag-demo">v{APP_VERSION} demo</span>
        </header>

        <section className="hero">
          <div>
            <span className="kicker">Landscape media player</span>
            <h1>
              Rotate. Watch.
              <br />
              Save anything.
            </h1>
            <p className="lead">
              Aloha Player lifts the video out of any page into a full-screen landscape player the
              moment you turn the phone — with gesture scrubbing, speed, picture-in-picture and
              one-tap saving for the video, its poster and every image on the page.
            </p>
            <div className="cta">
              <button className="btn btn-primary" onClick={() => openPlayer(media[0])}>
                <Icon name="fullscreen" size={16} /> Open the player
              </button>
              <button className="btn" onClick={openGallery}>
                <Icon name="gallery" size={16} /> Open gallery
              </button>
              <button className="btn btn-ghost" onClick={simulateRotation}>
                <Icon name="refresh" size={16} /> Simulate rotation
              </button>
            </div>
            <ul className="bullets">
              <li>
                <span className="dot">
                  <Icon name="check" size={12} />
                </span>
                The real page video is moved, not copied — blob, MSE and DRM streams keep playing.
              </li>
              <li>
                <span className="dot">
                  <Icon name="check" size={12} />
                </span>
                Swipe to scrub, double-tap to skip, drag vertically for volume and brightness.
              </li>
              <li>
                <span className="dot">
                  <Icon name="check" size={12} />
                </span>
                Saves through Firefox&apos;s download manager with clean, templated filenames.
              </li>
            </ul>
          </div>

          <div className="mock-wrap">
            <div className="mock" data-landscape={landscape}>
              <div className="mock-screen">
                <img src={SAMPLES[0].url} alt="Sample video frame" />
                <div className="mock-top">
                  <span className="icon">
                    <Icon name="chevronDown" size={14} />
                  </span>
                  <span className="t">Harbour lights — 4K sample clip</span>
                  <span className="chip">saveable</span>
                </div>
                <div className="mock-play">
                  <Icon name="play" size={22} />
                </div>
                <div className="mock-bottom">
                  <div className="mock-scrub">
                    <span />
                  </div>
                  <div className="mock-times">
                    <span>0:11</span>
                    <span>0:28</span>
                  </div>
                  <div className="mock-actions">
                    <span className="b">
                      <Icon name="volume" size={12} /> 1×
                    </span>
                    <span className="b">Fit</span>
                    <span className="b">
                      <Icon name="pip" size={12} /> PiP
                    </span>
                    <span className="b accent">
                      <Icon name="download" size={12} /> Save
                    </span>
                  </div>
                </div>
              </div>
              <div className="mock-hint">Rotate → this opens by itself</div>
            </div>
          </div>
        </section>

        <div className="section-title">
          <h2>The page underneath</h2>
          <p>Nothing is re-encoded or proxied: the site&apos;s own media element moves into the player.</p>
        </div>

        <section className="site">
          <div className="site-bar">
            <span className="dots">
              <span />
              <span />
              <span />
            </span>
            <span className="site-url">https://demo.aloha.player/watch/harbour-lights</span>
            <span className="pill">video + 6 images</span>
          </div>
          <div className="site-body">
            <div className="site-video-wrap">
              <video
                ref={(node) => {
                  videoRef.current = node;
                  if (node) node.dataset.alohaMedia = media[0].id;
                }}
                poster={SAMPLES[0].url}
                src={videoSrc}
                controls
                playsInline
                preload="metadata"
                onError={() => notify('The sample clip could not load from the network — the player chrome still works.')}
              />
            </div>
            <div className="site-copy">
              <h3>Harbour lights at blue hour</h3>
              <p>
                A short walk along the docks while the cranes switch on. Shot handheld, graded warm.
                Hover an image below and hit Save, or open the player and grab everything at once.
              </p>
              <div className="byline">
                <span className="avatar" /> demo.aloha.player · 4 min read
              </div>
              <div className="hint-bar">
                <Icon name="spark" size={15} />
                <span>
                  This workbench runs the exact overlay that ships in the extension — the same shadow
                  DOM, gestures and gallery. Press <strong>Esc</strong> to return to the page.
                </span>
              </div>
            </div>
          </div>
          <div className="site-gallery">
            {SAMPLES.map((sample, index) => (
              <button
                key={sample.url}
                className="site-photo"
                title={`Save sample photo ${sample.index}`}
                onClick={() => void download(media[index + 1])}
              >
                <img src={sample.url} alt={`Sample photo ${sample.index}`} />
              </button>
            ))}
          </div>
        </section>

        <div className="section-title">
          <h2>What is inside</h2>
          <p>Firefox MV3, Android-first, desktop-safe.</p>
        </div>
        <section className="features">
          <article className="feature">
            <h3>
              <span className="ico">
                <Icon name="fullscreen" size={13} />
              </span>
              Rotate-to-play
            </h3>
            <p>
              A debounced orientation watcher opens the overlay when the phone turns landscape, and
              keeps a per-page dismissal so closing it does not fight you.
            </p>
          </article>
          <article className="feature">
            <h3>
              <span className="ico">
                <Icon name="speed" size={13} />
              </span>
              Gesture controls
            </h3>
            <p>
              Horizontal drag scrubs, double-tap skips 10 seconds, vertical drag on either edge
              adjusts volume or picture brightness, and one tap locks everything.
            </p>
          </article>
          <article className="feature">
            <h3>
              <span className="ico">
                <Icon name="download" size={13} />
              </span>
              Honest downloads
            </h3>
            <p>
              Direct MP4/WebM files save instantly. HLS playlists and blob: streams are labelled
              &quot;stream only&quot; instead of pretending to work.
            </p>
          </article>
          <article className="feature">
            <h3>
              <span className="ico">
                <Icon name="image" size={13} />
              </span>
              Page image gallery
            </h3>
            <p>
              srcset, picture, background images and og:image are collected, filtered for size and
              deduplicated — then saved individually or in one batch.
            </p>
          </article>
          <article className="feature">
            <h3>
              <span className="ico">
                <Icon name="lock" size={13} />
              </span>
              Private by construction
            </h3>
            <p>
              No analytics, no remote config, no account. Everything runs locally and the add-on
              declares zero data collection to Mozilla.
            </p>
          </article>
          <article className="feature">
            <h3>
              <span className="ico">
                <Icon name="video" size={13} />
              </span>
              Built for Firefox
            </h3>
            <p>
              MV3 background script, shadow-DOM overlay, `browser.downloads` queueing and the same
              icon set across popup, options and player.
            </p>
          </article>
        </section>

        <footer className="foot">
          <span>Aloha Player {APP_VERSION} · GPL-3.0 · part of the Alchemiisst Proton-vpn workspace</span>
          <span className="row">
            <button className="btn btn-ghost" onClick={() => openPlayer()}>
              <Icon name="play" size={14} /> Try it again
            </button>
          </span>
        </footer>
      </div>

      {playerOpen && <span className="tag-demo" style={{ position: 'fixed', left: 12, top: 12, zIndex: 2147483647 }}>player open</span>}

      <div className="preview-toast" data-visible={toast ? 'true' : 'false'}>
        {toast?.message}
      </div>
    </>
  );
}
