import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  Send,
  Sparkles,
  Star,
  Terminal,
  UserRound,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { AiLoginState, AiProviderId, AiProviderStatus, AiSettings } from '../api/aiTypes.js';
import { apiFetch } from '../api/client.js';

const PROVIDER_META: Record<AiProviderId, { name: string; vendor: string; oauthBrand: string }> = {
  'cli-agy': { name: 'Antigravity', vendor: 'Google · agy CLI', oauthBrand: 'Google' },
  'cli-claude': { name: 'Claude Code', vendor: 'Anthropic · claude CLI', oauthBrand: 'Anthropic' },
  'cli-codex': { name: 'Codex', vendor: 'OpenAI · codex CLI', oauthBrand: 'OpenAI' },
  'api-google': { name: 'Gemini API', vendor: 'Google AI Studio · REST', oauthBrand: 'Google' },
  'api-compatible': {
    name: 'OpenAI / Ollama',
    vendor: 'OpenAI-Compatible Endpoint',
    oauthBrand: 'API',
  },
};

const CUSTOM_MODEL = '__custom__';

export function AiProviderSettings({
  onNotify,
}: {
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [providers, setProviders] = useState<AiProviderStatus[]>([]);
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [selectedId, setSelectedId] = useState<AiProviderId | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingId, setRefreshingId] = useState<AiProviderId | null>(null);
  const [installingId, setInstallingId] = useState<AiProviderId | null>(null);
  const [savingDefault, setSavingDefault] = useState(false);
  const [savingApi, setSavingApi] = useState(false);
  const [savingAdvanced, setSavingAdvanced] = useState(false);
  const [testing, setTesting] = useState(false);
  const [loggingOutId, setLoggingOutId] = useState<AiProviderId | null>(null);

  // Model & API fields
  const [customModelOpen, setCustomModelOpen] = useState(false);
  const [customModelDraft, setCustomModelDraft] = useState('');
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
      onNotify(
        err instanceof Error ? err.message : 'Không thể tải cấu hình AI Providers.',
        'error',
      );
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
            const label =
              PROVIDER_META[activeLoginProvider.id]?.name ?? activeLoginProvider.displayName;
            onNotify(`Đăng nhập ${label} thành công!`);
            void loadData();
          }
        })
        .catch(() => {});
    }, 1500);

    return () => window.clearInterval(timer);
  }, [activeLoginProvider, loginState, loadData, onNotify]);

  const handleRefreshProvider = async (providerId: AiProviderId) => {
    setRefreshingId(providerId);
    try {
      const updated = await apiFetch<AiProviderStatus>(
        `/api/v2/ai/providers/${providerId}/refresh`,
        { method: 'POST' },
      );
      setProviders((prev) => prev.map((p) => (p.id === providerId ? updated : p)));
      onNotify(`Đã kiểm tra lại ${PROVIDER_META[providerId]?.name ?? updated.displayName}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể kiểm tra provider.', 'error');
    } finally {
      setRefreshingId(null);
    }
  };

  const handleInstallCli = async (provider: AiProviderStatus) => {
    setInstallingId(provider.id);
    const label = PROVIDER_META[provider.id]?.name ?? provider.displayName;
    onNotify(`Đang cài đặt ${label} CLI trên máy chủ...`);
    try {
      const updated = await apiFetch<AiProviderStatus>(
        `/api/v2/ai/providers/${provider.id}/install`,
        { method: 'POST' },
      );
      setProviders((prev) => prev.map((p) => (p.id === provider.id ? updated : p)));
      onNotify(`Đã cài đặt ${label} CLI (${updated.version ?? 'sẵn sàng'})!`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : `Không thể cài đặt ${label} CLI.`, 'error');
    } finally {
      setInstallingId(null);
    }
  };

  const handleStartCliLogin = async (provider: AiProviderStatus) => {
    setActiveLoginProvider(provider);
    setOauthCodeInput('');
    setLoginState({
      providerId: provider.id,
      state: 'waiting',
      authUrl: null,
      deviceCode: null,
      promptHint: `Đang chờ ${PROVIDER_META[provider.id]?.name ?? provider.displayName} phát link đăng nhập...`,
      needsCodeInput: provider.id !== 'cli-codex',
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
        const label =
          PROVIDER_META[activeLoginProvider.id]?.name ?? activeLoginProvider.displayName;
        onNotify(`Đăng nhập ${label} hoàn tất!`);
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
    setLoggingOutId(provider.id);
    try {
      await apiFetch(`/api/v2/ai/providers/${provider.id}/logout`, { method: 'POST' });
      onNotify(`Đã đăng xuất ${PROVIDER_META[provider.id]?.name ?? provider.displayName}.`);
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể đăng xuất provider.', 'error');
    } finally {
      setLoggingOutId(null);
    }
  };

  const handleMakeDefault = async (providerId: AiProviderId) => {
    if (!settings) return;
    setSavingDefault(true);
    try {
      const updated = await apiFetch<AiSettings>('/api/v2/ai/settings', {
        method: 'PUT',
        body: JSON.stringify({ defaultProvider: providerId }),
      });
      setSettings(updated);
      onNotify(`AI provider mặc định: ${PROVIDER_META[providerId]?.name ?? providerId}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể đổi provider mặc định.', 'error');
    } finally {
      setSavingDefault(false);
    }
  };

  const handleSaveModel = async (providerId: AiProviderId, model: string) => {
    if (!settings) return;
    setSavingApi(true);
    try {
      const payload: Record<string, unknown> = {};
      if (providerId === 'api-google') {
        payload.apiGoogle = { model: model || 'gemini-2.5-flash' };
      } else if (providerId === 'api-compatible') {
        payload.apiCompatible = { model: model || 'gpt-4o-mini' };
      } else if (settings.defaultProvider === providerId) {
        payload.defaultModel = model;
      } else {
        payload.defaultProvider = providerId;
        payload.defaultModel = model;
      }
      const updated = await apiFetch<AiSettings>('/api/v2/ai/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setSettings(updated);
      setCustomModelOpen(false);
      setCustomModelDraft('');
      onNotify(
        `${PROVIDER_META[providerId]?.name ?? providerId}: ${model ? `dùng model ${model}` : 'dùng model mặc định của CLI'}.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể đổi model.', 'error');
    } finally {
      setSavingApi(false);
    }
  };

  const handleSaveApiConfig = async (providerId: 'api-google' | 'api-compatible') => {
    setSavingApi(true);
    try {
      const body =
        providerId === 'api-google'
          ? {
              apiGoogle: {
                ...(googleKey.trim() ? { apiKey: googleKey.trim() } : {}),
                model: googleModel.trim() || 'gemini-2.5-flash',
              },
            }
          : {
              apiCompatible: {
                ...(compatKey.trim() ? { apiKey: compatKey.trim() } : {}),
                baseUrl: compatBaseUrl.trim() || 'https://api.openai.com/v1',
                model: compatModel.trim() || 'gpt-4o-mini',
              },
            };
      const updated = await apiFetch<AiSettings>('/api/v2/ai/settings', {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      setSettings(updated);
      if (providerId === 'api-google') setGoogleKey('');
      if (providerId === 'api-compatible') setCompatKey('');
      onNotify('Đã lưu cấu hình & mã hoá API Key.');
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể lưu API Key.', 'error');
    } finally {
      setSavingApi(false);
    }
  };

  const handleSaveAdvanced = async () => {
    if (!settings) return;
    setSavingAdvanced(true);
    try {
      const updated = await apiFetch<AiSettings>('/api/v2/ai/settings', {
        method: 'PUT',
        body: JSON.stringify({
          fallbackProviders: settings.fallbackProviders,
          autoReviewOnIngest: settings.autoReviewOnIngest,
          autoCleanTitle: settings.autoCleanTitle,
          autoAssignPlaylists: settings.autoAssignPlaylists,
          dailyCronHour: settings.dailyCronHour,
          timezone: settings.timezone,
        }),
      });
      setSettings(updated);
      onNotify('Đã lưu tuỳ chọn tự động hoá Trợ lý AI.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể lưu tuỳ chọn.', 'error');
    } finally {
      setSavingAdvanced(false);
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
          Đang tải AI Providers...
        </div>
      </section>
    );
  }

  const activeId: AiProviderId =
    selectedId ?? settings.defaultProvider ?? providers[0]?.id ?? 'cli-agy';
  const activeProvider = providers.find((p) => p.id === activeId) ?? providers[0] ?? null;

  const activeMeta = activeProvider
    ? (PROVIDER_META[activeProvider.id] ?? {
        name: activeProvider.displayName,
        vendor: activeProvider.kind.toUpperCase(),
        oauthBrand: activeProvider.displayName,
      })
    : null;

  const isDefault = activeProvider ? settings.defaultProvider === activeProvider.id : false;
  const isConnected = activeProvider?.authStatus === 'LOGGED_IN';
  const isRefreshing = activeProvider ? refreshingId === activeProvider.id : false;
  const isInstalling = activeProvider ? installingId === activeProvider.id : false;
  const isLoggingOut = activeProvider ? loggingOutId === activeProvider.id : false;

  const activeSelectedModel = activeProvider
    ? activeProvider.id === 'api-google'
      ? settings.apiGoogle.model || activeProvider.defaultModel
      : activeProvider.id === 'api-compatible'
        ? settings.apiCompatible.model || activeProvider.defaultModel
        : settings.defaultProvider === activeProvider.id
          ? settings.defaultModel || ''
          : ''
    : '';

  return (
    <section
      className="space-y-5 rounded-3xl border p-6"
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-2xl"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold">AI Providers</h3>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Đăng nhập CLI (Antigravity / Claude / Codex) ngay trong UI hoặc kết nối API Key.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--accent)] disabled:opacity-50"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)' }}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Kiểm tra lại
        </button>
      </div>

      {/* OpenDocs-style Provider Switch Tab Bar */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Chọn AI provider">
        {providers.map((p) => {
          const meta = PROVIDER_META[p.id] ?? {
            name: p.displayName,
            vendor: p.kind,
            oauthBrand: p.displayName,
          };
          const selected = activeProvider?.id === p.id;
          const ok = p.authStatus === 'LOGGED_IN';
          const dotColor = ok ? '#10b981' : !p.installed ? '#f59e0b' : '#ef4444';
          return (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                setSelectedId(p.id);
                setCustomModelOpen(false);
              }}
              className="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition"
              style={{
                backgroundColor: selected ? 'var(--bg-elevated)' : 'var(--bg-canvas)',
                borderColor: selected ? 'var(--accent)' : 'var(--border-subtle)',
                color: selected ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: dotColor }}
              />
              <span>{meta.name}</span>
              {settings.defaultProvider === p.id && (
                <span
                  className="rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  Mặc định
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Single Focused Provider Detail Card (OpenDocs pattern) */}
      {activeProvider && activeMeta && (
        <div
          className="space-y-4 rounded-2xl border p-5 transition"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
            opacity: isRefreshing ? 0.72 : 1,
          }}
        >
          {/* Card Head */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {activeProvider.kind === 'cli' ? (
                <Terminal className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
              ) : (
                <KeyRound className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
              )}
              <div>
                <div className="flex items-center gap-2">
                  <strong className="text-sm font-bold">{activeMeta.name}</strong>
                  <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {activeMeta.vendor}
                  </span>
                </div>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {activeProvider.description}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className="rounded-full px-2.5 py-1 text-[11px] font-bold"
                style={
                  isConnected
                    ? { backgroundColor: 'rgba(16,185,129,0.16)', color: '#10b981' }
                    : !activeProvider.installed
                      ? { backgroundColor: 'rgba(245,158,11,0.16)', color: '#fbbf24' }
                      : { backgroundColor: 'rgba(239,68,68,0.14)', color: '#f87171' }
                }
              >
                {isConnected
                  ? 'Đã đăng nhập'
                  : !activeProvider.installed
                    ? 'Chưa cài CLI'
                    : activeProvider.authStatus === 'INELIGIBLE'
                      ? 'Cần xác minh'
                      : 'Chưa đăng nhập'}
              </span>
              <button
                type="button"
                disabled={isRefreshing}
                onClick={() => void handleRefreshProvider(activeProvider.id)}
                className="rounded-lg border p-1.5 transition hover:border-[var(--accent)] disabled:opacity-50"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
                title={`Kiểm tra lại ${activeMeta.name}`}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Facts List */}
          <ul className="space-y-1.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
            <li className="flex items-center gap-2">
              {activeProvider.installed ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>
                    Phiên bản:{' '}
                    <strong style={{ color: 'var(--text-primary)' }}>
                      {activeProvider.version ?? 'Đã sẵn sàng'}
                    </strong>
                  </span>
                </>
              ) : (
                <>
                  <XCircle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>{activeProvider.detail ?? 'Chưa cài đặt CLI trên máy chủ'}</span>
                </>
              )}
            </li>
            {activeProvider.authEmail && (
              <li className="flex items-center gap-2">
                <UserRound
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                />
                <span style={{ color: 'var(--text-primary)' }}>{activeProvider.authEmail}</span>
              </li>
            )}
            {activeProvider.installed && activeProvider.detail && (
              <li className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {activeProvider.detail}
              </li>
            )}
          </ul>

          {/* Inline Model Picker (for CLI providers) */}
          {activeProvider.kind === 'cli' && activeProvider.installed && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Model:
                </span>
                <select
                  value={customModelOpen ? CUSTOM_MODEL : activeSelectedModel}
                  disabled={savingApi}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === CUSTOM_MODEL) {
                      setCustomModelOpen(true);
                      setCustomModelDraft(activeSelectedModel);
                      return;
                    }
                    setCustomModelOpen(false);
                    void handleSaveModel(activeProvider.id, v);
                  }}
                  className="rounded-lg border px-3 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="">{activeProvider.defaultModel} (mặc định của CLI)</option>
                  {activeProvider.models.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                  {activeSelectedModel && !activeProvider.models.includes(activeSelectedModel) && (
                    <option value={activeSelectedModel}>{activeSelectedModel}</option>
                  )}
                  <option value={CUSTOM_MODEL}>Nhập mã model khác...</option>
                </select>
              </div>

              {customModelOpen && (
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={customModelDraft}
                    onChange={(e) => setCustomModelDraft(e.target.value)}
                    placeholder="vd: gemini-2.5-pro, claude-sonnet-4-5..."
                    className="min-w-0 flex-1 rounded-lg border px-3 py-1.5 text-xs outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    disabled={savingApi || !customModelDraft.trim()}
                    onClick={() => void handleSaveModel(activeProvider.id, customModelDraft.trim())}
                    className="rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                  >
                    Lưu
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomModelOpen(false)}
                    className="rounded-lg border px-2.5 py-1.5 text-xs"
                    style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                  >
                    Huỷ
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Inline API Configuration (ONLY shown when an API tab is active — zero duplication!) */}
          {activeProvider.id === 'api-google' && (
            <div className="grid gap-2.5 sm:grid-cols-[1fr_12rem_auto]">
              <input
                type="password"
                value={googleKey}
                onChange={(e) => setGoogleKey(e.target.value)}
                placeholder={
                  settings.apiGoogle.hasApiKey
                    ? `Đã lưu (${settings.apiGoogle.maskedApiKey}) — nhập mới để đổi`
                    : 'AIzaSy... (Google AI Studio API Key)'
                }
                className="rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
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
                className="rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                disabled={savingApi}
                onClick={() => void handleSaveApiConfig('api-google')}
                className="rounded-xl px-4 py-2 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
              >
                {savingApi ? 'Đang lưu...' : 'Lưu key'}
              </button>
            </div>
          )}

          {activeProvider.id === 'api-compatible' && (
            <div className="space-y-2.5">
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
              <div className="grid gap-2.5 sm:grid-cols-[1fr_12rem_auto]">
                <input
                  type="password"
                  value={compatKey}
                  onChange={(e) => setCompatKey(e.target.value)}
                  placeholder={
                    settings.apiCompatible.hasApiKey
                      ? `Đã lưu (${settings.apiCompatible.maskedApiKey}) — nhập mới để đổi`
                      : 'sk-... (để trống nếu dùng Ollama local)'
                  }
                  className="rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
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
                  className="rounded-xl border px-3 py-2 text-xs outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="button"
                  disabled={savingApi}
                  onClick={() => void handleSaveApiConfig('api-compatible')}
                  className="rounded-xl px-4 py-2 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                >
                  {savingApi ? 'Đang lưu...' : 'Lưu'}
                </button>
              </div>
            </div>
          )}

          {/* Action Row */}
          <div
            className="flex flex-wrap items-center gap-2 border-t pt-3.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {activeProvider.kind === 'cli' && !activeProvider.installed && (
              <button
                type="button"
                disabled={isInstalling}
                onClick={() => void handleInstallCli(activeProvider)}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
              >
                {isInstalling ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {isInstalling ? 'Đang cài đặt...' : 'Cài đặt CLI'}
              </button>
            )}

            {activeProvider.kind === 'cli' && activeProvider.installed && !isConnected && (
              <button
                type="button"
                disabled={!activeProvider.supportsInUiLogin}
                onClick={() => void handleStartCliLogin(activeProvider)}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition hover:opacity-90 disabled:opacity-40"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
              >
                <LogIn className="h-3.5 w-3.5" />
                Đăng nhập
              </button>
            )}

            {activeProvider.kind === 'cli' &&
              activeProvider.installed &&
              (isConnected || activeProvider.authStatus === 'INELIGIBLE') && (
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={() => void handleLogoutProvider(activeProvider)}
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition hover:border-red-500/60 hover:text-red-400 disabled:opacity-50"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {isLoggingOut ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <LogOut className="h-3.5 w-3.5" />
                  )}
                  Đăng xuất
                </button>
              )}

            {!isDefault && (
              <button
                type="button"
                disabled={savingDefault}
                onClick={() => void handleMakeDefault(activeProvider.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition hover:border-[var(--accent)] disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <Star className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                {savingDefault ? 'Đang đổi...' : 'Đặt làm mặc định'}
              </button>
            )}

            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTestConnection(activeProvider.id)}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition hover:border-[var(--accent)] disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {testing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Zap className="h-3.5 w-3.5" />
              )}
              Kiểm tra kết nối
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Advanced Schedule & Failover */}
      <details
        className="rounded-2xl border p-4"
        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
      >
        <summary
          className="cursor-pointer select-none text-xs font-semibold"
          style={{ color: 'var(--text-secondary)' }}
        >
          Tuỳ chọn nâng cao (lịch chạy hằng ngày, tự làm sạch tên & dự phòng)
        </summary>
        <div
          className="mt-4 space-y-4 border-t pt-4 text-xs"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2.5">
              <label className="flex cursor-pointer items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={settings.autoReviewOnIngest}
                  onChange={(e) =>
                    setSettings({ ...settings, autoReviewOnIngest: e.target.checked })
                  }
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
                <span>Tự đổi tên sạch luôn (không hỏi duyệt)</span>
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

            <div className="space-y-3">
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
                    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21,
                    22, 23,
                  ].map((hourVal) => (
                    <option key={`cron-hour-${hourVal}`} value={hourVal}>
                      {String(hourVal).padStart(2, '0')}:00 ({settings.timezone})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <p className="mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                  Provider dự phòng tự động khi hết quota:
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
                          {PROVIDER_META[p.id]?.name ?? p.displayName}
                        </button>
                      );
                    })}
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingAdvanced}
              onClick={() => void handleSaveAdvanced()}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
            >
              {savingAdvanced && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Lưu tuỳ chọn
            </button>
          </div>
        </div>
      </details>

      {/* Shared In-UI CLI Login Modal (OpenDocs parity) */}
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
                <h4 className="text-base font-bold">
                  Đăng nhập{' '}
                  {PROVIDER_META[activeLoginProvider.id]?.name ?? activeLoginProvider.displayName}
                </h4>
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Phiên đăng nhập trực tiếp trong UI · Tự huỷ sau 5 phút nếu chưa hoàn tất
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
                  <span>{loginState.promptHint || 'Đang chờ CLI phát link đăng nhập...'}</span>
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

              {loginState.authUrl && (
                <div className="space-y-2">
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    {loginState.promptHint}
                  </p>
                  <div className="flex items-center gap-2">
                    <a
                      href={loginState.authUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition hover:opacity-90"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Mở trang đăng nhập{' '}
                      {PROVIDER_META[activeLoginProvider.id]?.oauthBrand ?? 'OAuth'}
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(loginState.authUrl ?? '');
                        onNotify('Đã copy link đăng nhập.');
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border px-3 py-2.5 text-xs font-semibold transition hover:border-[var(--accent)]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                      title="Copy link đăng nhập"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {loginState.deviceCode && (
                <div className="space-y-1.5">
                  <p
                    className="text-[11px] font-semibold uppercase"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    Mã Device Code (nhập tại trang OpenAI đang mở)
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
                        onNotify('Đã copy mã Device Code.');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy mã
                    </button>
                  </div>
                </div>
              )}

              {loginState.needsCodeInput &&
                loginState.authUrl &&
                loginState.state !== 'done' &&
                loginState.state !== 'error' &&
                loginState.state !== 'expired' && (
                  <form onSubmit={(e) => void handleSubmitOauthCode(e)} className="space-y-2 pt-1">
                    <p
                      className="text-[11px] font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Đang chờ xác nhận trong browser — nếu có mã authorization code, dán vào đây:
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={oauthCodeInput}
                        onChange={(e) => setOauthCodeInput(e.target.value)}
                        placeholder="Dán authorization code..."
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
                        Xác nhận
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
                {loginState.state === 'done' ? 'Hoàn tất' : 'Huỷ đăng nhập'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
