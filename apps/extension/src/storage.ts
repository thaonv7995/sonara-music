export type ExtensionThemeId = 'obsidian' | 'emerald' | 'midnight' | 'vinyl' | 'daylight';

export interface StoredExtensionSession {
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
  user: {
    id: number;
    username: string;
    email: string;
    displayName: string | null;
  };
}

export interface CaptureHistoryEntry {
  id: string;
  trackId: number;
  title: string;
  url: string;
  provider: string;
  status: 'queued' | 'already_ready' | 'deduplicated';
  capturedAtMs: number;
}

export interface CaptureStatsSummary {
  total: number;
  last24h: number;
  last7d: number;
  last30d: number;
  duplicates: number;
}

const DEFAULT_API_BASE = 'http://localhost:22795';
const VALID_THEMES: readonly ExtensionThemeId[] = [
  'obsidian',
  'emerald',
  'midnight',
  'vinyl',
  'daylight',
];

export async function getApiBaseUrl(): Promise<string> {
  const raw = await chrome.storage.local.get(['pm2_api_base']);
  return String(raw.pm2_api_base || DEFAULT_API_BASE).replace(/\/+$/, '');
}

export async function setApiBaseUrl(url: string): Promise<void> {
  await chrome.storage.local.set({ pm2_api_base: url.trim().replace(/\/+$/, '') });
}

export async function getExtensionTheme(): Promise<ExtensionThemeId> {
  const raw = await chrome.storage.local.get(['pm2_theme']);
  const candidate = String(raw.pm2_theme || 'obsidian') as ExtensionThemeId;
  return VALID_THEMES.includes(candidate) ? candidate : 'obsidian';
}

export async function setExtensionTheme(theme: ExtensionThemeId): Promise<void> {
  await chrome.storage.local.set({ pm2_theme: theme });
}

export async function getStoredSession(): Promise<StoredExtensionSession | null> {
  const raw = await chrome.storage.local.get(['pm2_session']);
  return (raw.pm2_session as StoredExtensionSession | undefined) ?? null;
}

export async function setStoredSession(session: StoredExtensionSession | null): Promise<void> {
  if (!session) {
    await chrome.storage.local.remove(['pm2_session']);
  } else {
    await chrome.storage.local.set({ pm2_session: session });
  }
}

export async function getCaptureHistory(): Promise<CaptureHistoryEntry[]> {
  const raw = await chrome.storage.local.get(['pm2_history']);
  return Array.isArray(raw.pm2_history) ? (raw.pm2_history as CaptureHistoryEntry[]) : [];
}

export async function appendCaptureHistory(entry: CaptureHistoryEntry): Promise<void> {
  const current = await getCaptureHistory();
  const updated = [entry, ...current.filter((item) => item.url !== entry.url)].slice(0, 100);
  await chrome.storage.local.set({ pm2_history: updated });
}

export async function clearCaptureHistory(): Promise<void> {
  await chrome.storage.local.set({ pm2_history: [] });
}

export function computeCaptureStats(
  entries: readonly CaptureHistoryEntry[],
  nowMs = Date.now(),
): CaptureStatsSummary {
  const day = 86_400_000;
  return {
    total: entries.length,
    last24h: entries.filter((e) => nowMs - e.capturedAtMs <= day).length,
    last7d: entries.filter((e) => nowMs - e.capturedAtMs <= 7 * day).length,
    last30d: entries.filter((e) => nowMs - e.capturedAtMs <= 30 * day).length,
    duplicates: entries.filter((e) => e.status === 'already_ready').length,
  };
}
