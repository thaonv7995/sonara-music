export {};

function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return 'Vừa xong';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`;
  return `${Math.floor(diffSec / 86400)} ngày trước`;
}

function formatStatusLabel(status: string): string {
  switch (status) {
    case 'already_ready':
    case 'deduplicated':
      return 'Đã có sẵn';
    default:
      return 'Đang tải về';
  }
}

function applyPopupTheme(themeId: string): void {
  document.documentElement.dataset.theme = themeId;
  for (const chip of document.querySelectorAll<HTMLButtonElement>('.theme-chip')) {
    chip.classList.toggle('active', chip.dataset.themeId === themeId);
  }
}

async function renderPopup(): Promise<void> {
  const state = await new Promise<any>((resolve) =>
    chrome.runtime.sendMessage({ type: 'PM2_GET_STATE' }, resolve),
  );

  applyPopupTheme(state?.theme || 'obsidian');

  const authPane = document.getElementById('authPane')!;
  const mainShell = document.getElementById('mainShell')!;
  const loginApiBase = document.getElementById('loginApiBase') as HTMLInputElement;
  const settingsApiBase = document.getElementById('settingsApiBase') as HTMLInputElement;

  const currentApiBase = state?.apiBase || 'http://localhost:22795';
  loginApiBase.value = currentApiBase;
  settingsApiBase.value = currentApiBase;

  if (!state?.session) {
    authPane.classList.remove('hidden');
    mainShell.classList.add('hidden');
    return;
  }

  authPane.classList.add('hidden');
  mainShell.classList.remove('hidden');

  const displayName = state.session.user.displayName || `@${state.session.user.username}`;
  document.getElementById('profileName')!.textContent = displayName;
  document.getElementById('profileSub')!.textContent = state.session.user.email;
  document.getElementById('profileAvatar')!.textContent = displayName
    .replace(/^@/, '')
    .slice(0, 1)
    .toUpperCase();

  const select = document.getElementById('playlistSelect') as HTMLSelectElement;
  select.innerHTML = '<option value="">— Chỉ lưu vào Thư viện chung —</option>';
  for (const pl of state.playlists ?? []) {
    const opt = document.createElement('option');
    opt.value = String(pl.id);
    opt.textContent = pl.title;
    select.appendChild(opt);
  }

  const historyList = document.getElementById('historyList')!;
  historyList.innerHTML = '';
  const history = state.history ?? [];
  if (history.length === 0) {
    historyList.innerHTML =
      '<div style="color:var(--text-muted);text-align:center;padding:28px 0;font-size:12px;">Chưa có bài hát nào được lưu gần đây.</div>';
  } else {
    for (const item of history) {
      const row = document.createElement('div');
      row.className = 'history-item';
      row.innerHTML = `
        <div style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${item.title}</div>
        <div style="color:var(--text-secondary);margin-top:4px;display:flex;justify-content:space-between;font-size:10.5px;">
          <span>${item.provider} · ${formatStatusLabel(item.status)}</span>
          <span>${formatRelativeTime(item.capturedAtMs)}</span>
        </div>
      `;
      historyList.appendChild(row);
    }
  }

  document.getElementById('stat24h')!.textContent = String(state.stats?.last24h ?? 0);
  document.getElementById('stat7d')!.textContent = String(state.stats?.last7d ?? 0);
  document.getElementById('statTotal')!.textContent = String(state.stats?.total ?? 0);
  document.getElementById('statDup')!.textContent = String(state.stats?.duplicates ?? 0);
}

function wireEvents(): void {
  for (const chip of document.querySelectorAll<HTMLButtonElement>('.theme-chip')) {
    chip.addEventListener('click', () => {
      const theme = chip.dataset.themeId || 'obsidian';
      applyPopupTheme(theme);
      chrome.runtime.sendMessage({ type: 'PM2_SET_THEME', theme });
    });
  }

  for (const btn of document.querySelectorAll<HTMLButtonElement>('.tab')) {
    btn.addEventListener('click', () => {
      for (const b of document.querySelectorAll('.tab')) b.classList.remove('active');
      btn.classList.add('active');
      const target = btn.dataset.tab;
      for (const id of ['overview', 'history', 'stats', 'settings']) {
        document.getElementById(`tab-${id}`)?.classList.toggle('hidden', id !== target);
      }
    });
  }

  document.getElementById('loginSubmitBtn')?.addEventListener('click', () => {
    const apiBase = (document.getElementById('loginApiBase') as HTMLInputElement).value.trim();
    const emailOrUsername = (document.getElementById('loginUser') as HTMLInputElement).value.trim();
    const password = (document.getElementById('loginPass') as HTMLInputElement).value;
    const errEl = document.getElementById('authError')!;
    errEl.textContent = 'Đang đăng nhập...';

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

  document.getElementById('saveServerBtn')?.addEventListener('click', () => {
    const apiBase = (document.getElementById('settingsApiBase') as HTMLInputElement).value.trim();
    const fb = document.getElementById('settingsFeedback')!;
    if (!apiBase) return;
    chrome.runtime.sendMessage({ type: 'PM2_SET_API_BASE', apiBase }, () => {
      fb.textContent = 'Đã lưu địa chỉ máy chủ.';
    });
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

    feedback.textContent = 'Đang thêm bài hát vào thư viện...';
    chrome.runtime.sendMessage(
      {
        type: 'PM2_CAPTURE_URL',
        url: tab.url,
        title: tab.title,
        targetPlaylistId: select.value ? Number(select.value) : undefined,
      },
      (res: { ok?: boolean; error?: string; data?: { status?: string } }) => {
        feedback.textContent = res?.ok
          ? res.data?.status === 'already_ready'
            ? 'Bài hát này đã có sẵn trong thư viện.'
            : 'Đã thêm vào hàng đợi tải về thư viện.'
          : (res?.error ?? 'Trang hiện tại chưa được hỗ trợ.');
        void renderPopup();
      },
    );
  });
}

wireEvents();
void renderPopup();
