import {
  type ExtensionThemeId,
  getApiBaseUrl,
  getExtensionTheme,
  setApiBaseUrl,
  setExtensionTheme,
} from './storage.js';

async function initOptions() {
  const input = document.getElementById('optApiBase') as HTMLInputElement | null;
  const themeSelect = document.getElementById('optTheme') as HTMLSelectElement | null;
  const btn = document.getElementById('saveOptBtn');
  const status = document.getElementById('optStatus');
  if (!input || !themeSelect || !btn || !status) return;

  const [apiBase, currentTheme] = await Promise.all([getApiBaseUrl(), getExtensionTheme()]);
  input.value = apiBase;
  themeSelect.value = currentTheme;
  document.documentElement.dataset.theme = currentTheme;

  themeSelect.addEventListener('change', () => {
    document.documentElement.dataset.theme = themeSelect.value;
  });

  btn.addEventListener('click', async () => {
    await Promise.all([
      setApiBaseUrl(input.value),
      setExtensionTheme(themeSelect.value as ExtensionThemeId),
    ]);
    status.textContent = 'Đã lưu cài đặt thành công.';
  });
}

void initOptions();
