import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AlohaPlayer } from '../src/content/player';
import { mediaId } from '../src/content/detectMedia';
import { DEFAULT_SETTINGS, type AlohaSettings } from '../src/shared/settings';
import type { MediaRef } from '../src/shared/media';

const PAGE = 'https://site.test/watch';

function settings(patch: Partial<AlohaSettings> = {}): AlohaSettings {
  // Autoplay is off so jsdom never has to implement HTMLMediaElement.play().
  return {
    ...DEFAULT_SETTINGS,
    autoplay: false,
    showGestureHints: false,
    playbackMode: 'adopt',
    ...patch,
  };
}

function makeMedia(videoSrc = 'https://cdn.test/clip.mp4'): MediaRef[] {
  return [
    {
      id: mediaId('video', videoSrc),
      kind: 'video',
      src: videoSrc,
      poster: 'https://cdn.test/poster.jpg',
      title: 'Clip',
      pageUrl: PAGE,
      site: 'site.test',
    },
    {
      id: mediaId('image', 'https://cdn.test/one.jpg'),
      kind: 'image',
      src: 'https://cdn.test/one.jpg',
      title: 'One',
      width: 1200,
      height: 800,
      pageUrl: PAGE,
      site: 'site.test',
    },
  ];
}

function buildPage(videoSrc = 'https://cdn.test/clip.mp4') {
  const wrapper = document.createElement('div');
  wrapper.id = 'site-player';
  const video = document.createElement('video');
  video.setAttribute('src', videoSrc);
  video.setAttribute('controls', '');
  video.setAttribute('style', 'width:640px');
  video.dataset.alohaMedia = mediaId('video', videoSrc);
  wrapper.appendChild(video);
  document.body.appendChild(wrapper);
  return { wrapper, video };
}

function makePlayer(media: MediaRef[], patch: Partial<AlohaSettings> = {}) {
  const onDownload = vi.fn().mockResolvedValue({ ok: true, filename: 'clip.mp4' });
  const player = new AlohaPlayer({
    settings: settings(patch),
    media,
    pageUrl: PAGE,
    pageTitle: 'Test page',
    onDownload,
  });
  return { player, onDownload };
}

beforeEach(() => {
  document.body.innerHTML = '';
  document.head.innerHTML = '';
  // Overlay hosts live on <html>, so clearing <body> is not enough.
  document
    .querySelectorAll('#aloha-player-host, #aloha-backdrop')
    .forEach((node) => node.remove());
});

describe('AlohaPlayer floating (default engine)', () => {
  it('keeps the site element in place and pins it to the viewport', () => {
    const { video } = buildPage();
    const media = makeMedia();
    const { player } = makePlayer(media, { playbackMode: 'float' });

    player.open();
    // The element must stay inside the page: moving it breaks MSE players.
    expect(document.querySelector('#site-player video')).toBe(video);
    expect(video.classList.contains('ap-floating')).toBe(true);
    expect(video.style.getPropertyValue('position')).toBe('fixed');
    expect(video.style.getPropertyValue('z-index')).toBe('2147483645');
    expect(video.style.getPropertyValue('width')).toBe('100vw');
    expect(video.hasAttribute('controls')).toBe(false);
    player.close();
    expect(video.classList.contains('ap-floating')).toBe(false);
    expect(video.getAttribute('style')).toBe('width:640px');
    expect(video.hasAttribute('controls')).toBe(true);
  });

  it('never mutes the site video when taking over', () => {
    const { video } = buildPage();
    video.muted = false;
    const { player } = makePlayer(makeMedia(), { playbackMode: 'float', muted: true });
    player.open();
    expect(video.muted).toBe(false);
    player.close();
  });

  it('neutralises transformed ancestors and restores every one', () => {
    const wrapper = document.createElement('div');
    wrapper.id = 'transformed';
    wrapper.style.transform = 'translateY(4px)';
    wrapper.style.filter = 'blur(1px)';
    const inner = document.createElement('div');
    inner.style.transform = 'scale(0.9)';
    wrapper.appendChild(inner);
    document.body.appendChild(wrapper);
    const video = document.createElement('video');
    video.setAttribute('src', 'https://cdn.test/clip.mp4');
    video.dataset.alohaMedia = mediaId('video', 'https://cdn.test/clip.mp4');
    inner.appendChild(video);

    const { player } = makePlayer(makeMedia(), { playbackMode: 'float' });
    player.open();
    expect(wrapper.style.transform).toBe('none');
    expect(wrapper.style.filter).toBe('none');
    expect(wrapper.style.getPropertyPriority('transform')).toBe('important');
    player.close();
    expect(wrapper.getAttribute('style')).toContain('translateY(4px)');
    expect(inner.getAttribute('style')).toContain('scale(0.9)');
  });

  it('hides the rest of the page instead of painting over the video', () => {
    const { video } = buildPage();
    const chrome = document.createElement('div');
    chrome.id = 'page-chrome';
    document.body.appendChild(chrome);

    const { player } = makePlayer(makeMedia(), { playbackMode: 'float' });
    player.open();
    // The page behind the picture must not be able to peek or paint over it.
    expect(chrome.style.getPropertyValue('visibility')).toBe('hidden');
    expect(document.documentElement.style.getPropertyValue('background-color')).toBe(
      'rgb(13, 8, 18)',
    );
    expect(document.getElementById('aloha-backdrop')).toBeNull();

    player.close();
    expect(chrome.getAttribute('style') ?? '').not.toContain('visibility');
    expect(document.documentElement.getAttribute('style')).toBeNull();
    expect(video.classList.contains('ap-floating')).toBe(false);
  });
});

describe('AlohaPlayer adoption', () => {
  it('moves the page video into the overlay and puts it back on close', () => {
    const { wrapper, video } = buildPage();
    const media = makeMedia();
    const { player } = makePlayer(media);

    player.open();
    const host = document.getElementById('aloha-player-host');
    expect(host).not.toBeNull();
    expect(host?.shadowRoot?.querySelector('video')).toBe(video);
    expect(wrapper.contains(video)).toBe(false);
    expect(document.querySelectorAll('#site-player video')).toHaveLength(0);

    player.close();
    expect(wrapper.contains(video)).toBe(true);
    expect(video.hasAttribute('controls')).toBe(true);
    expect(video.getAttribute('style')).toBe('width:640px');
    expect(document.getElementById('aloha-player-host')).toBeNull();
  });

  it('pauses the page video when it has to mirror a different source', () => {
    const { video } = buildPage('https://cdn.test/other.mp4');
    const pauseSpy = vi.spyOn(video, 'pause');
    const media = makeMedia();
    const { player } = makePlayer(media);

    player.open();
    expect(pauseSpy).toHaveBeenCalled();
    // The page element is left untouched when a mirror is created instead.
    expect(document.querySelector('#site-player video')).toBe(video);
    player.close();
  });

  it('creates its own element for sources that are not in the DOM', () => {
    const media = makeMedia('https://cdn.test/only-link.mp4');
    const { player } = makePlayer(media);
    player.open();
    const host = document.getElementById('aloha-player-host');
    const video = host?.shadowRoot?.querySelector('video');
    expect(video).toBeTruthy();
    expect(video?.getAttribute('src')).toBe('https://cdn.test/only-link.mp4');
    player.close();
    expect(document.getElementById('aloha-player-host')).toBeNull();
  });
});

describe('AlohaPlayer chrome', () => {
  it('reports open state and ignores double opens', () => {
    buildPage();
    const { player } = makePlayer(makeMedia());
    expect(player.isOpen()).toBe(false);
    player.open();
    expect(player.isOpen()).toBe(true);
    player.open();
    expect(document.querySelectorAll('#aloha-player-host')).toHaveLength(1);
    player.close();
  });

  it('renders a gallery card for every media item', () => {
    buildPage();
    const { player } = makePlayer(makeMedia());
    player.open();
    player.openGallerySheet();
    const host = document.getElementById('aloha-player-host');
    const cards = host?.shadowRoot?.querySelectorAll('.ap-card');
    expect(cards).toHaveLength(2);
    const sheet = host?.shadowRoot?.querySelector('.ap-gallery') as HTMLElement;
    expect(sheet.dataset.open).toBe('true');
    player.close();
  });

  it('disables saving for stream-only sources', () => {
    const media = makeMedia('blob:https://site.test/stream');
    buildPage('blob:https://site.test/stream');
    const { player } = makePlayer(media);
    player.open();
    player.openGallerySheet();
    const host = document.getElementById('aloha-player-host');
    const saveButtons = host?.shadowRoot?.querySelectorAll('.ap-card-save') as NodeListOf<HTMLButtonElement>;
    const streamButton = Array.from(saveButtons).find(
      (button) => button.closest('.ap-card')?.getAttribute('data-id') === media[0].id,
    );
    expect(streamButton?.disabled).toBe(true);
    player.close();
  });

  it('keeps the player in sync when the media list grows', () => {
    buildPage();
    const { player } = makePlayer(makeMedia());
    player.open();
    const extra: MediaRef = {
      id: mediaId('image', 'https://cdn.test/two.jpg'),
      kind: 'image',
      src: 'https://cdn.test/two.jpg',
      title: 'Two',
      pageUrl: PAGE,
    };
    player.updateMedia([...makeMedia(), extra]);
    player.openGallerySheet();
    const host = document.getElementById('aloha-player-host');
    expect(host?.shadowRoot?.querySelectorAll('.ap-card')).toHaveLength(3);
    player.close();
  });
});

describe('AlohaPlayer gestures', () => {
  it('seeks on a double tap on the right third of the screen', async () => {
    const { video } = buildPage();
    Object.defineProperty(video, 'duration', { value: 100, configurable: true });
    Object.defineProperty(video, 'currentTime', { value: 40, writable: true, configurable: true });
    const { player } = makePlayer(makeMedia());
    player.open();

    const host = document.getElementById('aloha-player-host') as HTMLElement;
    const stage = host.shadowRoot?.querySelector('.ap-stage') as HTMLElement;
    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 500, configurable: true });

    const tap = () => {
      const down = new Event('pointerdown', { bubbles: true }) as PointerEvent;
      Object.assign(down, { clientX: 900, clientY: 250 });
      stage.dispatchEvent(down);
      const up = new Event('pointerup', { bubbles: true }) as PointerEvent;
      Object.assign(up, { clientX: 900, clientY: 250 });
      stage.dispatchEvent(up);
    };

    tap();
    tap();
    expect(video.currentTime).toBe(50);
    player.close();
  });

  it('keeps the controls up after opening until the viewer taps the picture', () => {
    const { video } = buildPage();
    Object.defineProperty(video, 'paused', { configurable: true, get: () => false });
    const { player } = makePlayer(makeMedia(), { playbackMode: 'float', chromeTimeoutSeconds: 3 });
    player.open();
    const root = document.getElementById('aloha-player-host')?.shadowRoot?.querySelector(
      '.ap-root',
    ) as HTMLElement;
    expect(root.dataset.chrome).toBe('visible');
    // Well past the configured 3 s: an un-armed bar must not vanish.
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        expect(root.dataset.chrome).toBe('visible');
        resolve();
      }, 60),
    );
  });
});
