export {};

interface PlaylistCandidate {
  url: string;
  title: string;
}

const BAR_ID = 'pm2-floating-dock';
const MODAL_ID = 'pm2-batch-playlist-modal';
const TOAST_ID = 'pm2-toast-banner';

function showToast(message: string, tone: 'success' | 'error' | 'info' = 'info'): void {
  document.getElementById(TOAST_ID)?.remove();
  const toast = document.createElement('div');
  toast.id = TOAST_ID;
  toast.textContent = message;
  const border =
    tone === 'success' ? '#10b981' : tone === 'error' ? '#ef4444' : 'rgba(244,63,94,0.65)';
  Object.assign(toast.style, {
    position: 'fixed',
    right: '20px',
    bottom: '74px',
    zIndex: '2147483647',
    padding: '10px 16px',
    borderRadius: '12px',
    border: `1px solid ${border}`,
    background: 'rgba(9, 9, 11, 0.94)',
    color: '#fafafa',
    fontSize: '12px',
    fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
    boxShadow: '0 14px 30px rgba(0,0,0,0.5)',
  });
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

/**
 * Extracts playlist/set items on YouTube, YouTube Music, SoundCloud Sets, and Bandcamp Albums.
 */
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
    background: 'rgba(0,0,0,0.72)',
    backdropFilter: 'blur(8px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
  });

  const card = document.createElement('div');
  Object.assign(card.style, {
    width: '480px',
    maxHeight: '80vh',
    display: 'flex',
    flexDirection: 'column',
    background: '#09090b',
    color: '#f4f4f5',
    border: '1px solid rgba(255,255,255,0.14)',
    borderRadius: '20px',
    padding: '20px',
    boxShadow: '0 25px 50px rgba(0,0,0,0.65)',
  });

  card.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
      <strong style="font-size:15px;">Gom trọn Playlist (${items.length} bài)</strong>
      <button id="pm2-batch-close" style="background:none;border:none;color:#a1a1aa;cursor:pointer;font-size:13px;">Đóng ✕</button>
    </div>
    <div style="display:flex;gap:8px;margin-bottom:10px;">
      <button id="pm2-select-all" style="padding:5px 10px;border-radius:8px;border:1px solid #27272a;background:#18181b;color:#e4e4e7;font-size:11px;cursor:pointer;">Chọn tất cả</button>
      <button id="pm2-deselect-all" style="padding:5px 10px;border-radius:8px;border:1px solid #27272a;background:#18181b;color:#e4e4e7;font-size:11px;cursor:pointer;">Bỏ chọn</button>
    </div>
    <div id="pm2-batch-list" style="overflow-y:auto;flex:1;border:1px solid #27272a;border-radius:12px;padding:8px;margin-bottom:14px;max-height:320px;"></div>
    <div id="pm2-batch-progress" style="font-size:12px;color:#a1a1aa;margin-bottom:10px;">Sẵn sàng đẩy vào hàng đợi ingest-fast (giãn cách 400ms an toàn)</div>
    <button id="pm2-batch-start" style="padding:10px 14px;border-radius:10px;border:none;background:#f43f5e;color:#fff;font-weight:600;font-size:13px;cursor:pointer;">Lưu các bài đã chọn</button>
  `;

  overlay.appendChild(card);
  document.body.appendChild(overlay);

  const listContainer = card.querySelector('#pm2-batch-list')!;
  items.forEach((item, idx) => {
    const row = document.createElement('label');
    Object.assign(row.style, {
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      padding: '6px 4px',
      fontSize: '12px',
      cursor: 'pointer',
      borderBottom: '1px solid rgba(255,255,255,0.05)',
    });
    row.innerHTML = `<input type="checkbox" data-idx="${idx}" checked /> <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${item.title}</span>`;
    listContainer.appendChild(row);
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
      progressEl.textContent = `Đang xếp hàng ${i + 1}/${selected.length}: ${track.title}`;
      const resp = await new Promise<{ ok?: boolean }>((resolve) => {
        chrome.runtime.sendMessage(
          { type: 'PM2_CAPTURE_URL', url: track.url, title: track.title },
          resolve,
        );
      });
      if (resp?.ok) okCount++;
      await new Promise((r) => setTimeout(r, 400));
    }
    showToast(
      `Hoàn tất lưu ${okCount}/${selected.length} bài hát vào Personal Music v2!`,
      'success',
    );
    overlay.remove();
  });
}

function mountOrRefreshDock(): void {
  document.getElementById(BAR_ID)?.remove();

  const dock = document.createElement('div');
  dock.id = BAR_ID;
  Object.assign(dock.style, {
    position: 'fixed',
    right: '20px',
    bottom: '20px',
    zIndex: '2147483646',
    display: 'flex',
    gap: '8px',
    fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
  });

  const mainBtn = document.createElement('button');
  mainBtn.textContent = 'Đang kiểm tra kho...';
  const pillStyle: Partial<CSSStyleDeclaration> = {
    padding: '9px 15px',
    borderRadius: '9999px',
    border: '1px solid rgba(255,255,255,0.16)',
    background: 'rgba(15, 15, 18, 0.92)',
    backdropFilter: 'blur(16px)',
    color: '#ffffff',
    fontSize: '12px',
    fontWeight: '600',
    cursor: 'pointer',
    boxShadow: '0 10px 25px rgba(0,0,0,0.45)',
  };
  Object.assign(mainBtn.style, pillStyle);
  dock.appendChild(mainBtn);

  // Check smart duplicate status via background service worker
  chrome.runtime.sendMessage(
    { type: 'PM2_CHECK_DUPLICATE', url: window.location.href },
    (res: { authenticated?: boolean; exists?: boolean }) => {
      if (res?.exists) {
        mainBtn.textContent = '✓ Đã có trong Personal Music';
        mainBtn.style.borderColor = 'rgba(16, 185, 129, 0.6)';
        mainBtn.style.color = '#6ee7b7';
      } else if (res?.authenticated === false) {
        mainBtn.textContent = '🔑 Đăng nhập Personal Music';
      } else {
        mainBtn.textContent = '+ Lưu vào Personal Music';
        mainBtn.style.borderColor = 'rgba(244, 63, 94, 0.6)';
      }
    },
  );

  mainBtn.addEventListener('click', () => {
    mainBtn.textContent = 'Đang gửi...';
    chrome.runtime.sendMessage(
      { type: 'PM2_CAPTURE_URL', url: window.location.href, title: document.title },
      (resp: { ok?: boolean; error?: string; data?: { status?: string } }) => {
        if (resp?.ok) {
          mainBtn.textContent = '✓ Đã xếp hàng CMAF';
          mainBtn.style.borderColor = 'rgba(16, 185, 129, 0.6)';
          showToast(
            resp.data?.status === 'already_ready'
              ? 'Bài hát đã có sẵn trong kho của bạn!'
              : 'Đã đẩy vào hàng đợi xử lý Apple CMAF HLS!',
            'success',
          );
        } else {
          mainBtn.textContent = '+ Lưu vào Personal Music';
          showToast(resp?.error || 'Vui lòng mở tiện ích để đăng nhập trước', 'error');
        }
      },
    );
  });

  // Delay slightly to allow YouTube/SoundCloud playlist DOM to hydrate
  setTimeout(() => {
    const playlistItems = detectPlaylistItemsOnPage();
    if (playlistItems.length > 1) {
      const batchBtn = document.createElement('button');
      Object.assign(batchBtn.style, pillStyle);
      batchBtn.style.background = 'rgba(244, 63, 94, 0.92)';
      batchBtn.textContent = `📋 Lưu Playlist (${playlistItems.length})`;
      batchBtn.addEventListener('click', () => openBatchModal(playlistItems));
      dock.prepend(batchBtn);
    }
  }, 1200);

  document.body.appendChild(dock);
}

if (typeof document !== 'undefined') {
  let currentHref = window.location.href;
  mountOrRefreshDock();

  window.addEventListener('yt-navigate-finish', () => {
    currentHref = window.location.href;
    mountOrRefreshDock();
  });

  setInterval(() => {
    if (window.location.href !== currentHref) {
      currentHref = window.location.href;
      mountOrRefreshDock();
    }
  }, 1500);
}
