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
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AiActionItem,
  AiDiscoveryItem,
  AiDiscoverySeed,
  AiDiscoverySeedType,
  AiDiscoverySeedsResponse,
  AiOverviewResponse,
} from '../api/aiTypes.js';
import { apiFetch } from '../api/client.js';
import { getArtworkGradient } from '../themes.js';

const ACTION_LABELS: Record<AiActionItem['actionType'], string> = {
  rename_track: 'Đổi tên',
  enrich_metadata: 'Bổ sung thông tin',
  add_to_playlist: 'Thêm vào Playlist',
  remove_duplicate: 'Bài trùng',
  archive_low_engagement: 'Giảm ưu tiên',
  fetch_missing_track: 'Gợi ý bổ sung',
};

function formatDurationMsShort(ms: unknown): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '';
  const totalSec = Math.round(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const SEED_KIND_LABELS: Record<AiDiscoverySeedType, string> = {
  artist: 'Ca sĩ',
  composer: 'Nhạc sĩ',
  mood: 'Chủ đề',
  daily_taste: 'Hợp gu',
};

function normalizeVi(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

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
  const [catalogSeeds, setCatalogSeeds] = useState<AiDiscoverySeed[]>([]);
  const [suggestions, setSuggestions] = useState<AiDiscoverySeed[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const [discoveryItems, setDiscoveryItems] = useState<AiDiscoveryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshingToday, setRefreshingToday] = useState(false);
  const [searching, setSearching] = useState(false);

  const [seedInput, setSeedInput] = useState('');
  const [activeSearchLabel, setActiveSearchLabel] = useState<string | null>(null);
  const [selectedCandidateMap, setSelectedCandidateMap] = useState<Record<number, number>>({});
  const [checkedIds, setCheckedIds] = useState<Set<number>>(new Set());
  const [busyActionIds, setBusyActionIds] = useState<Set<number>>(new Set());
  const [showAllActions, setShowAllActions] = useState(false);
  const [batchActionBusy, setBatchActionBusy] = useState(false);

  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, sd, items] = await Promise.all([
        apiFetch<AiOverviewResponse>('/api/v2/ai/overview'),
        apiFetch<AiDiscoverySeedsResponse>('/api/v2/ai/discovery/seeds?limit=150'),
        apiFetch<{ items: AiDiscoveryItem[] }>('/api/v2/ai/discovery/items?status=pending'),
      ]);
      setOverview(ov);
      const allSeeds = sd.items?.length ? sd.items : sd.suggestedTopics;
      setCatalogSeeds(allSeeds);
      setSuggestions(allSeeds.slice(0, 10));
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

  // Close auto-suggestion dropdown on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Instant local filter + live server auto-suggestion lookup from `music_catalog_seeds`
  useEffect(() => {
    const q = seedInput.trim();
    const normQ = normalizeVi(q);

    if (!normQ) {
      setSuggestions(catalogSeeds.slice(0, 10));
      setHighlightedIdx(-1);
      return;
    }

    const localMatches = catalogSeeds
      .filter((s) => {
        const normName = normalizeVi(s.label);
        const normSub = s.subtitle ? normalizeVi(s.subtitle) : '';
        return normName.includes(normQ) || normSub.includes(normQ);
      })
      .slice(0, 10);
    setSuggestions(localMatches);
    setHighlightedIdx(-1);

    const timer = window.setTimeout(() => {
      void apiFetch<AiDiscoverySeedsResponse>(
        `/api/v2/ai/discovery/seeds?q=${encodeURIComponent(q)}&limit=10`,
      )
        .then((res) => {
          if (res.items?.length) setSuggestions(res.items.slice(0, 10));
        })
        .catch(() => {});
    }, 140);

    return () => window.clearTimeout(timer);
  }, [seedInput, catalogSeeds]);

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

  const handleDiscover = async (seedType?: AiDiscoverySeedType, rawValue?: string) => {
    const query = (rawValue ?? seedInput).trim();
    if (!query) {
      onNotify('Hãy chọn ca sĩ, nhạc sĩ trong gợi ý hoặc gõ tên bất kỳ.', 'error');
      return;
    }

    // Infer seedType from `music_catalog_seeds` when user submits via Enter/button
    const exactSeed = catalogSeeds.find((s) => normalizeVi(s.value) === normalizeVi(query));
    const resolvedType = seedType ?? exactSeed?.seedType ?? 'artist';

    setShowSuggestions(false);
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
          seedType: resolvedType,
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
        // Refresh seeds quietly so newly searched custom artist enters auto-suggestions
        void apiFetch<AiDiscoverySeedsResponse>('/api/v2/ai/discovery/seeds?limit=150')
          .then((sd) => {
            if (sd.items?.length) setCatalogSeeds(sd.items);
          })
          .catch(() => {});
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

  const handleBatchResolveActions = async (mode: 'apply_safe' | 'dismiss_all') => {
    setBatchActionBusy(true);
    try {
      const res = await apiFetch<{
        processedCount: number;
        appliedIds: number[];
        dismissedIds: number[];
      }>('/api/v2/ai/actions/resolve-batch', {
        method: 'POST',
        body: JSON.stringify({ mode }),
      });
      onNotify(
        mode === 'apply_safe'
          ? `Đã làm sạch tên ${res.appliedIds.length} bài hát.`
          : `Đã bỏ qua ${res.dismissedIds.length} đề xuất.`,
      );
      setShowAllActions(false);
      await Promise.all([loadAll(), onRefreshLibrary()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể xử lý hàng loạt.', 'error');
    } finally {
      setBatchActionBusy(false);
    }
  };

  const pendingActions = overview?.pendingActions ?? [];
  const renameActionCount = pendingActions.filter((a) => a.actionType === 'rename_track').length;
  const visibleActions = showAllActions ? pendingActions : pendingActions.slice(0, 3);
  const hiddenActionCount = Math.max(0, pendingActions.length - visibleActions.length);
  const quickChips = catalogSeeds.slice(0, 8);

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

      {/* SECTION 1: COMPACT, HIGH-PRECISION LIBRARY HYGIENE INBOX (MAX 3 BY DEFAULT) */}
      {pendingActions.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3
              className="text-sm font-bold tracking-tight"
              style={{ color: 'var(--text-secondary)' }}
            >
              Cần bạn duyệt ({pendingActions.length})
            </h3>
            <div className="flex items-center gap-2">
              {renameActionCount >= 2 && (
                <button
                  type="button"
                  disabled={batchActionBusy}
                  onClick={() => void handleBatchResolveActions('apply_safe')}
                  className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition hover:border-[var(--accent)] disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--accent)',
                  }}
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Duyệt đổi tên ({renameActionCount})
                </button>
              )}
              <button
                type="button"
                disabled={batchActionBusy}
                onClick={() => void handleBatchResolveActions('dismiss_all')}
                className="rounded-full px-2.5 py-1 text-xs font-medium transition hover:bg-[var(--bg-hover)] disabled:opacity-50"
                style={{ color: 'var(--text-muted)' }}
              >
                Bỏ qua hết
              </button>
            </div>
          </div>

          <div
            className="divide-y overflow-hidden rounded-2xl border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {visibleActions.map((act) => {
              const busy = busyActionIds.has(act.id) || batchActionBusy;
              const p = act.payload ?? {};
              const isRename = act.actionType === 'rename_track';
              const isDup = act.actionType === 'remove_duplicate';

              const currentTitle = typeof p.currentTitle === 'string' ? p.currentTitle : '';
              const suggestedTitle = typeof p.suggestedTitle === 'string' ? p.suggestedTitle : '';
              const suggestedArtist =
                typeof p.suggestedArtist === 'string' && p.suggestedArtist.trim()
                  ? p.suggestedArtist.trim()
                  : null;

              const keepTitle = typeof p.keepTitle === 'string' ? p.keepTitle : '';
              const keepQuality = typeof p.keepQuality === 'string' ? p.keepQuality : '';
              const keepDur = formatDurationMsShort(p.keepDurationMs);
              const deleteTitle = typeof p.deleteTitle === 'string' ? p.deleteTitle : '';
              const deleteQuality = typeof p.deleteQuality === 'string' ? p.deleteQuality : '';
              const deleteDur = formatDurationMsShort(p.deleteDurationMs);

              return (
                <div
                  key={act.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    {isRename && currentTitle && suggestedTitle ? (
                      <>
                        <div className="flex items-center gap-2">
                          <span
                            className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent)',
                            }}
                          >
                            {ACTION_LABELS.rename_track}
                          </span>
                          <span
                            className="truncate text-xs line-through opacity-75"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {currentTitle}
                          </span>
                        </div>
                        <p className="truncate text-sm font-semibold">
                          → {suggestedTitle}
                          {suggestedArtist && (
                            <span
                              className="ml-1.5 font-normal"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              · {suggestedArtist}
                            </span>
                          )}
                        </p>
                      </>
                    ) : isDup && keepTitle && deleteTitle ? (
                      <>
                        <div className="flex items-center gap-2">
                          <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-400">
                            {ACTION_LABELS.remove_duplicate}
                          </span>
                          <span className="truncate text-xs">
                            <span className="font-semibold text-emerald-400">Giữ:</span>{' '}
                            <span className="font-medium">{keepTitle}</span>
                            {(keepQuality || keepDur) && (
                              <span style={{ color: 'var(--text-muted)' }}>
                                {' '}
                                · {[keepQuality, keepDur].filter(Boolean).join(' · ')}
                              </span>
                            )}
                          </span>
                        </div>
                        <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                          <span className="font-semibold text-red-400">Xoá:</span> {deleteTitle}
                          {(deleteQuality || deleteDur) && (
                            <span style={{ color: 'var(--text-muted)' }}>
                              {' '}
                              · {[deleteQuality, deleteDur].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </p>
                      </>
                    ) : (
                      <div className="text-sm">
                        <span
                          className="mr-2 text-xs font-semibold"
                          style={{ color: 'var(--accent)' }}
                        >
                          {ACTION_LABELS[act.actionType]}
                        </span>
                        <span>{act.reason}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleResolveAction(act, 'apply')}
                      className="inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
                      style={{
                        backgroundColor: isDup ? 'rgba(239, 68, 68, 0.14)' : 'var(--accent)',
                        color: isDup ? '#f87171' : 'var(--accent-contrast)',
                      }}
                    >
                      <Check className="h-3.5 w-3.5" />
                      {isDup ? 'Xoá bản trùng' : 'Đồng ý'}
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

            {pendingActions.length > 3 && (
              <button
                type="button"
                onClick={() => setShowAllActions((v) => !v)}
                className="flex w-full items-center justify-center py-2.5 text-xs font-semibold transition hover:bg-[var(--bg-hover)]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {showAllActions ? 'Thu gọn' : `Xem thêm ${hiddenActionCount} mục nữa`}
              </button>
            )}
          </div>
        </section>
      )}

      {/* SECTION 2: FIND & ADD NEW MUSIC WITH DB AUTO-SUGGESTION */}
      <section className="space-y-4">
        <div>
          <h3 className="text-base font-bold tracking-tight">Tìm & thêm nhạc mới</h3>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
            Gõ vài chữ cái để chọn nhanh Ca sĩ, Nhạc sĩ hoặc Chủ đề — hỗ trợ gõ không dấu.
          </p>
        </div>

        {/* Autocomplete Search Input + Dropdown */}
        <div ref={searchBoxRef} className="relative">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (highlightedIdx >= 0 && suggestions[highlightedIdx]) {
                const picked = suggestions[highlightedIdx]!;
                void handleDiscover(picked.seedType, picked.value);
              } else {
                void handleDiscover();
              }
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
                onFocus={() => setShowSuggestions(true)}
                onChange={(e) => {
                  setSeedInput(e.target.value);
                  setShowSuggestions(true);
                }}
                onKeyDown={(e) => {
                  if (!showSuggestions || suggestions.length === 0) return;
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setHighlightedIdx((i) => (i + 1) % suggestions.length);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setHighlightedIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
                  } else if (e.key === 'Escape') {
                    setShowSuggestions(false);
                  }
                }}
                placeholder="Chọn hoặc gõ tên ca sĩ, nhạc sĩ, chủ đề (vd: vu, ha anh, trinh, mtp)..."
                className="w-full rounded-full border py-3 pr-10 pl-11 text-sm outline-none transition focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: showSuggestions ? 'var(--accent)' : 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
                autoComplete="off"
              />
              {seedInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSeedInput('');
                    setShowSuggestions(true);
                  }}
                  className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 opacity-60 hover:opacity-100"
                  title="Xoá nội dung"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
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

          {/* Auto-Suggestion Popover */}
          {showSuggestions && (suggestions.length > 0 || seedInput.trim().length > 0) && (
            <div
              className="pm-popover-enter absolute right-0 left-0 z-30 mt-2 max-h-80 origin-top overflow-y-auto rounded-2xl border p-1.5 shadow-2xl backdrop-blur-xl"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
              }}
            >
              {suggestions.map((s, idx) => {
                const active = idx === highlightedIdx;
                return (
                  <button
                    key={`${s.seedType}-${s.value}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      void handleDiscover(s.seedType, s.value);
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition"
                    style={{
                      backgroundColor: active ? 'var(--bg-active)' : undefined,
                    }}
                    onMouseEnter={() => setHighlightedIdx(idx)}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{s.label}</p>
                      {s.subtitle && (
                        <p className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {s.subtitle}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {s.trackCount > 0 && (
                        <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Có {s.trackCount} bài
                        </span>
                      )}
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {SEED_KIND_LABELS[s.seedType]}
                      </span>
                    </div>
                  </button>
                );
              })}

              {seedInput.trim() &&
                !suggestions.some((s) => normalizeVi(s.value) === normalizeVi(seedInput)) && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      void handleDiscover('artist', seedInput.trim());
                    }}
                    className="flex w-full items-center gap-2 rounded-xl border-t px-3.5 py-2.5 text-left text-xs font-semibold transition hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--accent)',
                    }}
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>Tìm trực tiếp "{seedInput.trim()}"</span>
                  </button>
                )}
            </div>
          )}
        </div>

        {/* Clean Wrapped Quick Suggestions */}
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
            className="divide-y overflow-hidden rounded-2xl border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div
              className="flex items-center gap-2 px-4 py-3 text-xs"
              style={{ color: 'var(--text-secondary)', borderColor: 'var(--border-subtle)' }}
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" style={{ color: 'var(--accent)' }} />
              <span>
                Đang tìm bài hay còn thiếu cho <strong>{activeSearchLabel}</strong>...
              </span>
            </div>
            {[0, 1, 2, 3].map((sk) => (
              <div
                key={`disc-skeleton-${sk}`}
                className="flex items-center justify-between gap-4 p-4"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex flex-1 items-center gap-3.5">
                  <div className="pm-shimmer h-12 w-12 shrink-0 rounded-xl" />
                  <div className="flex-1 space-y-2">
                    <div className="pm-shimmer h-3.5 w-48 max-w-[65%] rounded-full" />
                    <div className="pm-shimmer h-2.5 w-32 max-w-[45%] rounded-full" />
                  </div>
                </div>
                <div className="pm-shimmer h-8 w-20 shrink-0 rounded-full" />
              </div>
            ))}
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
              {discoveryItems.map((item, itemIdx) => {
                const chosenIdx = selectedCandidateMap[item.id] ?? item.selectedCandidateIdx ?? 0;
                const activeCandidate = item.candidates[chosenIdx];
                const isChecked = checkedIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    className="pm-stagger group flex flex-col gap-3 p-4 transition hover:bg-[var(--bg-hover)] sm:flex-row sm:items-center sm:justify-between"
                    style={
                      {
                        '--i': itemIdx,
                        borderColor: 'var(--border-subtle)',
                      } as React.CSSProperties
                    }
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
                        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl">
                          <img
                            src={activeCandidate.thumbnailUrl}
                            alt={item.title}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            loading="lazy"
                          />
                        </div>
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
            Gõ vài chữ cái để chọn Ca sĩ / Nhạc sĩ trong danh sách gợi ý phía trên.
          </div>
        )}
      </section>
    </div>
  );
}
