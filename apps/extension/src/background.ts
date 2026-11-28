import { normalizeExternalSourceUrl } from '@music/audio-core';

export interface ExtensionCaptureMessage {
  type: 'PM2_CAPTURE_URL';
  url: string;
  title?: string;
  targetPlaylistId?: number;
}

export function isSupportedMusicPage(rawUrl: string): boolean {
  const info = normalizeExternalSourceUrl(rawUrl);
  return info.provider !== 'external';
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener(
    (msg: ExtensionCaptureMessage, _sender: unknown, sendResponse: (res: unknown) => void) => {
      if (msg?.type !== 'PM2_CAPTURE_URL') return false;

      void (async () => {
        try {
          const cfg = await chrome.storage.local.get(['apiBase', 'accessToken']);
          const apiBase = String(cfg.apiBase || 'http://localhost:8088').replace(/\/+$/, '');
          const token = String(cfg.accessToken || '');
          const normalized = normalizeExternalSourceUrl(msg.url);

          const res = await fetch(`${apiBase}/api/v2/ingest/link`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              url: normalized.normalizedUrl,
              title: msg.title,
              targetPlaylistId: msg.targetPlaylistId,
            }),
          });
          const data = await res.json();
          sendResponse({ ok: res.ok, data });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : 'Network error' });
        }
      })();

      return true; // Keep async channel open
    },
  );
}
