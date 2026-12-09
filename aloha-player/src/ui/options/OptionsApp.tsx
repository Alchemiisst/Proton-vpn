import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../icons';
import { loadSettings, resetSettings, saveSettings } from '../api';
import { deriveFilename } from '../../shared/media';
import {
  DEFAULT_SETTINGS,
  PLAYBACK_RATES,
  type AlohaSettings,
  type FitMode,
} from '../../shared/settings';
import { APP_VERSION } from '../../config';

interface Choice<T extends string | number> {
  label: string;
  value: T;
  hint?: string;
}

function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="toggle-row">
      <span className="toggle-text">
        <span className="toggle-label">{label}</span>
        {hint && <span className="toggle-hint">{hint}</span>}
      </span>
      <span className={`switch ${checked ? 'on' : ''}`}>
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span className="knob" />
      </span>
    </label>
  );
}

function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  hint,
}: {
  options: Array<Choice<T>>;
  value: T;
  onChange: (value: T) => void;
  label: string;
  hint?: string;
}) {
  return (
    <div className="field">
      <div className="field-label">
        {label}
        {hint && <span className="field-hint">{hint}</span>}
      </div>
      <div className="segmented">
        {options.map((option) => (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={option.value === value}
            title={option.hint}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Section({
  title,
  description,
  icon,
  children,
}: {
  title: string;
  description?: string;
  icon: string;
  children: ReactNode;
}) {
  return (
    <section className="section">
      <header className="section-header">
        <span className="section-icon">
          <Icon name={icon} size={17} />
        </span>
        <div>
          <h2>{title}</h2>
          {description && <p className="tiny muted">{description}</p>}
        </div>
      </header>
      <div className="section-body">{children}</div>
    </section>
  );
}

export function OptionsApp() {
  const [settings, setSettings] = useState<AlohaSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const timer = useRef<number | null>(null);

  useEffect(() => {
    void loadSettings().then((result) => {
      setSettings(result);
      setLoaded(true);
    });
  }, []);

  const persist = useCallback((next: AlohaSettings) => {
    setSettings(next);
    setStatus('saving');
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void saveSettings(next).then(() => {
        setStatus('saved');
        window.setTimeout(() => setStatus('idle'), 1600);
      });
    }, 260);
  }, []);

  const update = <K extends keyof AlohaSettings>(key: K, value: AlohaSettings[K]) => {
    persist({ ...settings, [key]: value });
  };

  const preview = useMemo(
    () =>
      deriveFilename({
        url: 'https://cdn.example.com/media/My%20Holiday%20Clip.mp4?token=abc',
        kind: 'video',
        template: settings.filenameTemplate,
        pageTitle: 'Sunset timelapse from the pier',
        pageUrl: 'https://www.example.com/watch/sunset',
        mime: 'video/mp4',
        now: new Date(2026, 11, 4),
      }),
    [settings.filenameTemplate],
  );

  const reset = async () => {
    const fresh = await resetSettings();
    setSettings(fresh);
    setStatus('saved');
  };

  if (!loaded) {
    return (
      <div className="page">
        <div className="loading">
          <span className="spinner" /> Loading settings…
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <header className="page-head">
        <div className="brand">
          <span className="brand-mark">
            <Icon name="play" size={18} />
          </span>
          <div>
            <div className="brand-name">Aloha Player</div>
            <div className="brand-sub">Settings · v{APP_VERSION}</div>
          </div>
        </div>
        <div className={`save-state ${status}`}>
          {status === 'saving' ? 'Saving…' : status === 'saved' ? 'Saved' : 'Changes save automatically'}
        </div>
      </header>

      <main className="grid">
        <div className="column">
          <Section
            title="Landscape player"
            description="Aloha opens a full-screen player the moment you rotate the phone."
            icon="fullscreen"
          >
            <Toggle
              label="Open the player in landscape"
              hint="Turn the device sideways and the current video is lifted into the Aloha player."
              checked={settings.autoLandscape}
              onChange={(value) => update('autoLandscape', value)}
            />
            <Toggle
              label="Only on Firefox for Android"
              hint="Keeps desktop browsing untouched — open the player from the toolbar button instead."
              checked={settings.androidOnly}
              onChange={(value) => update('androidOnly', value)}
            />
            <Toggle
              label="Skip when the site is already fullscreen"
              hint="Avoids fighting with players that have their own fullscreen mode."
              checked={settings.hideOnFullscreen}
              onChange={(value) => update('hideOnFullscreen', value)}
            />
            <Toggle
              label="Show the floating Aloha button"
              hint="A small pill on pages that contain video, for desktop and portrait use."
              checked={settings.alwaysShowButton}
              onChange={(value) => update('alwaysShowButton', value)}
            />
            <Toggle
              label="Gesture hints on first open"
              checked={settings.showGestureHints}
              onChange={(value) => update('showGestureHints', value)}
            />
            <Segmented
              label="Hide the controls after"
              hint="The bar opens pinned. It only auto-hides after you tap the picture, and this timer restarts on every touch."
              options={[5, 10, 15, 20, 30].map((value) => ({ label: `${value}s`, value }))}
              value={settings.chromeTimeoutSeconds}
              onChange={(value) => update('chromeTimeoutSeconds', value)}
            />
          </Section>

          <Section
            title="Gestures"
            description="All gestures are relative to the video area."
            icon="speed"
          >
            <Toggle
              label="Drag horizontally to scrub"
              checked={settings.dragSeek}
              onChange={(value) => update('dragSeek', value)}
            />
            <Toggle
              label="Vertical drag on the left = brightness"
              hint="Firefox cannot change screen brightness, so the player dims the picture instead."
              checked={settings.brightnessGesture}
              onChange={(value) => update('brightnessGesture', value)}
            />
            <Toggle
              label="Vertical drag on the right = volume"
              checked={settings.volumeGesture}
              onChange={(value) => update('volumeGesture', value)}
            />
            <Segmented
              label="Double-tap skip distance"
              options={[5, 10, 20, 30].map((value) => ({ label: `${value}s`, value }))}
              value={settings.doubleTapSeekSeconds}
              onChange={(value) => update('doubleTapSeekSeconds', value)}
            />
            <Toggle
              label="Swipe down to close"
              hint="Drag down in the middle of the picture to return to the page."
              checked={settings.swipeToClose}
              onChange={(value) => update('swipeToClose', value)}
            />
            <Toggle
              label="Hold for 2× speed"
              hint="Press and hold the picture to fast-forward while you hold."
              checked={settings.longPressBoost}
              onChange={(value) => update('longPressBoost', value)}
            />
          </Section>

          <Section
            title="Playback defaults"
            description="Applied when the player takes over a video."
            icon="video"
          >
            <Segmented
              label="Playback engine"
              hint="Floating keeps the site's own video element alive — required for YouTube and other MSE players. Moving it is useful on pages with broken layouts."
              options={[
                { label: 'Float (recommended)', value: 'float' },
                { label: 'Move into player', value: 'adopt' },
              ]}
              value={settings.playbackMode}
              onChange={(value) => update('playbackMode', value)}
            />
            <Toggle
              label="Resume where I stopped"
              hint="Within this page visit, reopening the player returns to the last position."
              checked={settings.resumePosition}
              onChange={(value) => update('resumePosition', value)}
            />
            <Toggle
              label="Play automatically"
              checked={settings.autoplay}
              onChange={(value) => update('autoplay', value)}
            />
            <Toggle
              label="Start muted"
              hint="Muted playback always survives Firefox's autoplay policy."
              checked={settings.muted}
              onChange={(value) => update('muted', value)}
            />
            <Toggle
              label="Loop by default"
              checked={settings.loop}
              onChange={(value) => update('loop', value)}
            />
            <Segmented
              label="Speed"
              options={PLAYBACK_RATES.map((rate) => ({ label: `${rate}×`, value: rate }))}
              value={settings.defaultRate}
              onChange={(value) => update('defaultRate', value)}
            />
            <Segmented
              label="Framing"
              hint="Fit keeps the whole frame, Fill crops to the screen, Zoom crops tighter."
              options={(['fit', 'fill', 'zoom'] as FitMode[]).map((mode) => ({
                label: mode[0].toUpperCase() + mode.slice(1),
                value: mode,
              }))}
              value={settings.fitMode}
              onChange={(value) => update('fitMode', value)}
            />
          </Section>
        </div>

        <div className="column">
          <Section
            title="Downloads"
            description="Everything is saved through Firefox's own download manager."
            icon="download"
          >
            <Toggle
              label="Show save buttons in the player"
              checked={settings.showDownloads}
              onChange={(value) => update('showDownloads', value)}
            />
            <Toggle
              label="Detect page images too"
              hint="Adds large page images to the gallery so they can be saved in one tap."
              checked={settings.showImageDownloads}
              onChange={(value) => update('showImageDownloads', value)}
            />
            <div className="field">
              <div className="field-label">
                Download folder
                <span className="field-hint">Relative to your Firefox download directory.</span>
              </div>
              <input
                className="text-input"
                value={settings.downloadSubfolder}
                placeholder="Aloha Player"
                onChange={(event) => update('downloadSubfolder', event.target.value)}
              />
            </div>
            <div className="field">
              <div className="field-label">
                Filename template
                <span className="field-hint">
                  Tokens: {'{site} {name} {date} {index} {kind}'}
                </span>
              </div>
              <input
                className="text-input"
                value={settings.filenameTemplate}
                onChange={(event) => update('filenameTemplate', event.target.value)}
              />
              <div className="preview">
                <Icon name="check" size={13} />
                <span className="mono">{settings.downloadSubfolder ? `${settings.downloadSubfolder}/` : ''}{preview}</span>
              </div>
            </div>
            <Segmented
              label="Ignore images smaller than"
              options={[64, 160, 320, 512].map((value) => ({ label: `${value}px`, value }))}
              value={settings.minImagePx}
              onChange={(value) => update('minImagePx', value)}
            />
          </Section>

          <Section title="Appearance" icon="sun">
            <Segmented
              label="Player theme"
              options={[
                { label: 'Onyx', value: 'dark' },
                { label: 'Midnight blue', value: 'midnight' },
              ]}
              value={settings.theme}
              onChange={(value) => update('theme', value)}
            />
          </Section>

          <Section title="Shortcuts & housekeeping" icon="spark">
            <ul className="keymap">
              <li><kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>A</kbd><span>Open / close the player</span></li>
              <li><kbd>Space</kbd><span>Play or pause</span></li>
              <li><kbd>←</kbd> <kbd>→</kbd><span>Skip 5 seconds</span></li>
              <li><kbd>↑</kbd> <kbd>↓</kbd><span>Volume</span></li>
              <li><kbd>F</kbd><span>Cycle framing</span></li>
              <li><kbd>L</kbd><span>Lock controls</span></li>
              <li><kbd>Esc</kbd><span>Close player</span></li>
            </ul>
            <div className="row">
              <button className="btn" onClick={() => void reset()}>
                <Icon name="refresh" size={15} /> Reset to defaults
              </button>
            </div>
            <p className="tiny muted">
              Aloha Player runs entirely on your device. It does not send page URLs, media or settings
              anywhere, and it declares no data collection to Mozilla.
            </p>
          </Section>
        </div>
      </main>
    </div>
  );
}
