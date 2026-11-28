import {
  Check,
  CheckCheck,
  CheckCircle2,
  Compass,
  Download,
  ExternalLink,
  Inbox,
  ListMusic,
  Loader2,
  Pin,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  ThumbsDown,
  Wand2,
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

interface PlaylistOption {
  id: number;
  title: string;
}

type AssistantTab = 'overview' | 'discovery' | 'inbox';

const ACTION_LABELS: Record<AiActionItem['actionType'], string> = {
  rename_track: 'Làm sạch tên',
  enrich_metadata: 'Bổ sung thông tin',
  add_to_playlist: 'Thêm vào Playlist',
  remove_duplicate: 'Xoá bản trùng',
  archive_low_engagement: 'Giảm ưu tiên',
  fetch_missing_track: 'Tải bài còn thiếu',
};

function formatSec(sec: number | null): string {
  if (!sec || sec <= 0) return '--:--';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function AiAssistantView({
  playlists,
  onOpenPlaylist,
  onOpenSettings,
  onRefreshLibrary,
  onNotify,
}: {
  playlists: PlaylistOption[];
  onOpenPlaylist: (playlistId: number) => void;
  onOpenSettings: () => void;
  onRefreshLibrary: () => Promise<void> | void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [activeTab, setActiveTab] = useState<AssistantTab>('overview');
  const [overview, setOverview] = useState<AiOverviewResponse | null>(null);
  const [seeds, setSeeds] = useState<AiDiscoverySeedsResponse | null>(null);
  const [discoveryItems, setDiscoveryItems] = useState<AiDiscoveryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [runningDaily, setRunningDaily] = useState(false);
  const [runningComplete, setRunningComplete] = useState(false);
  const [runningDiscovery, setRunningDiscovery] = useState(false);

  // Discovery controls
  const [seedType, setSeedType] = useState<AiDiscoverySeedType>('artist');
  const [seedInput, setSeedInput] = useState('');
  const [platform, setPlatform] = useState<'youtube' | 'soundcloud'>('youtube');
  const [targetPlaylistId, setTargetPlaylistId] = useState<string>('');
  const [selectedCandidateMap, setSelectedCandidateMap] = useState<Record<number, number>>({});
  const [checkedDiscoveryIds, setCheckedDiscoveryIds] = useState<Set<number>>(new Set());
  const [busyActionIds, setBusyActionIds] = useState<Set<number>>(new Set());

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, sd, items] = await Promise.all([
        apiFetch<AiOverviewResponse>('/api/v2/ai/overview'),
        apiFetch<AiDiscoverySeedsResponse>('/api/v2/ai/discovery/seeds'),
        apiFetch<{ items: AiDiscoveryItem[] }>('/api/v2/ai/discovery/items'),
      ]);
      setOverview(ov);
      setSeeds(sd);
      setDiscoveryItems(items.items);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể tải dữ liệu Trợ lý AI.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRunDaily = async () => {
    setRunningDaily(true);
    try {
      const digest = await apiFetch<{ headline: string }>('/api/v2/ai/daily/run', {
        method: 'POST',
      });
      onNotify(`Daily Curator hoàn tất: ${digest.headline}`);
      await Promise.all([loadAll(), onRefreshLibrary()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể chạy Daily Curator.', 'error');
    } finally {
      setRunningDaily(false);
    }
  };

  const handleRunCollectionComplete = async () => {
    setRunningComplete(true);
    try {
      const res = await apiFetch<{
        artworkAdded: number;
        lyricsAdded: number;
        metadataUpdated: number;
        missingTrackActionsCreated: number;
        completeness: { completenessScore: number };
      }>('/api/v2/ai/collection/complete', { method: 'POST' });
      onNotify(
        `Độ hoàn thiện đạt ${res.completeness.completenessScore}% (+${res.artworkAdded} ảnh bìa, +${res.lyricsAdded} lời, +${res.metadataUpdated} metadata).`,
      );
      await Promise.all([loadAll(), onRefreshLibrary()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Hoàn thiện bộ sưu tập thất bại.', 'error');
    } finally {
      setRunningComplete(false);
    }
  };

  const handleRunDiscovery = async (customType?: AiDiscoverySeedType, customValue?: string) => {
    const chosenType = customType ?? seedType;
    const chosenValue = (customValue ?? seedInput).trim();
    if (!chosenValue) {
      onNotify('Hãy chọn một nghệ sĩ / chủ đề hoặc nhập tên để AI tìm bài mới.', 'error');
      return;
    }
    setSeedType(chosenType);
    setSeedInput(chosenValue);
    setRunningDiscovery(true);
    try {
      const res = await apiFetch<{ items: AiDiscoveryItem[] }>('/api/v2/ai/discovery/run', {
        method: 'POST',
        body: JSON.stringify({
          seedType: chosenType,
          seedValue: chosenValue,
          platform,
          limit: 6,
        }),
      });
      if (res.items.length === 0) {
        onNotify(`Không tìm thấy thêm bài mới cho "${chosenValue}".`);
      } else {
        onNotify(`Tìm thấy ${res.items.length} bài mới cho "${chosenValue}" sẵn sàng duyệt tải.`);
      }
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Khám phá AI thất bại.', 'error');
    } finally {
      setRunningDiscovery(false);
    }
  };

  const handleApproveDiscovery = async (item: AiDiscoveryItem) => {
    const candidateIndex = selectedCandidateMap[item.id] ?? item.selectedCandidateIdx ?? 0;
    try {
      await apiFetch(`/api/v2/ai/discovery/items/${item.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          candidateIndex,
          ...(targetPlaylistId ? { targetPlaylistId: Number(targetPlaylistId) } : {}),
        }),
      });
      onNotify(`Đang tải "${item.artistName} - ${item.title}" về thư viện.`);
      setCheckedDiscoveryIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
      await Promise.all([loadAll(), onRefreshLibrary()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Không thể duyệt tải bài này.', 'error');
    }
  };

  const handleBatchApprove = async () => {
    const ids = [...checkedDiscoveryIds];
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
            ...(targetPlaylistId ? { targetPlaylistId: Number(targetPlaylistId) } : {}),
          }),
        },
      );
      onNotify(`Đang tải ${res.approvedCount} bài đã chọn về Sonara.`);
      setCheckedDiscoveryIds(new Set());
      await Promise.all([loadAll(), onRefreshLibrary()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Duyệt hàng loạt thất bại.', 'error');
    }
  };

  const handleDismissDiscovery = async (itemId: number) => {
    await apiFetch(`/api/v2/ai/discovery/items/${itemId}/dismiss`, { method: 'POST' });
    setDiscoveryItems((prev) => prev.filter((d) => d.id !== itemId));
    setCheckedDiscoveryIds((prev) => {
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
        mode === 'apply'
          ? `Đã áp dụng: ${ACTION_LABELS[action.actionType]}.`
          : 'Đã bỏ qua đề xuất.',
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

  const handleTrackFeedback = async (trackId: number, feedback: 'pin' | 'unpin' | 'demote') => {
    await apiFetch(`/api/v2/ai/tracks/${trackId}/feedback`, {
      method: 'POST',
      body: JSON.stringify({ feedback }),
    });
    onNotify(
      feedback === 'pin'
        ? 'Đã ghim bài hát lên Trang chủ.'
        : feedback === 'unpin'
          ? 'Đã bỏ ghim bài hát.'
          : 'AI sẽ giảm hiển thị bài này trong 14 ngày.',
    );
    await Promise.all([loadAll(), onRefreshLibrary()]);
  };

  const pendingDiscovery = discoveryItems.filter((d) => d.status === 'pending');
  const pendingActions = overview?.pendingActions ?? [];
  const completeness = overview?.completeness;

  // Merge library artists + top suggested topics cleanly into one compact strip (deduped, max 10)
  const quickChips = (() => {
    if (!seeds) return [];
    const seen = new Set<string>();
    const out: Array<{
      seedType: AiDiscoverySeedType;
      value: string;
      label: string;
      count: number;
    }> = [];
    for (const a of seeds.artists.slice(0, 5)) {
      seen.add(a.value.toLowerCase());
      out.push({ seedType: 'artist', value: a.value, label: a.label, count: a.trackCount });
    }
    for (const t of seeds.suggestedTopics) {
      if (seen.has(t.value.toLowerCase())) continue;
      seen.add(t.value.toLowerCase());
      out.push({ seedType: t.seedType, value: t.value, label: t.value, count: 0 });
      if (out.length >= 10) break;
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
        Đang tải Trợ lý AI...
      </div>
    );
  }

  return (
    <div className="space-y-7">
      {/* Clean Minimal Header + Segmented Tabs */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Trợ lý AI</h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Quản lý kho nhạc tự động, gợi ý bài còn thiếu và tối ưu Trang chủ theo gu nghe của bạn.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Segmented 3-Tab Pill Switcher */}
          <div
            className="inline-flex rounded-full border p-1 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {(
              [
                ['overview', 'Tổng quan', Sparkles, 0],
                ['discovery', 'Khám phá', Compass, pendingDiscovery.length],
                ['inbox', 'Duyệt & Đánh giá', Inbox, pendingActions.length],
              ] as const
            ).map(([id, label, Icon, badge]) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition"
                  style={
                    active
                      ? { backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }
                      : { color: 'var(--text-secondary)' }
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                  {badge > 0 && (
                    <span
                      className="rounded-full px-1.5 py-0.2 text-[10px] font-bold tabular-nums"
                      style={
                        active
                          ? { backgroundColor: 'rgba(0,0,0,0.2)', color: 'var(--accent-contrast)' }
                          : { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                      }
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex h-9 w-9 items-center justify-center rounded-full border transition hover:border-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
            title="Cài đặt AI Providers"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* ========================================================== */}
      {/* TAB 1: TỔNG QUAN (CALM EXECUTIVE DASHBOARD) */}
      {/* ========================================================== */}
      {activeTab === 'overview' && (
        <div className="space-y-8">
          {/* Hero Digest + Quick Actions */}
          <section
            className="rounded-3xl border p-6 sm:p-7"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-2xl space-y-2">
                <p className="text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                  Bản tin hằng ngày
                  {overview?.latestDigest ? ` · ${overview.latestDigest.digestDate}` : ''}
                </p>
                <h3 className="text-xl font-extrabold tracking-tight">
                  {overview?.latestDigest?.headline ?? 'Sẵn sàng tổng hợp thư viện của bạn'}
                </h3>
                <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {overview?.latestDigest?.summary ??
                    'Nhấn "Cập nhật Daily Curator" để AI học gu nghe gần đây, làm mới 4 Daily Mix và sắp xếp lại Trang chủ theo khung giờ.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={runningDaily}
                  onClick={() => void handleRunDaily()}
                  className="inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                >
                  {runningDaily ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  Cập nhật Daily Curator
                </button>
                <button
                  type="button"
                  disabled={runningComplete}
                  onClick={() => void handleRunCollectionComplete()}
                  className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2.5 text-xs font-semibold transition hover:border-[var(--accent)] disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  {runningComplete ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  Hoàn thiện kho nhạc
                </button>
              </div>
            </div>

            {/* Subtle Inline Completeness & Taste Bar */}
            <div
              className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t pt-5"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
                <div className="flex items-center gap-2">
                  <span style={{ color: 'var(--text-muted)' }}>Độ hoàn thiện</span>
                  <span
                    className="text-base font-extrabold tabular-nums"
                    style={{ color: 'var(--accent)' }}
                  >
                    {completeness?.completenessScore ?? 0}%
                  </span>
                </div>
                <span style={{ color: 'var(--text-secondary)' }}>
                  Metadata <strong>{completeness?.metadataCoverage ?? 0}%</strong>
                </span>
                <span style={{ color: 'var(--text-secondary)' }}>
                  Ảnh bìa <strong>{completeness?.artworkCoverage ?? 0}%</strong>
                </span>
                <span style={{ color: 'var(--text-secondary)' }}>
                  Lời đồng bộ <strong>{completeness?.lyricsCoverage ?? 0}%</strong>
                </span>
                <span style={{ color: 'var(--text-secondary)' }}>
                  Phân loại AI <strong>{completeness?.reviewCoverage ?? 0}%</strong>
                </span>
              </div>

              {(pendingActions.length > 0 || pendingDiscovery.length > 0) && (
                <div className="flex items-center gap-3 text-xs font-semibold">
                  {pendingActions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('inbox')}
                      className="hover:underline"
                      style={{ color: 'var(--accent)' }}
                    >
                      {pendingActions.length} đề xuất chờ duyệt →
                    </button>
                  )}
                  {pendingDiscovery.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('discovery')}
                      className="hover:underline"
                      style={{ color: 'var(--accent)' }}
                    >
                      {pendingDiscovery.length} bài khám phá mới →
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Daily Mixes Visual Row */}
          {overview && overview.dailyMixes.length > 0 && (
            <section className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold tracking-tight">Daily Mixes hôm nay</h3>
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Tự làm mới hằng ngày theo khung giờ
                </span>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {overview.dailyMixes.map((mix) => (
                  <button
                    key={mix.id}
                    type="button"
                    onClick={() => onOpenPlaylist(mix.id)}
                    className="group rounded-2xl border p-3.5 text-left transition hover:border-[var(--border-strong)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div
                      className="mb-3 flex aspect-square w-full items-center justify-center rounded-xl text-white transition group-hover:scale-[1.02]"
                      style={{ background: getArtworkGradient(mix.id + 23) }}
                    >
                      <ListMusic className="h-8 w-8 opacity-90" />
                    </div>
                    <p className="truncate text-sm font-bold">{mix.title}</p>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {mix.trackCount} bài hát
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Taste Profile — Clean Single Strip */}
          {overview?.tasteProfile.summary && (
            <section
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border px-5 py-4"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="max-w-2xl">
                <p className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                  HỒ SƠ GU ÂM NHẠC
                </p>
                <p className="mt-1 text-sm" style={{ color: 'var(--text-primary)' }}>
                  {overview.tasteProfile.summary}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[...overview.tasteProfile.topGenres, ...overview.tasteProfile.topMoods]
                  .slice(0, 5)
                  .map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full px-3 py-1 text-xs font-medium"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {tag}
                    </span>
                  ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ========================================================== */}
      {/* TAB 2: KHÁM PHÁ AI (FOCUSED DISCOVERY WORKSPACE) */}
      {/* ========================================================== */}
      {activeTab === 'discovery' && (
        <div className="space-y-6">
          {/* Single Clean Search Box */}
          <section
            className="space-y-4 rounded-3xl border p-5 sm:p-6"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleRunDiscovery();
              }}
              className="flex flex-wrap items-center gap-2.5"
            >
              <div className="relative min-w-[240px] flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  value={seedInput}
                  onChange={(e) => setSeedInput(e.target.value)}
                  placeholder="Nhập tên ca sĩ, nhạc sĩ hoặc chủ đề (vd: Vũ., Hà Anh Tuấn, Trịnh Công Sơn)..."
                  className="w-full rounded-full border py-2.5 pr-4 pl-11 text-sm outline-none transition focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <select
                value={seedType}
                onChange={(e) => setSeedType(e.target.value as AiDiscoverySeedType)}
                className="rounded-full border px-3.5 py-2.5 text-xs font-semibold outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <option value="artist">Ca sĩ</option>
                <option value="composer">Tác giả / Nhạc sĩ</option>
                <option value="mood">Chủ đề / Mood</option>
              </select>

              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as 'youtube' | 'soundcloud')}
                className="rounded-full border px-3.5 py-2.5 text-xs font-semibold outline-none"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <option value="youtube">YouTube</option>
                <option value="soundcloud">SoundCloud</option>
              </select>

              <button
                type="submit"
                disabled={runningDiscovery}
                className="inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
              >
                {runningDiscovery ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {runningDiscovery ? 'Đang tìm...' : 'Tìm bài mới'}
              </button>
            </form>

            {/* Single Horizontal Scrollable Quick-Pick Strip */}
            {quickChips.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                <span className="shrink-0 text-xs" style={{ color: 'var(--text-muted)' }}>
                  Chọn nhanh:
                </span>
                {quickChips.map((chip) => (
                  <button
                    key={`${chip.seedType}-${chip.value}`}
                    type="button"
                    disabled={runningDiscovery}
                    onClick={() => void handleRunDiscovery(chip.seedType, chip.value)}
                    className="shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {chip.label}
                    {chip.count > 0 ? ` (${chip.count})` : ''}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Discovery Results List */}
          {pendingDiscovery.length === 0 ? (
            <div
              className="flex flex-col items-center justify-center rounded-3xl border py-16 text-center"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            >
              <Compass className="mb-3 h-9 w-9 opacity-35" />
              <p className="text-sm font-semibold">Chưa có danh sách bài khám phá chờ duyệt</p>
              <p className="mt-1 max-w-md text-xs" style={{ color: 'var(--text-muted)' }}>
                Chọn một ca sĩ ở hàng gợi ý trên hoặc nhập tên bất kỳ. AI sẽ lọc bài bạn chưa có và
                tìm sẵn nguồn YouTube / SoundCloud chất lượng cao để bạn bấm duyệt tải.
              </p>
            </div>
          ) : (
            <section className="space-y-3">
              {/* Subtle Batch Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-1">
                <div className="flex items-center gap-3 text-xs">
                  <span className="font-bold">Chờ duyệt tải ({pendingDiscovery.length})</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (checkedDiscoveryIds.size === pendingDiscovery.length) {
                        setCheckedDiscoveryIds(new Set());
                      } else {
                        setCheckedDiscoveryIds(new Set(pendingDiscovery.map((d) => d.id)));
                      }
                    }}
                    className="font-medium hover:underline"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {checkedDiscoveryIds.size === pendingDiscovery.length
                      ? 'Bỏ chọn hết'
                      : 'Chọn tất cả'}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  {playlists.length > 0 && (
                    <select
                      value={targetPlaylistId}
                      onChange={(e) => setTargetPlaylistId(e.target.value)}
                      className="rounded-full border px-3 py-1.5 text-xs outline-none"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <option value="">Lưu vào Thư viện</option>
                      {playlists.map((pl) => (
                        <option key={pl.id} value={pl.id}>
                          + Xếp vào: {pl.title}
                        </option>
                      ))}
                    </select>
                  )}

                  {checkedDiscoveryIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleBatchApprove()}
                      className="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      Tải {checkedDiscoveryIds.size} bài đã chọn
                    </button>
                  )}
                </div>
              </div>

              {/* Clean Airy Result Rows */}
              <div
                className="divide-y overflow-hidden rounded-2xl border"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {pendingDiscovery.map((item) => {
                  const chosenIdx = selectedCandidateMap[item.id] ?? item.selectedCandidateIdx ?? 0;
                  const activeCandidate = item.candidates[chosenIdx];
                  const isChecked = checkedDiscoveryIds.has(item.id);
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
                            setCheckedDiscoveryIds((prev) => {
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
                          <div className="flex items-center gap-2">
                            <p className="truncate text-sm font-bold">{item.title}</p>
                            <span
                              className="shrink-0 text-[11px] font-semibold"
                              style={{ color: 'var(--accent)' }}
                            >
                              {Math.round(item.tasteMatchScore)}%
                            </span>
                          </div>
                          <p
                            className="truncate text-xs"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {item.artistName}
                            {item.releaseYear ? ` · ${item.releaseYear}` : ''}
                            {activeCandidate ? ` · ${activeCandidate.channel}` : ''}
                          </p>
                        </div>
                      </div>

                      {/* Candidate selector + Approve / Dismiss */}
                      <div className="flex shrink-0 flex-wrap items-center gap-2 pl-7 sm:pl-0">
                        {item.candidates.length > 0 && (
                          <div className="flex items-center gap-1">
                            <select
                              value={chosenIdx}
                              onChange={(e) =>
                                setSelectedCandidateMap((prev) => ({
                                  ...prev,
                                  [item.id]: Number(e.target.value),
                                }))
                              }
                              className="max-w-[160px] rounded-lg border px-2 py-1.5 text-[11px] outline-none"
                              style={{
                                backgroundColor: 'var(--bg-canvas)',
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-secondary)',
                              }}
                              title="Đổi bản ứng viên YouTube / SoundCloud"
                            >
                              {item.candidates.map((cand, idx) => (
                                <option key={cand.url} value={idx}>
                                  Bản #{idx + 1} · {formatSec(cand.durationSec)}
                                </option>
                              ))}
                            </select>
                            {activeCandidate && (
                              <a
                                href={activeCandidate.url}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-lg p-1.5 opacity-60 transition hover:bg-[var(--bg-elevated)] hover:opacity-100"
                                title="Xem thử nguồn gốc"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleApproveDiscovery(item)}
                          className="inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold transition hover:opacity-90"
                          style={{
                            backgroundColor: 'var(--accent)',
                            color: 'var(--accent-contrast)',
                          }}
                        >
                          <Download className="h-3.5 w-3.5" />
                          Tải về
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDismissDiscovery(item.id)}
                          className="rounded-full p-1.5 transition hover:bg-[var(--bg-elevated)]"
                          style={{ color: 'var(--text-muted)' }}
                          title="Bỏ qua (không gợi ý lại)"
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
        </div>
      )}

      {/* ========================================================== */}
      {/* TAB 3: DUYỆT & ĐÁNH GIÁ (CLEAN LIST ROWS) */}
      {/* ========================================================== */}
      {activeTab === 'inbox' && (
        <div className="space-y-8">
          {/* Pending 1-Click Actions */}
          <section className="space-y-3">
            <h3 className="text-base font-bold">Đề xuất chờ duyệt ({pendingActions.length})</h3>

            {pendingActions.length === 0 ? (
              <div
                className="flex items-center gap-2.5 rounded-2xl border px-4 py-3.5 text-xs"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                Không có đề xuất nào đang chờ xử lý. Thư viện của bạn đang gọn gàng.
              </div>
            ) : (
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
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <div className="min-w-0 flex-1">
                        <span
                          className="mr-2 inline-block rounded-md px-2 py-0.5 text-[10px] font-bold"
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          {ACTION_LABELS[act.actionType]}
                        </span>
                        <span className="text-sm">{act.reason}</span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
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
                          Áp dụng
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
            )}
          </section>

          {/* Clean Spotify-Style Track Review List */}
          <section className="space-y-3">
            <h3 className="text-base font-bold">
              Đánh giá & Xếp hạng bài hát ({overview?.recentReviews.length ?? 0})
            </h3>

            {!overview || overview.recentReviews.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Chưa có bài hát nào được đánh giá. Chuyển sang tab Tổng quan và bấm "Cập nhật Daily
                Curator".
              </p>
            ) : (
              <div
                className="divide-y overflow-hidden rounded-2xl border"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {overview.recentReviews.slice(0, 20).map((rev) => (
                  <div
                    key={rev.trackId}
                    className="flex items-center justify-between gap-4 px-4 py-3 transition hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-semibold">
                          {rev.trackTitle ?? `Bài hát #${rev.trackId}`}
                        </p>
                        {rev.homepagePin && (
                          <span className="shrink-0 text-[10px] font-bold text-amber-400">
                            · Đã ghim
                          </span>
                        )}
                      </div>
                      <p
                        className="mt-0.5 truncate text-xs"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {rev.summary}
                      </p>
                    </div>

                    <div className="hidden shrink-0 items-center gap-1.5 md:flex">
                      {rev.moods.slice(0, 2).map((m) => (
                        <span
                          key={`${rev.trackId}-${m}`}
                          className="rounded-full px-2.5 py-0.5 text-[11px]"
                          style={{
                            backgroundColor: 'var(--bg-elevated)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {m}
                        </span>
                      ))}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className="w-10 text-right text-xs font-bold tabular-nums"
                        style={{ color: 'var(--accent)' }}
                        title={`Điểm ưu tiên ${Math.round(rev.priorityScore)} · Hợp gu ${Math.round(rev.tasteMatchScore)}%`}
                      >
                        {Math.round(rev.priorityScore)}đ
                      </span>

                      <button
                        type="button"
                        onClick={() =>
                          void handleTrackFeedback(rev.trackId, rev.homepagePin ? 'unpin' : 'pin')
                        }
                        className="rounded-lg p-1.5 transition hover:bg-[var(--bg-elevated)]"
                        style={{ color: rev.homepagePin ? 'var(--accent)' : 'var(--text-muted)' }}
                        title={rev.homepagePin ? 'Bỏ ghim Trang chủ' : 'Ghim lên Trang chủ'}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleTrackFeedback(rev.trackId, 'demote')}
                        className="rounded-lg p-1.5 transition hover:bg-[var(--bg-elevated)]"
                        style={{ color: 'var(--text-muted)' }}
                        title="Ít hiện bài này (14 ngày)"
                      >
                        <ThumbsDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
