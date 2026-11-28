import {
  Check,
  CheckCheck,
  Compass,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  AiActionItem,
  AiDiscoveryItem,
  AiDiscoverySeedType,
  AiDiscoverySeedsResponse,
  AiOverviewResponse,
} from '../api/aiTypes.js';
import { apiFetch } from '../api/client.js';
import { getArtworkGradient } from '../themes.js';

const ACTION_LABELS: Record<AiActionItem['actionType'], string> = {
  rename_track: 'Làm sạch tên',
  enrich_metadata: 'Bổ sung thông tin',
  add_to_playlist: 'Thêm vào Playlist',
  remove_duplicate: 'Xoá bản trùng',
  archive_low_engagement: 'Giảm ưu tiên',
  fetch_missing_track: 'Gợi ý bổ sung',
};

function formatSec(sec: number | null): string {
  if (!sec || sec <= 0) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function AiAssistantView({
  onOpenSettings,
  onRefreshLibrary,
  onNotify,
}: {
  onOpenSettings: () => void;
  onRefreshLibrary: () => Promise<void> | void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [overview, setOverview] = useState<AiOverviewResponse | null>(null);
  const [seeds, setSeeds] = useState<AiDiscoverySeedsResponse | null>(null);
  const [discoveryItems, setDiscoveryItems] = useState<AiDiscoveryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshingToday, setRefreshingToday] = useState(false);
  const [searching, setSearching] = useState(false);

  const [seedInput, setSeedInput] = useState('');
  const [activeSearchLabel, setActiveSearchLabel] = useState<string | null>(null);
  const [selectedCandidateMap, setSelectedCandidateMap] = useState<Record<number, number>>({});
  const [checkedIds, setCheckedIds] = useState<Set<number>>(new Set());
  const [busyActionIds, setBusyActionIds] = useState<Set<number>>(new Set());

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, sd, items] = await Promise.all([
        apiFetch<AiOverviewResponse>('/api/v2/ai/overview'),
        apiFetch<AiDiscoverySeedsResponse>('/api/v2/ai/discovery/seeds'),
        apiFetch<{ items: AiDiscoveryItem[] }>('/api/v2/ai/discovery/items?status=pending'),
      ]);
      setOverview(ov);
      setSeeds(sd);
      setDiscoveryItems(items.items);
      if (items.items[0]?.seedValue) {
        setActiveSearchLabel(items.items[0].seedValue);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể tải dữ liệu Trợ lý.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRefreshToday = async () => {
    setRefreshingToday(true);
    try {
      await apiFetch('/api/v2/ai/daily/run', { method: 'POST' });
      await apiFetch('/api/v2/ai/collection/complete', { method: 'POST' }).catch(() => null);
      onNotify('Đã làm mới Trang chủ, Daily Mixes và kiểm tra thư viện hôm nay.');
      await Promise.all([loadAll(), onRefreshLibrary()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể làm mới lúc này.', 'error');
    } finally {
      setRefreshingToday(false);
    }
  };

  const handleDiscover = async (seedType: AiDiscoverySeedType = 'artist', rawValue?: string) => {
    const query = (rawValue ?? seedInput).trim();
    if (!query) {
      onNotify('Hãy nhập tên ca sĩ, nhạc sĩ hoặc chọn một gợi ý bên dưới.', 'error');
      return;
    }
    setSeedInput(query);
    setActiveSearchLabel(query);
    setSearching(true);
    setCheckedIds(new Set());
    setSelectedCandidateMap({});
    setDiscoveryItems([]);
    try {
      const res = await apiFetch<{ items: AiDiscoveryItem[] }>('/api/v2/ai/discovery/run', {
        method: 'POST',
        body: JSON.stringify({
          seedType,
          seedValue: query,
          platform: 'youtube',
          limit: 6,
        }),
      });
      setDiscoveryItems(res.items);
      if (res.items.length === 0) {
        onNotify(`Bạn đã có đủ các bài tiêu biểu của "${query}".`);
      } else {
        onNotify(`Tìm thấy ${res.items.length} bài mới cho "${query}" chờ bạn duyệt thêm.`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể tìm bài mới lúc này.', 'error');
    } finally {
      setSearching(false);
    }
  };

  const handleApproveItem = async (item: AiDiscoveryItem) => {
    const candidateIndex = selectedCandidateMap[item.id] ?? item.selectedCandidateIdx ?? 0;
    try {
      await apiFetch(`/api/v2/ai/discovery/items/${item.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ candidateIndex }),
      });
      onNotify(`Đang tải "${item.artistName} - ${item.title}" về thư viện.`);
      setDiscoveryItems((prev) => prev.filter((d) => d.id !== item.id));
      setCheckedIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      void onRefreshLibrary();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể tải bài này.', 'error');
    }
  };

  const handleApproveBatch = async () => {
    const ids = [...checkedIds];
    if (ids.length === 0) return;
    try {
      const res = await apiFetch<{ approvedCount: number }>(
        '/api/v2/ai/discovery/items/approve-batch',
        {
          method: 'POST',
          body: JSON.stringify({
            items: ids.map((itemId) => ({
              itemId,
              candidateIndex: selectedCandidateMap[itemId] ?? 0,
            })),
          }),
        },
      );
      onNotify(`Đang tải ${res.approvedCount} bài đã chọn về thư viện.`);
      setCheckedIds(new Set());
      await Promise.all([loadAll(), onRefreshLibrary()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể tải hàng loạt.', 'error');
    }
  };

  const handleDismissItem = async (itemId: number) => {
    await apiFetch(`/api/v2/ai/discovery/items/${itemId}/dismiss`, { method: 'POST' });
    setDiscoveryItems((prev) => prev.filter((d) => d.id !== itemId));
    setCheckedIds((prev) => {
      const next = new Set(prev);
      next.delete(itemId);
      return next;
    });
  };

  const handleResolveAction = async (action: AiActionItem, mode: 'apply' | 'dismiss') => {
    setBusyActionIds((prev) => new Set(prev).add(action.id));
    try {
      await apiFetch(`/api/v2/ai/actions/${action.id}/${mode}`, { method: 'POST' });
      onNotify(
        mode === 'apply' ? `Đã thực hiện: ${ACTION_LABELS[action.actionType]}.` : 'Đã bỏ qua.',
      );
      await Promise.all([loadAll(), onRefreshLibrary()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể xử lý đề xuất.', 'error');
    } finally {
      setBusyActionIds((prev) => {
        const next = new Set(prev);
        next.delete(action.id);
        return next;
      });
    }
  };

  const pendingActions = overview?.pendingActions ?? [];
  const quickChips = (() => {
    if (!seeds) return [];
    const seen = new Set<string>();
    const out: Array<{ seedType: AiDiscoverySeedType; value: string; label: string }> = [];
    for (const a of seeds.artists.slice(0, 4)) {
      seen.add(a.value.toLowerCase());
      out.push({ seedType: 'artist', value: a.value, label: a.label });
    }
    for (const t of seeds.suggestedTopics) {
      if (seen.has(t.value.toLowerCase())) continue;
      seen.add(t.value.toLowerCase());
      out.push({ seedType: t.seedType, value: t.value, label: t.value });
      if (out.length >= 8) break;
    }
    return out;
  })();

  if (loading && !overview) {
    return (
      <div
        className="flex items-center justify-center py-24 text-sm"
        style={{ color: 'var(--text-secondary)' }}
      >
        <Loader2 className="mr-2.5 h-5 w-5 animate-spin" style={{ color: 'var(--accent)' }} />
        Đang tải Trợ lý...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      {/* Calm Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Trợ lý</h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            {overview?.latestDigest?.summary ??
              'Tự động sắp xếp Trang chủ, làm mới playlist mỗi ngày và tìm thêm bài hay cho kho nhạc của bạn.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={refreshingToday}
            onClick={() => void handleRefreshToday()}
            className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition hover:border-[var(--accent)] disabled:opacity-50"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {refreshingToday ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Làm mới hôm nay
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex h-9 w-9 items-center justify-center rounded-full border transition hover:border-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
            title="Cài đặt AI Provider"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* SECTION 1: COMPACT ASSISTANT INBOX (ONLY SHOWN WHEN THERE ARE PENDING ITEMS) */}
      {pendingActions.length > 0 && (
        <section className="space-y-3">
          <h3
            className="text-sm font-bold tracking-tight"
            style={{ color: 'var(--text-secondary)' }}
          >
            Cần bạn duyệt ({pendingActions.length})
          </h3>
          <div
            className="divide-y overflow-hidden rounded-2xl border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {pendingActions.map((act) => {
              const busy = busyActionIds.has(act.id);
              return (
                <div
                  key={act.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="min-w-0 flex-1 text-sm">
                    <span className="mr-2 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                      {ACTION_LABELS[act.actionType]}
                    </span>
                    <span>{act.reason}</span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleResolveAction(act, 'apply')}
                      className="inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
                      style={{
                        backgroundColor: 'var(--accent)',
                        color: 'var(--accent-contrast)',
                      }}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Đồng ý
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleResolveAction(act, 'dismiss')}
                      className="rounded-full p-1.5 transition hover:bg-[var(--bg-hover)] disabled:opacity-50"
                      style={{ color: 'var(--text-muted)' }}
                      title="Bỏ qua"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* SECTION 2: FIND & ADD NEW MUSIC (CORE INTERACTIVE ASSISTANT) */}
      <section className="space-y-4">
        <div>
          <h3 className="text-base font-bold tracking-tight">Tìm & thêm nhạc mới</h3>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
            Chọn ca sĩ, nhạc sĩ hoặc gõ chủ đề — trợ lý sẽ lọc bài bạn chưa có và chuẩn bị sẵn nguồn
            để bạn bấm thêm.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleDiscover('artist');
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
              placeholder="Ví dụ: Vũ., Hà Anh Tuấn, Trịnh Công Sơn, Acoustic Đêm mưa..."
              className="w-full rounded-full border py-3 pr-4 pl-11 text-sm outline-none transition focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <button
            type="submit"
            disabled={searching}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-5 py-3 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            {searching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {searching ? 'Đang tìm...' : 'Tìm kiếm'}
          </button>
        </form>

        {/* Clean Wrapped Quick Suggestions (no clunky scrollbar) */}
        {quickChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {quickChips.map((chip) => {
              const isSelected = activeSearchLabel?.toLowerCase() === chip.value.toLowerCase();
              return (
                <button
                  key={`${chip.seedType}-${chip.value}`}
                  type="button"
                  disabled={searching}
                  onClick={() => void handleDiscover(chip.seedType, chip.value)}
                  className="rounded-full border px-3.5 py-1.5 text-xs font-medium transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
                  style={
                    isSelected
                      ? {
                          backgroundColor: 'var(--accent-soft)',
                          borderColor: 'var(--accent)',
                          color: 'var(--accent)',
                        }
                      : {
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Discovery Results Ready to Approve */}
        {searching ? (
          <div
            className="flex items-center justify-center gap-2.5 rounded-2xl border py-14 text-xs"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Loader2 className="h-4 w-4 animate-spin" style={{ color: 'var(--accent)' }} />
            <span>
              Đang tìm bài hay còn thiếu cho <strong>{activeSearchLabel}</strong>...
            </span>
          </div>
        ) : discoveryItems.length > 0 ? (
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
              <div className="flex items-center gap-3">
                {activeSearchLabel && (
                  <span className="font-semibold">
                    Gợi ý cho "{activeSearchLabel}" ({discoveryItems.length})
                  </span>
                )}
                {discoveryItems.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (checkedIds.size === discoveryItems.length) {
                        setCheckedIds(new Set());
                      } else {
                        setCheckedIds(new Set(discoveryItems.map((d) => d.id)));
                      }
                    }}
                    className="font-medium hover:underline"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {checkedIds.size === discoveryItems.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                  </button>
                )}
              </div>

              {checkedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => void handleApproveBatch()}
                  className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Thêm {checkedIds.size} bài đã chọn
                </button>
              )}
            </div>

            <div
              className="divide-y overflow-hidden rounded-2xl border"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {discoveryItems.map((item) => {
                const chosenIdx = selectedCandidateMap[item.id] ?? item.selectedCandidateIdx ?? 0;
                const activeCandidate = item.candidates[chosenIdx];
                const isChecked = checkedIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    className="flex flex-col gap-3 p-4 transition hover:bg-[var(--bg-hover)] sm:flex-row sm:items-center sm:justify-between"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3.5">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          setCheckedIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(item.id);
                            else next.delete(item.id);
                            return next;
                          });
                        }}
                        className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                      />

                      {activeCandidate?.thumbnailUrl ? (
                        <img
                          src={activeCandidate.thumbnailUrl}
                          alt={item.title}
                          className="h-12 w-12 shrink-0 rounded-xl object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div
                          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white"
                          style={{ background: getArtworkGradient(item.id) }}
                        >
                          <Compass className="h-5 w-5 opacity-85" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">{item.title}</p>
                        <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                          {item.artistName}
                          {activeCandidate?.durationSec
                            ? ` · ${formatSec(activeCandidate.durationSec)}`
                            : ''}
                          {activeCandidate?.channel ? ` · ${activeCandidate.channel}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 pl-7 sm:pl-0">
                      {item.candidates.length > 1 && (
                        <select
                          value={chosenIdx}
                          onChange={(e) =>
                            setSelectedCandidateMap((prev) => ({
                              ...prev,
                              [item.id]: Number(e.target.value),
                            }))
                          }
                          className="rounded-lg border px-2 py-1.5 text-[11px] outline-none"
                          style={{
                            backgroundColor: 'var(--bg-canvas)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                          title="Đổi nguồn phát"
                        >
                          {item.candidates.map((cand, idx) => (
                            <option key={cand.url} value={idx}>
                              Bản #{idx + 1}
                              {cand.durationSec ? ` (${formatSec(cand.durationSec)})` : ''}
                            </option>
                          ))}
                        </select>
                      )}

                      {activeCandidate && (
                        <a
                          href={activeCandidate.url}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg p-1.5 opacity-60 transition hover:bg-[var(--bg-elevated)] hover:opacity-100"
                          title="Mở link gốc"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleApproveItem(item)}
                        className="inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold transition hover:opacity-90"
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-contrast)',
                        }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Thêm
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDismissItem(item.id)}
                        className="rounded-full p-1.5 transition hover:bg-[var(--bg-elevated)]"
                        style={{ color: 'var(--text-muted)' }}
                        title="Bỏ qua"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div
            className="rounded-2xl border py-12 text-center text-xs"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            Chọn một nghệ sĩ phía trên hoặc nhập tên bất kỳ để trợ lý tìm bài hay bạn chưa có.
          </div>
        )}
      </section>
    </div>
  );
}
