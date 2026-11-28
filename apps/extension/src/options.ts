import { getApiBaseUrl, setApiBaseUrl } from './storage.js';

async function initOptions() {
  const input = document.getElementById('optApiBase') as HTMLInputElement | null;
  const btn = document.getElementById('saveOptBtn');
  const status = document.getElementById('optStatus');
  if (!input || !btn || !status) return;

  input.value = await getApiBaseUrl();
  btn.addEventListener('click', async () => {
    await setApiBaseUrl(input.value);
    status.textContent = '✓ Đã lưu địa chỉ máy chủ thành công.';
  });
}

void initOptions();
