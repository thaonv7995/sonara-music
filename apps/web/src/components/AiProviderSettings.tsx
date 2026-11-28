import {
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  Send,
  Sparkles,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { AiLoginState, AiProviderId, AiProviderStatus, AiSettings } from '../api/aiTypes.js';
import { apiFetch } from '../api/client.js';

export function AiProviderSettings({
  onNotify,
}: {
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [providers, setProviders] = useState<AiProviderStatus[]>([]);
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  // API key form states
  const [googleKey, setGoogleKey] = useState('');
  const [googleModel, setGoogleModel] = useState('gemini-2.5-flash');
  const [compatKey, setCompatKey] = useState('');
  const [compatBaseUrl, setCompatBaseUrl] = useState('https://api.openai.com/v1');
  const [compatModel, setCompatModel] = useState('gpt-4o-mini');

  // Shared OpenDocs-style In-UI CLI Login Modal state
  const [activeLoginProvider, setActiveLoginProvider] = useState<AiProviderStatus | null>(null);
  const [loginState, setLoginState] = useState<AiLoginState | null>(null);
  const [oauthCodeInput, setOauthCodeInput] = useState('');
  const [submittingCode, setSubmittingCode] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [provRes, setRes] = await Promise.all([
        apiFetch<{ items: AiProviderStatus[] }>('/api/v2/ai/providers'),
        apiFetch<AiSettings>('/api/v2/ai/settings'),
      ]);
      setProviders(provRes.items);
      setSettings(setRes);
      setGoogleModel(setRes.apiGoogle.model || 'gemini-2.5-flash');
      setCompatBaseUrl(setRes.apiCompatible.baseUrl || 'https://api.openai.com/v1');
      setCompatModel(setRes.apiCompatible.model || 'gpt-4o-mini');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể tải cấu hình Trợ lý AI.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Poll tmux login state every 1.5s while modal is open
  useEffect(() => {
    if (!activeLoginProvider) return;
    if (
      loginState &&
      (loginState.state === 'done' ||
        loginState.state === 'expired' ||
        loginState.state === 'error')
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      void apiFetch<AiLoginState>(`/api/v2/ai/providers/${activeLoginProvider.id}/login/status`)
        .then((next) => {
          setLoginState(next);
          if (next.state === 'done') {
            onNotify(`Đã đăng nhập thành công ${activeLoginProvider.displayName}!`);
            void loadData();
          }
        })
        .catch(() => {});
    }, 1500);

    return () => window.clearInterval(timer);
  }, [activeLoginProvider, loginState, loadData, onNotify]);

  const handleStartCliLogin = async (provider: AiProviderStatus) => {
    setActiveLoginProvider(provider);
    setOauthCodeInput('');
    setLoginState({
      providerId: provider.id,
      state: 'waiting',
      authUrl: null,
      deviceCode: null,
      promptHint: 'Đang khởi chạy phiên đăng nhập an toàn...',
      needsCodeInput: false,
      expiresAt: null,
      error: null,
    });
    try {
      const res = await apiFetch<AiLoginState>(`/api/v2/ai/providers/${provider.id}/login/start`, {
        method: 'POST',
      });
      setLoginState(res);
    } catch (err) {
      setLoginState({
        providerId: provider.id,
        state: 'error',
        authUrl: null,
        deviceCode: null,
        promptHint: null,
        needsCodeInput: false,
        expiresAt: null,
        error: err instanceof Error ? err.message : 'Không khởi chạy được phiên đăng nhập.',
      });
    }
  };

  const handleSubmitOauthCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLoginProvider || !oauthCodeInput.trim()) return;
    setSubmittingCode(true);
    try {
      const next = await apiFetch<AiLoginState>(
        `/api/v2/ai/providers/${activeLoginProvider.id}/login/code`,
        {
          method: 'POST',
          body: JSON.stringify({ code: oauthCodeInput.trim() }),
        },
      );
      setLoginState(next);
      setOauthCodeInput('');
      if (next.state === 'done') {
        onNotify(`Đăng nhập ${activeLoginProvider.displayName} hoàn tất!`);
        void loadData();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể gửi mã xác thực.', 'error');
    } finally {
      setSubmittingCode(false);
    }
  };

  const handleCloseLoginModal = async () => {
    if (activeLoginProvider && loginState?.state !== 'done') {
      await apiFetch(`/api/v2/ai/providers/${activeLoginProvider.id}/login/cancel`, {
        method: 'POST',
      }).catch(() => {});
    }
    setActiveLoginProvider(null);
    setLoginState(null);
    void loadData();
  };

  const handleLogoutProvider = async (provider: AiProviderStatus) => {
    try {
      await apiFetch(`/api/v2/ai/providers/${provider.id}/logout`, { method: 'POST' });
      onNotify(`Đã ngắt kết nối ${provider.displayName}.`);
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể đăng xuất provider.', 'error');
    }
  };

  const handleRefreshProvider = async (providerId: AiProviderId) => {
    try {
      const updated = await apiFetch<AiProviderStatus>(
        `/api/v2/ai/providers/${providerId}/refresh`,
        { method: 'POST' },
      );
      setProviders((prev) => prev.map((p) => (p.id === providerId ? updated : p)));
      onNotify(`Đã cập nhật trạng thái ${updated.displayName}.`);
    } catch {
      // ignore
    }
  };

  const handleSaveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const updated = await apiFetch<AiSettings>('/api/v2/ai/settings', {
        method: 'PUT',
        body: JSON.stringify({
          defaultProvider: settings.defaultProvider,
          defaultModel: settings.defaultModel,
          fallbackProviders: settings.fallbackProviders,
          autoReviewOnIngest: settings.autoReviewOnIngest,
          autoCleanTitle: settings.autoCleanTitle,
          autoAssignPlaylists: settings.autoAssignPlaylists,
          dailyCronHour: settings.dailyCronHour,
          timezone: settings.timezone,
          apiGoogle: {
            ...(googleKey.trim() ? { apiKey: googleKey.trim() } : {}),
            model: googleModel.trim() || 'gemini-2.5-flash',
          },
          apiCompatible: {
            ...(compatKey.trim() ? { apiKey: compatKey.trim() } : {}),
            baseUrl: compatBaseUrl.trim() || 'https://api.openai.com/v1',
            model: compatModel.trim() || 'gpt-4o-mini',
          },
        }),
      });
      setSettings(updated);
      setGoogleKey('');
      setCompatKey('');
      onNotify('Đã lưu cấu hình Trợ lý AI & mã hoá API Key thành công.');
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể lưu cấu hình AI.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async (providerId?: AiProviderId) => {
    setTesting(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        providerUsed: string;
        modelUsed: string;
        latencyMs: number;
        message: string;
      }>('/api/v2/ai/test', {
        method: 'POST',
        body: JSON.stringify(providerId ? { providerId } : {}),
      });
      if (res.ok) {
        onNotify(
          `Kết nối ${res.providerUsed} (${res.modelUsed}) thành công (${res.latencyMs}ms): ${res.message}`,
        );
      } else {
        onNotify(`Kiểm tra thất bại (${res.providerUsed}): ${res.message}`, 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Kiểm tra kết nối thất bại.', 'error');
    } finally {
      setTesting(false);
    }
  };

  const toggleFallback = (id: AiProviderId) => {
    if (!settings) return;
    const exists = settings.fallbackProviders.includes(id);
    const next = exists
      ? settings.fallbackProviders.filter((p) => p !== id)
      : [...settings.fallbackProviders, id];
    setSettings({ ...settings, fallbackProviders: next });
  };

  if (loading || !settings) {
    return (
      <section
        className="rounded-3xl border p-6"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <div
          className="flex items-center gap-2.5 text-sm"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang tải cấu hình AI Providers...
        </div>
      </section>
    );
  }

  return (
    <section
      className="space-y-6 rounded-3xl border p-6"
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-2xl"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold">Trợ lý AI & Dual-Mode Providers</h3>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Đăng nhập trực tiếp CLI (agy / Claude / Codex) ngay trên UI hoặc dùng Gemini / OpenAI
              / Ollama API làm chính & dự phòng tự động.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={testing}
          onClick={() => void handleTestConnection()}
          className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition hover:border-[var(--accent)] disabled:opacity-50"
          style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-elevated)' }}
        >
          {testing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Zap className="h-3.5 w-3.5" />
          )}
          Kiểm tra kết nối AI
        </button>
      </div>

      {/* 5 Provider Status Cards */}
      <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        {providers.map((p) => {
          const isDefault = settings.defaultProvider === p.id;
          const connected = p.authStatus === 'LOGGED_IN';
          return (
            <div
              key={p.id}
              className="flex flex-col justify-between rounded-2xl border p-4 transition"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: isDefault ? 'var(--accent)' : 'var(--border-subtle)',
              }}
            >
              <div>
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {p.kind === 'cli' ? (
                      <Terminal className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                    ) : (
                      <KeyRound className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                    )}
                    <p className="text-sm font-bold">{p.displayName}</p>
                  </div>
                  <span
                    className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                    style={
                      connected
                        ? { backgroundColor: 'rgba(16,185,129,0.16)', color: '#10b981' }
                        : !p.installed
                          ? { backgroundColor: 'rgba(239,68,68,0.15)', color: '#f87171' }
                          : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }
                    }
                  >
                    {connected ? 'Đã kết nối' : !p.installed ? 'Chưa cài CLI' : 'Chưa đăng nhập'}
                  </span>
                </div>

                <p
                  className="text-[11px] leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {p.description}
                </p>

                {p.detail && (
                  <p
                    className="mt-2 truncate text-[11px] font-medium"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {p.detail}
                  </p>
                )}
              </div>

              <div
                className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <button
                  type="button"
                  onClick={() => setSettings({ ...settings, defaultProvider: p.id })}
                  className="rounded-lg px-2.5 py-1 text-[11px] font-semibold transition"
                  style={
                    isDefault
                      ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                      : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
                  }
                >
                  {isDefault ? 'Đang làm chính' : 'Đặt làm chính'}
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleRefreshProvider(p.id)}
                    className="rounded-lg p-1.5 transition hover:bg-[var(--bg-hover)]"
                    style={{ color: 'var(--text-muted)' }}
                    title="Kiểm tra lại trạng thái"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>

                  {p.kind === 'cli' &&
                    (connected ? (
                      <button
                        type="button"
                        onClick={() => void handleLogoutProvider(p)}
                        className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition hover:border-red-500/60 hover:text-red-400"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        <LogOut className="h-3 w-3" />
                        Ngắt
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!p.installed || !p.supportsInUiLogin}
                        onClick={() => void handleStartCliLogin(p)}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition hover:opacity-90 disabled:opacity-40"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        <LogIn className="h-3 w-3" />
                        Đăng nhập
                      </button>
                    ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* API Keys Config (AES-256-GCM Encrypted) */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div
          className="space-y-3 rounded-2xl border p-4"
          style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between">
            <h4
              className="text-xs font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              Google Gemini API (Khuyên dùng làm chính hoặc dự phòng)
            </h4>
            {settings.apiGoogle.hasApiKey && (
              <span className="text-[11px] font-mono text-emerald-400">
                {settings.apiGoogle.maskedApiKey}
              </span>
            )}
          </div>
          <input
            type="password"
            value={googleKey}
            onChange={(e) => setGoogleKey(e.target.value)}
            placeholder={
              settings.apiGoogle.hasApiKey
                ? 'Đã lưu key (nhập mới để thay thế)'
                : 'AIzaSy... (Google AI Studio Free/Paid Key)'
            }
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          <input
            type="text"
            value={googleModel}
            onChange={(e) => setGoogleModel(e.target.value)}
            placeholder="gemini-2.5-flash"
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div
          className="space-y-3 rounded-2xl border p-4"
          style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between">
            <h4
              className="text-xs font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary)' }}
            >
              OpenAI / OpenRouter / DeepSeek / Ollama
            </h4>
            {settings.apiCompatible.hasApiKey && (
              <span className="text-[11px] font-mono text-emerald-400">
                {settings.apiCompatible.maskedApiKey}
              </span>
            )}
          </div>
          <input
            type="url"
            value={compatBaseUrl}
            onChange={(e) => setCompatBaseUrl(e.target.value)}
            placeholder="https://api.openai.com/v1 hoặc http://host.docker.internal:11434/v1"
            className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="password"
              value={compatKey}
              onChange={(e) => setCompatKey(e.target.value)}
              placeholder={
                settings.apiCompatible.hasApiKey
                  ? 'Đã lưu key (để trống giữ nguyên)'
                  : 'sk-... (để trống nếu dùng Ollama)'
              }
              className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <input
              type="text"
              value={compatModel}
              onChange={(e) => setCompatModel(e.target.value)}
              placeholder="gpt-4o-mini / qwen2.5:7b"
              className="w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>
      </div>

      {/* Collapsible Advanced Automation & Schedule Options */}
      <details
        className="rounded-2xl border p-4"
        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
      >
        <summary
          className="cursor-pointer select-none text-xs font-semibold"
          style={{ color: 'var(--text-secondary)' }}
        >
          Tuỳ chọn nâng cao (lịch chạy hằng ngày, tự đổi tên & failover dự phòng)
        </summary>
        <div
          className="mt-4 grid gap-4 border-t pt-4 md:grid-cols-2"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="space-y-2.5 text-xs">
            <label className="flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={settings.autoReviewOnIngest}
                onChange={(e) => setSettings({ ...settings, autoReviewOnIngest: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <span>Tự phân tích ngầm khi thêm bài mới</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={settings.autoCleanTitle}
                onChange={(e) => setSettings({ ...settings, autoCleanTitle: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <span>Tự đổi tên sạch luôn (không cần hỏi duyệt)</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={settings.autoAssignPlaylists}
                onChange={(e) =>
                  setSettings({ ...settings, autoAssignPlaylists: e.target.checked })
                }
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <span>Tự làm mới Daily Mixes mỗi ngày</span>
            </label>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-3">
              <label htmlFor="daily-cron-hour" style={{ color: 'var(--text-secondary)' }}>
                Giờ chạy hằng ngày:
              </label>
              <select
                id="daily-cron-hour"
                value={settings.dailyCronHour}
                onChange={(e) =>
                  setSettings({ ...settings, dailyCronHour: Number(e.target.value) })
                }
                className="rounded-lg border px-2.5 py-1.5 text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {[
                  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22,
                  23,
                ].map((hourVal) => (
                  <option key={`cron-hour-${hourVal}`} value={hourVal}>
                    {String(hourVal).padStart(2, '0')}:00 ({settings.timezone})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <p className="mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Provider dự phòng tự động:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {providers
                  .filter((p) => p.id !== settings.defaultProvider)
                  .map((p) => {
                    const selected = settings.fallbackProviders.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleFallback(p.id)}
                        className="rounded-full border px-2.5 py-1 text-[11px] font-medium transition"
                        style={
                          selected
                            ? {
                                borderColor: 'var(--accent)',
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent)',
                              }
                            : {
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-muted)',
                              }
                        }
                      >
                        {p.displayName}
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        </div>
      </details>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveSettings()}
          className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
        >
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {saving ? 'Đang lưu...' : 'Lưu cấu hình Trợ lý AI'}
        </button>
      </div>

      {/* Shared In-UI CLI Login Modal (OpenDocs-style) */}
      {activeLoginProvider && loginState && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) void handleCloseLoginModal();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') void handleCloseLoginModal();
          }}
        >
          <div
            className="w-full max-w-lg rounded-3xl border p-6 shadow-2xl"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-base font-bold">Đăng nhập {activeLoginProvider.displayName}</h4>
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Phiên bảo mật trong tmux · Tự lưu trên volume bền vững (hết hạn sau 5 phút)
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleCloseLoginModal()}
                className="rounded-lg p-1.5 transition hover:bg-[var(--bg-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              className="space-y-4 rounded-2xl border p-4"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
            >
              {loginState.state === 'waiting' && (
                <div className="flex items-center gap-3 text-xs">
                  <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--accent)' }} />
                  <span>{loginState.promptHint || 'Đang chờ CLI sinh link đăng nhập...'}</span>
                </div>
              )}

              {loginState.state === 'done' && (
                <div className="flex items-center gap-2.5 text-sm font-semibold text-emerald-400">
                  <CheckCircle2 className="h-5 w-5" />
                  <span>{loginState.promptHint || 'Đăng nhập thành công!'}</span>
                </div>
              )}

              {(loginState.state === 'error' || loginState.state === 'expired') && (
                <p className="text-xs font-medium text-red-400">
                  {loginState.error || 'Phiên đăng nhập không thành công.'}
                </p>
              )}

              {loginState.deviceCode && (
                <div className="space-y-1.5">
                  <p
                    className="text-[11px] font-semibold uppercase"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Mã Device Code (nhập tại trang xác nhận)
                  </p>
                  <div
                    className="flex items-center justify-between gap-3 rounded-xl border px-4 py-3"
                    style={{ borderColor: 'var(--accent)', backgroundColor: 'var(--accent-soft)' }}
                  >
                    <span className="font-mono text-xl font-extrabold tracking-widest">
                      {loginState.deviceCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(loginState.deviceCode ?? '');
                        onNotify('Đã sao chép mã Device Code.');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Chép mã
                    </button>
                  </div>
                </div>
              )}

              {loginState.authUrl && (
                <div className="space-y-2">
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {loginState.promptHint}
                  </p>
                  <a
                    href={loginState.authUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition hover:opacity-90"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Mở trang đăng nhập OAuth
                  </a>
                </div>
              )}

              {loginState.needsCodeInput &&
                loginState.state !== 'done' &&
                loginState.state !== 'error' &&
                loginState.state !== 'expired' && (
                  <form onSubmit={(e) => void handleSubmitOauthCode(e)} className="space-y-2 pt-2">
                    <p
                      className="text-[11px] font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Sau khi đồng ý trên trình duyệt, dán mã xác thực (nếu trang hiển thị) vào đây:
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={oauthCodeInput}
                        onChange={(e) => setOauthCodeInput(e.target.value)}
                        placeholder="Dán mã OAuth code..."
                        className="min-w-0 flex-1 rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      />
                      <button
                        type="submit"
                        disabled={submittingCode || !oauthCodeInput.trim()}
                        className="inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-contrast)',
                        }}
                      >
                        <Send className="h-3.5 w-3.5" />
                        Gửi mã
                      </button>
                    </div>
                  </form>
                )}
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => void handleCloseLoginModal()}
                className="rounded-xl border px-4 py-2 text-xs font-semibold transition hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                {loginState.state === 'done' ? 'Hoàn tất' : 'Đóng'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
