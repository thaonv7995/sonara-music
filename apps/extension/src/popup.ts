export {};

function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`;
  return `${Math.floor(diffSec / 86400)} ngày trước`;
}

async function renderPopup(): Promise<void> {
  const state = await new Promise<any>((resolve) =>
    chrome.runtime.sendMessage({ type: 'PM2_GET_STATE' }, resolve),
  );

  const authPane = document.getElementById('authPane')!;
  const mainShell = document.getElementById('mainShell')!;
  const loginApiBase = document.getElementById('loginApiBase') as HTMLInputElement;

  loginApiBase.value = state?.apiBase || 'https://api-be-music.thaonv.site';

  if (!state?.session) {
    authPane.classList.remove('hidden');
    mainShell.classList.add('hidden');
    return;
  }

  authPane.classList.add('hidden');
  mainShell.classList.remove('hidden');

  document.getElementById('profileName')!.textContent =
    state.session.user.displayName || `@${state.session.user.username}`;
  document.getElementById('profileSub')!.textContent = state.session.user.email;

  const select = document.getElementById('playlistSelect') as HTMLSelectElement;
  select.innerHTML = '<option value="">— Chỉ lưu vào Kho nhạc chính —</option>';
  for (const pl of state.playlists ?? []) {
    const opt = document.createElement('option');
    opt.value = String(pl.id);
    opt.textContent = pl.title;
    select.appendChild(opt);
  }

  // History list
  const historyList = document.getElementById('historyList')!;
  historyList.innerHTML = '';
  const history = state.history ?? [];
  if (history.length === 0) {
    historyList.innerHTML =
      '<div style="color:#71717a;text-align:center;padding:24px 0;font-size:12px;">Chưa có bài hát nào được thu nạp.</div>';
  } else {
    for (const item of history) {
      const row = document.createElement('div');
      row.className = 'history-item';
      row.innerHTML = `
        <div style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${item.title}</div>
        <div style="color:#a1a1aa;margin-top:3px;display:flex;justify-content:space-between;">
          <span>${item.provider} • ${item.status}</span>
          <span>${formatRelativeTime(item.capturedAtMs)}</span>
        </div>
      `;
      historyList.appendChild(row);
    }
  }

  // Stats
  document.getElementById('stat24h')!.textContent = String(state.stats?.last24h ?? 0);
  document.getElementById('stat7d')!.textContent = String(state.stats?.last7d ?? 0);
  document.getElementById('statTotal')!.textContent = String(state.stats?.total ?? 0);
  document.getElementById('statDup')!.textContent = String(state.stats?.duplicates ?? 0);
}

function wireEvents(): void {
  document.getElementById('openOptionsBtn')?.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  // Tab switching
  for (const btn of document.querySelectorAll<HTMLButtonElement>('.tab')) {
    btn.addEventListener('click', () => {
      for (const b of document.querySelectorAll('.tab')) b.classList.remove('active');
      btn.classList.add('active');
      const target = btn.dataset.tab;
      for (const id of ['overview', 'history', 'stats']) {
        document.getElementById(`tab-${id}`)?.classList.toggle('hidden', id !== target);
      }
    });
  }

  // Login submit
  document.getElementById('loginSubmitBtn')?.addEventListener('click', () => {
    const apiBase = (document.getElementById('loginApiBase') as HTMLInputElement).value.trim();
    const emailOrUsername = (document.getElementById('loginUser') as HTMLInputElement).value.trim();
    const password = (document.getElementById('loginPass') as HTMLInputElement).value;
    const errEl = document.getElementById('authError')!;
    errEl.textContent = 'Đang xác thực...';

    chrome.runtime.sendMessage(
      { type: 'PM2_LOGIN', apiBase, emailOrUsername, password },
      (res: { ok?: boolean; error?: string }) => {
        if (res?.ok) {
          errEl.textContent = '';
          void renderPopup();
        } else {
          errEl.textContent = res?.error ?? 'Không thể đăng nhập';
        }
      },
    );
  });

  document.getElementById('logoutBtn')?.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'PM2_LOGOUT' }, () => void renderPopup());
  });

  document.getElementById('clearHistoryBtn')?.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'PM2_CLEAR_HISTORY' }, () => void renderPopup());
  });

  document.getElementById('captureNowBtn')?.addEventListener('click', async () => {
    const feedback = document.getElementById('feedback')!;
    const select = document.getElementById('playlistSelect') as HTMLSelectElement;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url) return;

    feedback.textContent = 'Đang gửi tới hàng đợi ingest-fast...';
    chrome.runtime.sendMessage(
      {
        type: 'PM2_CAPTURE_URL',
        url: tab.url,
        title: tab.title,
        targetPlaylistId: select.value ? Number(select.value) : undefined,
      },
      (res: { ok?: boolean; error?: string; data?: { status?: string } }) => {
        feedback.textContent = res?.ok
          ? `✓ Thành công (${res.data?.status ?? 'queued'})`
          : `Lỗi: ${res?.error ?? 'Không hỗ trợ trang này'}`;
        void renderPopup();
      },
    );
  });
}

wireEvents();
void renderPopup();
