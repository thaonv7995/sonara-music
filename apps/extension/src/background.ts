import { normalizeExternalSourceUrl } from '@music/audio-core';
import {
  type ExtensionThemeId,
  type StoredExtensionSession,
  appendCaptureHistory,
  clearCaptureHistory,
  computeCaptureStats,
  getApiBaseUrl,
  getCaptureHistory,
  getExtensionTheme,
  getStoredSession,
  setApiBaseUrl,
  setExtensionTheme,
  setStoredSession,
} from './storage.js';

export function isSupportedMusicPage(rawUrl: string): boolean {
  const info = normalizeExternalSourceUrl(rawUrl);
  return info.provider !== 'external';
}

async function refreshSessionIfNeeded(force = false): Promise<StoredExtensionSession | null> {
  const session = await getStoredSession();
  if (!session) return null;

  if (!force && session.expiresAtMs - Date.now() > 120_000) {
    return session;
  }

  const apiBase = await getApiBaseUrl();
  const res = await fetch(`${apiBase}/api/v2/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: session.refreshToken }),
  });

  if (!res.ok) {
    await setStoredSession(null);
    return null;
  }

  const data = (await res.json()) as {
    accessToken: string;
    refreshToken: string;
    expiresInSec: number;
    user: StoredExtensionSession['user'];
  };
  const updated: StoredExtensionSession = {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    expiresAtMs: Date.now() + data.expiresInSec * 1000,
    user: data.user,
  };
  await setStoredSession(updated);
  return updated;
}

async function authenticatedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const apiBase = await getApiBaseUrl();
  let session = await refreshSessionIfNeeded(false);
  if (!session) {
    throw new Error('Vui lòng đăng nhập vào tiện ích Personal Music trước.');
  }

  const send = (accessToken: string) => {
    const headers = new Headers(init.headers);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    headers.set('Authorization', `Bearer ${accessToken}`);
    return fetch(`${apiBase}${path}`, { ...init, headers });
  };

  let res = await send(session.accessToken);
  if (res.status === 401) {
    session = await refreshSessionIfNeeded(true);
    if (!session) {
      throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    }
    res = await send(session.accessToken);
  }
  return res;
}

async function captureSingleUrl(params: {
  url: string;
  title?: string;
  targetPlaylistId?: number;
}) {
  const normalized = normalizeExternalSourceUrl(params.url);
  const res = await authenticatedFetch('/api/v2/ingest/link', {
    method: 'POST',
    body: JSON.stringify({
      url: normalized.normalizedUrl,
      title: params.title,
      targetPlaylistId: params.targetPlaylistId,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error((data as { message?: string }).message ?? `HTTP ${res.status}`);
  }

  const typed = data as {
    trackId: number;
    status: 'queued' | 'already_ready' | 'deduplicated';
    provider?: string;
  };
  await appendCaptureHistory({
    id: `${typed.trackId}-${Date.now()}`,
    trackId: typed.trackId,
    title: params.title || normalized.normalizedUrl,
    url: normalized.normalizedUrl,
    provider: typed.provider ?? normalized.provider,
    status: typed.status,
    capturedAtMs: Date.now(),
  });
  return typed;
}

if (typeof chrome !== 'undefined' && chrome.runtime?.id) {
  chrome.runtime.onInstalled.addListener(() => {
    chrome.alarms.create('pm2-token-refresh', { periodInMinutes: 5 });
    chrome.contextMenus.create({
      id: 'pm2-context-capture',
      title: 'Lưu vào thư viện Personal Music',
      contexts: ['page', 'link'],
      documentUrlPatterns: [
        'https://*.youtube.com/*',
        'https://soundcloud.com/*',
        'https://*.bandcamp.com/*',
      ],
    });
  });

  chrome.alarms.onAlarm.addListener((alarm: { name: string }) => {
    if (alarm.name === 'pm2-token-refresh') {
      void refreshSessionIfNeeded(false);
    }
  });

  chrome.contextMenus.onClicked.addListener((info: any, tab: any) => {
    if (info.menuItemId !== 'pm2-context-capture') return;
    const targetUrl = info.linkUrl || info.pageUrl || tab?.url;
    if (!targetUrl) return;
    void captureSingleUrl({ url: targetUrl, title: tab?.title }).catch(() => {});
  });

  chrome.commands.onCommand.addListener(async (command: string) => {
    if (command !== 'capture-current-track') return;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url || !isSupportedMusicPage(tab.url)) return;
    try {
      await captureSingleUrl({ url: tab.url, title: tab.title });
      chrome.action.setBadgeText({ text: '✓', tabId: tab.id });
      chrome.action.setBadgeBackgroundColor({ color: '#10b981', tabId: tab.id });
    } catch {
      chrome.action.setBadgeText({ text: '!', tabId: tab.id });
      chrome.action.setBadgeBackgroundColor({ color: '#ef4444', tabId: tab.id });
    }
  });

  chrome.runtime.onMessage.addListener(
    (msg: any, _sender: unknown, sendResponse: (res: unknown) => void) => {
      void (async () => {
        try {
          switch (msg?.type) {
            case 'PM2_LOGIN': {
              if (msg.apiBase) await setApiBaseUrl(String(msg.apiBase));
              const apiBase = await getApiBaseUrl();
              const res = await fetch(`${apiBase}/api/v2/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  emailOrUsername: msg.emailOrUsername,
                  password: msg.password,
                  deviceName: 'Tiện ích trình duyệt',
                  clientPlatform: 'extension',
                }),
              });
              const data = await res.json();
              if (!res.ok) {
                throw new Error(data.message ?? 'Sai tài khoản hoặc mật khẩu');
              }
              const session: StoredExtensionSession = {
                accessToken: data.accessToken,
                refreshToken: data.refreshToken,
                expiresAtMs: Date.now() + Number(data.expiresInSec ?? 900) * 1000,
                user: data.user,
              };
              await setStoredSession(session);
              sendResponse({ ok: true, session });
              return;
            }

            case 'PM2_LOGOUT': {
              await setStoredSession(null);
              sendResponse({ ok: true });
              return;
            }

            case 'PM2_SET_THEME': {
              await setExtensionTheme(msg.theme as ExtensionThemeId);
              sendResponse({ ok: true });
              return;
            }

            case 'PM2_SET_API_BASE': {
              if (msg.apiBase) await setApiBaseUrl(String(msg.apiBase));
              sendResponse({ ok: true });
              return;
            }

            case 'PM2_GET_STATE': {
              const [apiBase, theme, session, history] = await Promise.all([
                getApiBaseUrl(),
                getExtensionTheme(),
                refreshSessionIfNeeded(false),
                getCaptureHistory(),
              ]);
              let playlists: Array<{ id: number; title: string }> = [];
              if (session) {
                const plRes = await authenticatedFetch('/api/v2/playlists').catch(() => null);
                if (plRes?.ok) {
                  const plJson = (await plRes.json()) as {
                    items?: Array<{ id: number; title: string }>;
                  };
                  playlists = plJson.items ?? [];
                }
              }
              sendResponse({
                ok: true,
                apiBase,
                theme,
                session,
                playlists,
                history: history.slice(0, 50),
                stats: computeCaptureStats(history),
              });
              return;
            }

            case 'PM2_CLEAR_HISTORY': {
              await clearCaptureHistory();
              sendResponse({ ok: true });
              return;
            }

            case 'PM2_CHECK_DUPLICATE': {
              const [session, theme] = await Promise.all([getStoredSession(), getExtensionTheme()]);
              if (!session) {
                sendResponse({ ok: true, authenticated: false, exists: false, theme });
                return;
              }
              const res = await authenticatedFetch(
                `/api/v2/tracks/lookup?url=${encodeURIComponent(String(msg.url))}`,
              );
              const data = (await res.json()) as { exists?: boolean; track?: unknown };
              sendResponse({
                ok: res.ok,
                authenticated: true,
                exists: Boolean(data.exists),
                track: data.track ?? null,
                theme,
              });
              return;
            }

            case 'PM2_CAPTURE_URL': {
              const data = await captureSingleUrl({
                url: String(msg.url),
                title: msg.title ? String(msg.title) : undefined,
                targetPlaylistId: msg.targetPlaylistId ? Number(msg.targetPlaylistId) : undefined,
              });
              sendResponse({ ok: true, data });
              return;
            }

            default:
              sendResponse({ ok: false, error: 'Thao tác không hợp lệ' });
          }
        } catch (err) {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : 'Đã xảy ra lỗi không mong muốn',
          });
        }
      })();
      return true;
    },
  );
}
