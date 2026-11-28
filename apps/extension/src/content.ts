export {};

interface PlaylistCandidate {
  url: string;
  title: string;
}

interface DockThemeColors {
  surface: string;
  elevated: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentContrast: string;
}

const THEME_MAP: Record<string, DockThemeColors> = {
  obsidian: {
    surface: 'rgba(19, 19, 24, 0.94)',
    elevated: '#1c1c24',
    border: 'rgba(255, 255, 255, 0.14)',
    text: '#f8fafc',
    muted: '#a1a1aa',
    accent: '#fa2d48',
    accentContrast: '#ffffff',
  },
  emerald: {
    surface: 'rgba(18, 24, 21, 0.95)',
    elevated: '#1b241f',
    border: 'rgba(255, 255, 255, 0.13)',
    text: '#f4f7f5',
    muted: '#9fb0a6',
    accent: '#1ed760',
    accentContrast: '#06210e',
  },
  midnight: {
    surface: 'rgba(16, 23, 40, 0.95)',
    elevated: '#18233a',
    border: 'rgba(148, 163, 184, 0.22)',
    text: '#f1f5f9',
    muted: '#94a3b8',
    accent: '#6366f1',
    accentContrast: '#ffffff',
  },
  vinyl: {
    surface: 'rgba(31, 26, 22, 0.95)',
    elevated: '#2b231d',
    border: 'rgba(245, 232, 212, 0.16)',
    text: '#f7f1e8',
    muted: '#b5a796',
    accent: '#e5a93c',
    accentContrast: '#1a1207',
  },
  daylight: {
    surface: 'rgba(255, 255, 255, 0.96)',
    elevated: '#ececf0',
    border: 'rgba(15, 23, 42, 0.14)',
    text: '#111114',
    muted: '#52525b',
    accent: '#e11d48',
    accentContrast: '#ffffff',
  },
};

const INLINE_GROUP_ID = 'sonara-inline-actions';
const FLOATING_DOCK_ID = 'sonara-floating-dock';
const MODAL_ID = 'sonara-batch-playlist-modal';
const TOAST_ID = 'sonara-toast-banner';

const SONARA_ICON_SVG =
  '<svg width="18" height="18" viewBox="0 0 64 64" fill="none" style="flex-shrink:0;border-radius:4px;"><defs><linearGradient id="sb" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#FF2E55"/><stop offset="100%" stop-color="#350E36"/></linearGradient></defs><rect width="64" height="64" rx="15" fill="url(#sb)"/><path d="M16 23.5C13.5 28.5 13.5 35.5 16 40.5" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M48 23.5C50.5 28.5 50.5 35.5 48 40.5" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M27.5 41.5V22.8L40 20.2V38.2" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M27.5 26.8L40 24.2" stroke="#fff" stroke-width="4.6" stroke-linecap="round"/><ellipse cx="24.5" cy="42.2" rx="4.6" ry="3.6" transform="rotate(-14 24.5 42.2)" fill="#fff"/><ellipse cx="37" cy="39.2" rx="4.6" ry="3.6" transform="rotate(-14 37 39.2)" fill="#fff"/></svg>';

let activeTheme: DockThemeColors = THEME_MAP.obsidian!;
let mountTimerIds: number[] = [];
let mountGeneration = 0;

function clearScheduledTimers(): void {
  for (const id of mountTimerIds) {
    window.clearTimeout(id);
  }
  mountTimerIds = [];
}

function removeInjectedUI(): void {
  document.getElementById(INLINE_GROUP_ID)?.remove();
  document.getElementById(FLOATING_DOCK_ID)?.remove();
}

function isEligiblePage(): boolean {
  const host = window.location.hostname;
  const path = window.location.pathname;

  if (host === 'music.youtube.com') {
    return path.startsWith('/watch') || path.startsWith('/playlist') || path.startsWith('/browse/');
  }

  if (host.includes('youtube.com')) {
    return path.startsWith('/watch') || path.startsWith('/shorts/') || path.startsWith('/playlist');
  }

  if (host.includes('soundcloud.com')) {
    const excluded = [
      '/discover',
      '/you',
      '/stream',
      '/search',
      '/upload',
      '/messages',
      '/settings',
      '/notifications',
    ];
    if (excluded.some((prefix) => path.startsWith(prefix))) return false;
    const segments = path.split('/').filter(Boolean);
    return segments.length >= 2;
  }

  if (host.includes('bandcamp.com')) {
    return path.includes('/track/') || path.includes('/album/');
  }

  return false;
}

function isPlaylistOnlyPage(): boolean {
  const host = window.location.hostname;
  const path = window.location.pathname;
  return host.includes('youtube.com') && path.startsWith('/playlist');
}

function getCleanPageTitle(): string {
  const host = window.location.hostname;
  if (host.includes('youtube.com')) {
    const h1 =
      document.querySelector('ytd-watch-metadata h1 yt-formatted-string')?.textContent ||
      document.querySelector('ytd-watch-metadata h1')?.textContent ||
      document.querySelector('h1.title yt-formatted-string')?.textContent;
    if (h1?.trim()) return h1.trim();
    return document.title
      .replace(/^\(\d+\)\s*/, '')
      .replace(/\s*-\s*YouTube(\s+Music)?$/i, '')
      .trim();
  }

  if (host.includes('soundcloud.com')) {
    const ogTitle = document
      .querySelector<HTMLMetaElement>('meta[property="og:title"]')
      ?.getAttribute('content');
    if (ogTitle?.trim()) return ogTitle.trim();
  }

  return document.title.trim();
}

function findInlineActionContainer(): {
  element: HTMLElement;
  platform: 'youtube' | 'soundcloud';
} | null {
  const host = window.location.hostname;
  const path = window.location.pathname;

  // YouTube regular Watch page inline bar (right next to Like / Share / Save)
  if (host.includes('youtube.com') && host !== 'music.youtube.com' && path.startsWith('/watch')) {
    const selectors = [
      'ytd-watch-metadata #top-level-buttons-computed',
      'ytd-watch-metadata #actions #top-level-buttons-computed',
      'ytd-watch-metadata #actions-inner #top-level-buttons-computed',
      '#top-level-buttons-computed',
      'ytd-watch-metadata #actions-inner',
      'ytd-watch-metadata #actions',
    ];
    for (const selector of selectors) {
      const nodes = document.querySelectorAll<HTMLElement>(selector);
      for (const el of nodes) {
        if (el.offsetParent !== null && el.getBoundingClientRect().width > 0) {
          return { element: el, platform: 'youtube' };
        }
      }
    }
    return null;
  }

  // SoundCloud track / set engagement bar
  if (host.includes('soundcloud.com')) {
    const selectors = [
      '.listenEngagement .soundActions .sc-button-group',
      '.soundActions .sc-button-group',
      '.soundActions',
      '.listenEngagement__actions',
    ];
    for (const selector of selectors) {
      const el = document.querySelector<HTMLElement>(selector);
      if (el && el.offsetParent !== null) {
        return { element: el, platform: 'soundcloud' };
      }
    }
    return null;
  }

  return null;
}

function showToast(message: string, tone: 'success' | 'error' | 'info' = 'info'): void {
  document.getElementById(TOAST_ID)?.remove();
  const toast = document.createElement('div');
  toast.id = TOAST_ID;
  toast.textContent = message;
  const borderColor =
    tone === 'success' ? '#10b981' : tone === 'error' ? '#ef4444' : activeTheme.accent;
  Object.assign(toast.style, {
    position: 'fixed',
    right: '20px',
    bottom: '74px',
    zIndex: '2147483647',
    padding: '10px 16px',
    borderRadius: '12px',
    border: `1px solid ${borderColor}`,
    background: activeTheme.surface,
    backdropFilter: 'blur(16px)',
    color: activeTheme.text,
    fontSize: '12.5px',
    fontWeight: '600',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    boxShadow: '0 14px 32px rgba(0,0,0,0.38)',
  });
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3600);
}

function detectPlaylistItemsOnPage(): PlaylistCandidate[] {
  const seen = new Set<string>();
  const results: PlaylistCandidate[] = [];

  const pushItem = (rawHref: string | null | undefined, rawTitle: string | null | undefined) => {
    if (!rawHref) return;
    let absUrl: string;
    try {
      absUrl = new URL(rawHref, window.location.origin).toString();
    } catch {
      return;
    }
    if (seen.has(absUrl)) return;
    seen.add(absUrl);
    results.push({
      url: absUrl,
      title: (rawTitle || absUrl).replace(/\s+/g, ' ').trim(),
    });
  };

  const host = window.location.hostname;
  if (host.includes('youtube.com')) {
    const anchors = document.querySelectorAll<HTMLAnchorElement>(
      'ytd-playlist-panel-video-renderer a#wc-endpoint, ytd-playlist-video-renderer a#video-title, ytmusic-responsive-list-item-renderer a.yt-simple-endpoint[href*="watch?v="]',
    );
    for (const a of anchors) {
      const titleEl =
        a.querySelector('#video-title') ??
        a.closest('ytd-playlist-panel-video-renderer')?.querySelector('#video-title');
      pushItem(a.getAttribute('href'), titleEl?.textContent || a.textContent);
    }
  } else if (host.includes('soundcloud.com')) {
    const anchors = document.querySelectorAll<HTMLAnchorElement>(
      '.trackList__item a.trackItem__trackTitle, .systemPlaylistTrackList__item a.trackItem__trackTitle',
    );
    for (const a of anchors) {
      pushItem(a.getAttribute('href'), a.textContent);
    }
  } else if (host.includes('bandcamp.com')) {
    const anchors = document.querySelectorAll<HTMLAnchorElement>(
      '#track_table .title a[href*="/track/"]',
    );
    for (const a of anchors) {
      pushItem(a.getAttribute('href'), a.textContent);
    }
  }

  return results;
}

function openBatchModal(items: PlaylistCandidate[]): void {
  document.getElementById(MODAL_ID)?.remove();

  const overlay = document.createElement('div');
  overlay.id = MODAL_ID;
  Object.assign(overlay.style, {
    position: 'fixed',
    inset: '0',
    zIndex: '2147483647',
    background: 'rgba(0,0,0,0.68)',
    backdropFilter: 'blur(10px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  });

  const card = document.createElement('div');
  Object.assign(card.style, {
    width: '480px',
    maxWidth: 'calc(100vw - 32px)',
    maxHeight: '80vh',
    display: 'flex',
    flexDirection: 'column',
    background: activeTheme.surface,
    color: activeTheme.text,
    border: `1px solid ${activeTheme.border}`,
    borderRadius: '20px',
    padding: '22px',
    boxShadow: '0 25px 55px rgba(0,0,0,0.55)',
  });

  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <strong style="font-size:15px;">Lưu Playlist vào Sonara (${items.length} bài)</strong>
      <button id="pm2-batch-close" style="background:none;border:none;color:${activeTheme.muted};cursor:pointer;font-size:12.5px;font-weight:600;">Đóng</button>
    </div>
    <div style="display:flex;gap:8px;margin-bottom:10px;">
      <button id="pm2-select-all" style="padding:5px 11px;border-radius:8px;border:1px solid ${activeTheme.border};background:${activeTheme.elevated};color:${activeTheme.text};font-size:11.5px;font-weight:600;cursor:pointer;">Chọn tất cả</button>
      <button id="pm2-deselect-all" style="padding:5px 11px;border-radius:8px;border:1px solid ${activeTheme.border};background:${activeTheme.elevated};color:${activeTheme.text};font-size:11.5px;font-weight:600;cursor:pointer;">Bỏ chọn</button>
    </div>
    <div id="pm2-batch-list" style="overflow-y:auto;flex:1;border:1px solid ${activeTheme.border};border-radius:12px;padding:8px;margin-bottom:14px;max-height:320px;"></div>
    <div id="pm2-batch-progress" style="font-size:12px;color:${activeTheme.muted};margin-bottom:12px;">Chọn những bài hát bạn muốn thêm vào thư viện cá nhân.</div>
    <button id="pm2-batch-start" style="padding:11px 14px;border-radius:11px;border:none;background:${activeTheme.accent};color:${activeTheme.accentContrast};font-weight:700;font-size:13px;cursor:pointer;">Lưu các bài hát đã chọn</button>
  `;

  overlay.appendChild(card);
  document.body.appendChild(overlay);

  const listContainer = card.querySelector('#pm2-batch-list')!;
  items.forEach((item, idx) => {
    const row = document.createElement('label');
    Object.assign(row.style, {
      display: 'flex',
      alignItems: 'center',
      gap: '9px',
      padding: '7px 5px',
      fontSize: '12.5px',
      cursor: 'pointer',
      borderBottom: `1px solid ${activeTheme.border}`,
    });
    row.innerHTML = `<input type="checkbox" data-idx="${idx}" checked style="accent-color:${activeTheme.accent};" /> <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${item.title}</span>`;
    listContainer.appendChild(row);
  });

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });
  card.querySelector('#pm2-batch-close')?.addEventListener('click', () => overlay.remove());
  card.querySelector('#pm2-select-all')?.addEventListener('click', () => {
    for (const cb of listContainer.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
      cb.checked = true;
    }
  });
  card.querySelector('#pm2-deselect-all')?.addEventListener('click', () => {
    for (const cb of listContainer.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
      cb.checked = false;
    }
  });

  card.querySelector('#pm2-batch-start')?.addEventListener('click', async () => {
    const selected = Array.from(
      listContainer.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:checked'),
    )
      .map((cb) => items[Number(cb.dataset.idx)])
      .filter((x): x is PlaylistCandidate => Boolean(x));

    const progressEl = card.querySelector('#pm2-batch-progress')!;
    let okCount = 0;
    for (const [i, track] of selected.entries()) {
      progressEl.textContent = `Đang thêm ${i + 1}/${selected.length}: ${track.title}`;
      const resp = await new Promise<{ ok?: boolean }>((resolve) => {
        chrome.runtime.sendMessage(
          { type: 'PM2_CAPTURE_URL', url: track.url, title: track.title },
          resolve,
        );
      });
      if (resp?.ok) okCount++;
      await new Promise((r) => setTimeout(r, 350));
    }
    showToast(`Đã thêm ${okCount}/${selected.length} bài hát vào thư viện Sonara.`, 'success');
    overlay.remove();
  });
}

function buildActionButtons(mode: 'youtube' | 'soundcloud' | 'floating'): {
  wrapper: HTMLDivElement;
  mainBtn: HTMLButtonElement | null;
} {
  const wrapper = document.createElement('div');
  wrapper.id = mode === 'floating' ? FLOATING_DOCK_ID : INLINE_GROUP_ID;

  if (mode === 'floating') {
    Object.assign(wrapper.style, {
      position: 'fixed',
      right: '20px',
      bottom: '20px',
      zIndex: '2147483646',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    });
  } else {
    Object.assign(wrapper.style, {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '8px',
      marginLeft: '8px',
      flexShrink: '0',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    });
  }

  const heightPx = mode === 'youtube' ? '36px' : mode === 'soundcloud' ? '32px' : '38px';
  const radiusPx = mode === 'soundcloud' ? '16px' : '18px';
  const fontSizePx = mode === 'soundcloud' ? '12px' : '13px';

  const styleButton = (btn: HTMLButtonElement, primary = false) => {
    Object.assign(btn.style, {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '7px',
      height: heightPx,
      padding: '0 14px',
      borderRadius: radiusPx,
      border: `1px solid ${primary ? activeTheme.accent : activeTheme.border}`,
      background: primary ? activeTheme.accent : activeTheme.surface,
      backdropFilter: mode === 'floating' ? 'blur(18px)' : 'none',
      color: primary ? activeTheme.accentContrast : activeTheme.text,
      fontSize: fontSizePx,
      fontWeight: '600',
      lineHeight: '1',
      whiteSpace: 'nowrap',
      cursor: 'pointer',
      boxShadow: mode === 'floating' ? '0 10px 26px rgba(0,0,0,0.35)' : 'none',
      transition: 'transform 0.14s ease, opacity 0.14s ease, border-color 0.2s ease',
    });
    btn.addEventListener('mouseenter', () => {
      btn.style.opacity = '0.9';
    });
    btn.addEventListener('mouseleave', () => {
      btn.style.opacity = '1';
    });
  };

  if (isPlaylistOnlyPage()) {
    return { wrapper, mainBtn: null };
  }

  const mainBtn = document.createElement('button');
  mainBtn.type = 'button';
  styleButton(mainBtn, false);

  const setMainLabel = (text: string) => {
    mainBtn.innerHTML = `${SONARA_ICON_SVG}<span>${text}</span>`;
  };

  setMainLabel('Sonara...');
  wrapper.appendChild(mainBtn);

  chrome.runtime.sendMessage(
    { type: 'PM2_CHECK_DUPLICATE', url: window.location.href },
    (res: { authenticated?: boolean; exists?: boolean; theme?: string }) => {
      if (res?.theme && THEME_MAP[res.theme]) {
        activeTheme = THEME_MAP[res.theme]!;
        mainBtn.style.background = activeTheme.surface;
        mainBtn.style.color = activeTheme.text;
        mainBtn.style.borderColor = activeTheme.border;
      }
      if (res?.exists) {
        setMainLabel('Đã có trong Sonara');
        mainBtn.style.borderColor = '#10b981';
        mainBtn.style.color = '#10b981';
      } else if (res?.authenticated === false) {
        setMainLabel('Đăng nhập Sonara');
      } else {
        setMainLabel('Lưu vào Sonara');
        mainBtn.style.borderColor = activeTheme.accent;
      }
    },
  );

  mainBtn.addEventListener('click', () => {
    if (mainBtn.dataset.loading === '1') return;
    mainBtn.dataset.loading = '1';
    setMainLabel('Đang lưu...');

    chrome.runtime.sendMessage(
      {
        type: 'PM2_CAPTURE_URL',
        url: window.location.href,
        title: getCleanPageTitle(),
      },
      (resp: { ok?: boolean; error?: string; data?: { status?: string } }) => {
        delete mainBtn.dataset.loading;
        if (resp?.ok) {
          setMainLabel('Đã lưu vào Sonara');
          mainBtn.style.borderColor = '#10b981';
          mainBtn.style.color = '#10b981';
          showToast(
            resp.data?.status === 'already_ready'
              ? 'Bài hát này đã có sẵn trong thư viện Sonara.'
              : 'Đã thêm bài hát vào hàng đợi tải về Sonara.',
            'success',
          );
        } else {
          setMainLabel('Lưu vào Sonara');
          showToast(resp?.error || 'Vui lòng mở tiện ích Sonara để đăng nhập trước.', 'error');
        }
      },
    );
  });

  return { wrapper, mainBtn };
}

function attachPlaylistButtonIfAvailable(
  wrapper: HTMLDivElement,
  mode: 'youtube' | 'soundcloud' | 'floating',
  generation: number,
): void {
  const timerId = window.setTimeout(() => {
    if (generation !== mountGeneration || !wrapper.isConnected) return;
    const playlistItems = detectPlaylistItemsOnPage();
    if (playlistItems.length <= 1) return;
    if (wrapper.querySelector('[data-sonara-batch="1"]')) return;

    const batchBtn = document.createElement('button');
    batchBtn.type = 'button';
    batchBtn.dataset.sonaraBatch = '1';
    const heightPx = mode === 'youtube' ? '36px' : mode === 'soundcloud' ? '32px' : '38px';
    const radiusPx = mode === 'soundcloud' ? '16px' : '18px';
    Object.assign(batchBtn.style, {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      height: heightPx,
      padding: '0 14px',
      borderRadius: radiusPx,
      border: `1px solid ${activeTheme.accent}`,
      background: activeTheme.accent,
      color: activeTheme.accentContrast,
      fontSize: mode === 'soundcloud' ? '12px' : '13px',
      fontWeight: '700',
      lineHeight: '1',
      whiteSpace: 'nowrap',
      cursor: 'pointer',
      boxShadow: mode === 'floating' ? '0 10px 26px rgba(0,0,0,0.35)' : 'none',
    });
    batchBtn.textContent = `Lưu Playlist (${playlistItems.length})`;
    batchBtn.addEventListener('click', () => openBatchModal(playlistItems));
    wrapper.appendChild(batchBtn);
  }, 1100);
  mountTimerIds.push(timerId);
}

function mountSonaraActions(): void {
  mountGeneration += 1;
  const gen = mountGeneration;
  clearScheduledTimers();
  removeInjectedUI();

  if (!isEligiblePage()) {
    return;
  }

  const host = window.location.hostname;
  const path = window.location.pathname;
  const prefersInline =
    (host.includes('youtube.com') && host !== 'music.youtube.com' && path.startsWith('/watch')) ||
    host.includes('soundcloud.com');

  const mountFloating = () => {
    if (gen !== mountGeneration || document.getElementById(INLINE_GROUP_ID)) return;
    removeInjectedUI();
    const { wrapper } = buildActionButtons('floating');
    document.body.appendChild(wrapper);
    attachPlaylistButtonIfAvailable(wrapper, 'floating', gen);
  };

  if (!prefersInline) {
    mountFloating();
    return;
  }

  // Try injecting inline into YouTube / SoundCloud native action bar as Polymer/React DOM hydrates
  let attempts = 0;
  const maxAttempts = 16;

  const tryInline = () => {
    if (gen !== mountGeneration) return;
    const target = findInlineActionContainer();
    if (target) {
      removeInjectedUI();
      const { wrapper } = buildActionButtons(target.platform);
      target.element.appendChild(wrapper);
      attachPlaylistButtonIfAvailable(wrapper, target.platform, gen);
      return;
    }

    attempts += 1;
    if (attempts < maxAttempts) {
      const id = window.setTimeout(tryInline, 350);
      mountTimerIds.push(id);
    } else {
      // Fallback to floating pill only if platform changed DOM selectors completely
      mountFloating();
    }
  };

  tryInline();
}

if (typeof document !== 'undefined') {
  let currentHref = window.location.href;
  mountSonaraActions();

  window.addEventListener('yt-navigate-finish', () => {
    currentHref = window.location.href;
    mountSonaraActions();
  });

  window.addEventListener('popstate', () => {
    if (window.location.href !== currentHref) {
      currentHref = window.location.href;
      mountSonaraActions();
    }
  });

  setInterval(() => {
    if (window.location.href !== currentHref) {
      currentHref = window.location.href;
      mountSonaraActions();
    }
  }, 1200);
}
