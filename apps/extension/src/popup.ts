export {};

async function initPopup(): Promise<void> {
  const apiInput = document.getElementById('apiBase') as HTMLInputElement | null;
  const tokenInput = document.getElementById('accessToken') as HTMLInputElement | null;
  const playlistSelect = document.getElementById('playlistSelect') as HTMLSelectElement | null;
  const captureBtn = document.getElementById('captureBtn') as HTMLButtonElement | null;
  const statusEl = document.getElementById('status');

  if (!apiInput || !tokenInput || !captureBtn || !statusEl || typeof chrome === 'undefined') return;

  const saved = await chrome.storage.local.get(['apiBase', 'accessToken']);
  apiInput.value = saved.apiBase || 'http://localhost:8088';
  tokenInput.value = saved.accessToken || '';

  if (tokenInput.value && playlistSelect) {
    fetch(`${apiInput.value.replace(/\/+$/, '')}/api/v2/playlists`, {
      headers: { Authorization: `Bearer ${tokenInput.value}` },
    })
      .then((r) => r.json())
      .then((data: { items?: Array<{ id: number; title: string }> }) => {
        for (const p of data.items ?? []) {
          const opt = document.createElement('option');
          opt.value = String(p.id);
          opt.textContent = p.title;
          playlistSelect.appendChild(opt);
        }
      })
      .catch(() => {});
  }

  captureBtn.addEventListener('click', async () => {
    await chrome.storage.local.set({
      apiBase: apiInput.value.trim(),
      accessToken: tokenInput.value.trim(),
    });
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url) return;

    statusEl.textContent = 'Đang gửi link về hàng đợi ingest-fast...';
    chrome.runtime.sendMessage(
      {
        type: 'PM2_CAPTURE_URL',
        url: tab.url,
        title: tab.title,
        targetPlaylistId: playlistSelect?.value ? Number(playlistSelect.value) : undefined,
      },
      (resp: { ok?: boolean; error?: string }) => {
        statusEl.textContent = resp?.ok
          ? '✓ Đã xếp hàng xử lý Apple CMAF HLS!'
          : `Lỗi: ${resp?.error ?? 'Kiểm tra lại Access Token'}`;
      },
    );
  });
}

void initPopup();
