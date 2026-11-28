import {
  Check,
  CheckCheck,
  Compass,
  Download,
  ExternalLink,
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

interface PlaylistOption {
  id: number;
  title: string;
}

const ACTION_LABELS: Record<AiActionItem['actionType'], string> = {
  rename_track: 'Làm sạch tên bài',
  enrich_metadata: 'Bổ sung thông tin',
  add_to_playlist: 'Xếp vào Playlist',
  remove_duplicate: 'Xoá bản trùng lặp',
  archive_low_engagement: 'Giảm ưu tiên',
  fetch_missing_track: 'Tải mảnh ghép còn thiếu',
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
        `Hoàn thiện kho nhạc đạt ${res.completeness.completenessScore}% (+${res.artworkAdded} ảnh bìa, +${res.lyricsAdded} lời đồng bộ, +${res.metadataUpdated} metadata, +${res.missingTrackActionsCreated} gợi ý bài thiếu).`,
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
      onNotify('Hãy chọn một Ca sĩ / Tác giả / Mood hoặc nhập tên để AI phân tích.', 'error');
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
        onNotify(`Không tìm thấy thêm bài mới nào cho "${chosenValue}" (có thể bạn đã có đủ!).`);
      } else {
        onNotify(
          `AI đã tìm thấy ${res.items.length} bài hát còn thiếu cho "${chosenValue}" kèm nguồn sẵn sàng duyệt tải!`,
        );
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
      onNotify(`Đã duyệt tải "${item.artistName} - ${item.title}" vào hàng đợi Sonara!`);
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
      onNotify(`Đã duyệt & đẩy ${res.approvedCount} bài vào hàng đợi tải về Sonara!`);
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
          ? `Đã áp dụng đề xuất: ${ACTION_LABELS[action.actionType]}.`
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
        ? 'Đã ghim bài hát lên ưu tiên Trang chủ.'
        : feedback === 'unpin'
          ? 'Đã bỏ ghim bài hát.'
          : 'AI sẽ giảm hiển thị bài này trong 14 ngày tới.',
    );
    await Promise.all([loadAll(), onRefreshLibrary()]);
  };

  const pendingDiscovery = discoveryItems.filter((d) => d.status === 'pending');

  if (loading && !overview) {
    return (
      <div
        className="flex items-center justify-center py-24 text-sm"
        style={{ color: 'var(--text-secondary)' }}
      >
        <Loader2 className="mr-2.5 h-5 w-5 animate-spin" style={{ color: 'var(--accent)' }} />
        Đang tải bảng điều khiển Trợ lý AI...
      </div>
    );
  }

  const completeness = overview?.completeness;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div
            className="mb-1 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Sparkles className="h-3 w-3" />
            Sonara AI Curator · {overview?.activeProvider ?? 'heuristic'}
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            Trợ lý Âm nhạc & Khám phá AI
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Tự động phân loại bài hát, điều phối Trang chủ theo khung giờ, hoàn thiện bộ sưu tập và
            tìm nhạc mới theo Ca sĩ / Tác giả để bạn duyệt tải 1 chạm.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={runningDaily}
            onClick={() => void handleRunDaily()}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold shadow-sm transition hover:opacity-90 disabled:opacity-50"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            {runningDaily ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Chạy Daily Curator ngay
          </button>

          <button
            type="button"
            disabled={runningComplete}
            onClick={() => void handleRunCollectionComplete()}
            className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-semibold transition hover:border-[var(--accent)] disabled:opacity-50"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
          >
            {runningComplete ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Wand2 className="h-3.5 w-3.5" />
            )}
            Tự hoàn thiện thư viện
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition hover:border-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Settings className="h-3.5 w-3.5" />
            AI Providers
          </button>
        </div>
      </div>

      {/* Top Grid: Daily Digest + Collection Completeness */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section
          className="flex flex-col justify-between rounded-3xl border p-6 lg:col-span-7"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <p
              className="text-[11px] font-bold tracking-wider uppercase"
              style={{ color: 'var(--accent)' }}
            >
              Bản tin AI hằng ngày
            </p>
            <h3 className="mt-1.5 text-lg font-extrabold">
              {overview?.latestDigest?.headline ?? 'Chưa có bản tin Daily Curator nào'}
            </h3>
            <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {overview?.latestDigest?.summary ??
                'Nhấn "Chạy Daily Curator ngay" để AI học gu âm nhạc cá nhân, xếp hạng ưu tiên Trang chủ và tạo 4 Daily Mix cho bạn.'}
            </p>

            {overview?.tasteProfile.summary && (
              <div
                className="mt-4 rounded-2xl border p-3.5 text-xs"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
              >
                <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Hồ sơ gu cá nhân
                </p>
                <p className="mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {overview.tasteProfile.summary}
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {[...overview.tasteProfile.topGenres, ...overview.tasteProfile.topMoods]
                    .slice(0, 8)
                    .map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        {tag}
                      </span>
                    ))}
                </div>
              </div>
            )}
          </div>

          {overview && overview.dailyMixes.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {overview.dailyMixes.map((mix) => (
                <button
                  key={mix.id}
                  type="button"
                  onClick={() => onOpenPlaylist(mix.id)}
                  className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition hover:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <Sparkles className="h-3 w-3" style={{ color: 'var(--accent)' }} />
                  {mix.title} ({mix.trackCount})
                </button>
              ))}
            </div>
          )}
        </section>

        <section
          className="rounded-3xl border p-6 lg:col-span-5"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between">
            <div>
              <p
                className="text-[11px] font-bold tracking-wider uppercase"
                style={{ color: 'var(--text-muted)' }}
              >
                Độ hoàn thiện bộ sưu tập
              </p>
              <p
                className="mt-1 text-3xl font-extrabold tabular-nums"
                style={{ color: 'var(--accent)' }}
              >
                {completeness?.completenessScore ?? 0}%
              </p>
            </div>
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              {completeness?.totalTracks ?? 0} bài sẵn sàng
            </span>
          </div>

          <div className="mt-4 space-y-3">
            {[
              {
                label: 'Nghệ sĩ / Thể loại / Năm (Metadata)',
                pct: completeness?.metadataCoverage ?? 0,
              },
              { label: 'Ảnh bìa HD (Artwork)', pct: completeness?.artworkCoverage ?? 0 },
              { label: 'Lời bài hát đồng bộ (.lrc)', pct: completeness?.lyricsCoverage ?? 0 },
              { label: 'Đã phân loại & chấm điểm AI', pct: completeness?.reviewCoverage ?? 0 },
            ].map((row) => (
              <div key={row.label}>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span style={{ color: 'var(--text-secondary)' }}>{row.label}</span>
                  <span className="font-bold tabular-nums">{row.pct}%</span>
                </div>
                <div
                  className="h-2 overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--bg-canvas)' }}
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${row.pct}%`, backgroundColor: 'var(--accent)' }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* ========================================================== */}
      {/* AI DISCOVERY STUDIO (SEED PICKER + AUTO-SEARCH + APPROVE) */}
      {/* ========================================================== */}
      <section
        className="space-y-5 rounded-3xl border p-6"
        style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-2xl"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">Chế độ Khám phá AI (AI Discovery)</h3>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Chọn Ca sĩ / Nhạc sĩ / Mood → AI lọc bài bạn chưa có → Tự tìm nguồn
                YouTube/SoundCloud chất lượng cao → Bạn tick duyệt tải 1 chạm.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            {(['youtube', 'soundcloud'] as const).map((plat) => (
              <button
                key={plat}
                type="button"
                onClick={() => setPlatform(plat)}
                className="rounded-full border px-3 py-1 font-semibold capitalize transition"
                style={
                  platform === plat
                    ? {
                        borderColor: 'var(--accent)',
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent)',
                      }
                    : { borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }
                }
              >
                {plat === 'youtube' ? 'YouTube' : 'SoundCloud'}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Seed Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleRunDiscovery();
          }}
          className="flex flex-wrap gap-2"
        >
          <select
            value={seedType}
            onChange={(e) => setSeedType(e.target.value as AiDiscoverySeedType)}
            className="rounded-xl border px-3 py-2.5 text-xs font-semibold outline-none"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="artist">Ca sĩ</option>
            <option value="composer">Tác giả / Nhạc sĩ</option>
            <option value="mood">Mood / Chủ đề</option>
            <option value="daily_taste">Theo gu cá nhân</option>
          </select>

          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
              placeholder="Nhập tên ca sĩ, nhạc sĩ hoặc chủ đề (vd: Vũ., Trịnh Công Sơn, Acoustic Đêm mưa)..."
              className="w-full rounded-xl border py-2.5 pr-4 pl-10 text-xs outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <button
            type="submit"
            disabled={runningDiscovery}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            {runningDiscovery ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {runningDiscovery ? 'AI đang tìm nguồn...' : 'Phân tích & Tìm nguồn'}
          </button>
        </form>

        {/* Quick Seed Chips from Library Artists & Curated Topics */}
        {seeds && (
          <div className="space-y-2.5">
            {seeds.artists.length > 0 && (
              <div>
                <p
                  className="mb-1.5 text-[11px] font-bold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Nghệ sĩ trong kho nhạc của bạn
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {seeds.artists.slice(0, 12).map((s) => (
                    <button
                      key={`art-${s.value}`}
                      type="button"
                      disabled={runningDiscovery}
                      onClick={() => void handleRunDiscovery('artist', s.value)}
                      className="rounded-full border px-3 py-1 text-xs font-medium transition hover:border-[var(--accent)]"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      {s.label} <span style={{ color: 'var(--text-muted)' }}>({s.trackCount})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <p
                className="mb-1.5 text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Gợi ý khám phá nhanh
              </p>
              <div className="flex flex-wrap gap-1.5">
                {seeds.suggestedTopics.map((s) => (
                  <button
                    key={`topic-${s.value}`}
                    type="button"
                    disabled={runningDiscovery}
                    onClick={() => void handleRunDiscovery(s.seedType, s.value)}
                    className="rounded-full border px-3 py-1 text-xs font-medium transition hover:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    + {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Pending Discovery Candidates List */}
        {pendingDiscovery.length > 0 && (
          <div className="space-y-3 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold">
                  Đang chờ bạn duyệt tải ({pendingDiscovery.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (checkedDiscoveryIds.size === pendingDiscovery.length) {
                      setCheckedDiscoveryIds(new Set());
                    } else {
                      setCheckedDiscoveryIds(new Set(pendingDiscovery.map((d) => d.id)));
                    }
                  }}
                  className="text-[11px] font-semibold underline"
                  style={{ color: 'var(--accent)' }}
                >
                  {checkedDiscoveryIds.size === pendingDiscovery.length
                    ? 'Bỏ chọn tất cả'
                    : 'Chọn tất cả'}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {playlists.length > 0 && (
                  <select
                    value={targetPlaylistId}
                    onChange={(e) => setTargetPlaylistId(e.target.value)}
                    className="rounded-xl border px-2.5 py-1.5 text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="">Tự lưu vào Thư viện</option>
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
                    className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-contrast)' }}
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Duyệt & Tải ({checkedDiscoveryIds.size}) bài đã chọn
                  </button>
                )}
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {pendingDiscovery.map((item) => {
                const chosenIdx = selectedCandidateMap[item.id] ?? item.selectedCandidateIdx ?? 0;
                const activeCandidate = item.candidates[chosenIdx];
                const isChecked = checkedDiscoveryIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border p-4"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: isChecked ? 'var(--accent)' : 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-start gap-3">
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
                        className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
                      />

                      {activeCandidate?.thumbnailUrl && (
                        <img
                          src={activeCandidate.thumbnailUrl}
                          alt={item.title}
                          className="h-14 w-14 shrink-0 rounded-xl object-cover"
                          loading="lazy"
                        />
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-bold">{item.title}</p>
                          <span
                            className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold"
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent)',
                            }}
                          >
                            {Math.round(item.tasteMatchScore)}% hợp gu
                          </span>
                        </div>
                        <p
                          className="truncate text-xs font-medium"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {item.artistName}
                          {item.albumName ? ` · ${item.albumName}` : ''}
                          {item.releaseYear ? ` (${item.releaseYear})` : ''}
                        </p>
                        <p
                          className="mt-1 text-[11px] leading-relaxed"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {item.reason}
                        </p>
                      </div>
                    </div>

                    {/* Top 3 YouTube/SoundCloud candidate switcher */}
                    {item.candidates.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap gap-1">
                          {item.candidates.map((cand, idx) => (
                            <button
                              key={cand.url}
                              type="button"
                              onClick={() =>
                                setSelectedCandidateMap((prev) => ({ ...prev, [item.id]: idx }))
                              }
                              className="rounded-lg border px-2 py-1 text-[10px] font-semibold transition"
                              style={
                                chosenIdx === idx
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
                              Bản #{idx + 1} · {formatSec(cand.durationSec)}
                            </button>
                          ))}
                        </div>
                        {activeCandidate && (
                          <div
                            className="flex items-center justify-between gap-2 text-[11px]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <span className="truncate">
                              {activeCandidate.channel} — {activeCandidate.title}
                            </span>
                            <a
                              href={activeCandidate.url}
                              target="_blank"
                              rel="noreferrer"
                              className="shrink-0 opacity-70 hover:opacity-100"
                              title="Mở link nguồn"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        )}
                      </div>
                    )}

                    <div
                      className="flex items-center justify-end gap-2 border-t pt-2.5"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <button
                        type="button"
                        onClick={() => void handleDismissDiscovery(item.id)}
                        className="inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium transition hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                      >
                        <X className="h-3.5 w-3.5" />
                        Bỏ qua
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleApproveDiscovery(item)}
                        className="inline-flex items-center gap-1 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition hover:opacity-90"
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-contrast)',
                        }}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Duyệt & Tải
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* ========================================================== */}
      {/* PENDING ACTIONS INBOX & RECENT AI TRACK REVIEWS */}
      {/* ========================================================== */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Pending Actions */}
        <section
          className="space-y-3 rounded-3xl border p-6 lg:col-span-5"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">
              Đề xuất chờ duyệt ({overview?.pendingActions.length ?? 0})
            </h3>
          </div>

          {!overview || overview.pendingActions.length === 0 ? (
            <p className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Không có đề xuất nào đang chờ duyệt. Thư viện của bạn đang rất gọn gàng!
            </p>
          ) : (
            <div className="space-y-2.5">
              {overview.pendingActions.map((act) => {
                const busy = busyActionIds.has(act.id);
                return (
                  <div
                    key={act.id}
                    className="rounded-2xl border p-3.5"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <span
                      className="inline-block rounded-full px-2 py-0.5 text-[10px] font-bold"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                    >
                      {ACTION_LABELS[act.actionType]}
                    </span>
                    <p className="mt-1.5 text-xs leading-relaxed">{act.reason}</p>
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleResolveAction(act, 'dismiss')}
                        className="rounded-lg border px-2.5 py-1 text-[11px] font-medium transition hover:bg-[var(--bg-hover)] disabled:opacity-50"
                        style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
                      >
                        Bỏ qua
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleResolveAction(act, 'apply')}
                        className="inline-flex items-center gap-1 rounded-lg px-3 py-1 text-[11px] font-semibold transition hover:opacity-90 disabled:opacity-50"
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-contrast)',
                        }}
                      >
                        <Check className="h-3 w-3" />
                        Áp dụng
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Track Reviews */}
        <section
          className="space-y-3 rounded-3xl border p-6 lg:col-span-7"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
        >
          <h3 className="text-base font-bold">
            Đánh giá & Xếp hạng ưu tiên gần đây ({overview?.recentReviews.length ?? 0})
          </h3>

          {!overview || overview.recentReviews.length === 0 ? (
            <p className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Chưa có bài hát nào được AI đánh giá. Hãy bấm "Chạy Daily Curator ngay" ở trên.
            </p>
          ) : (
            <div className="space-y-2.5">
              {overview.recentReviews.slice(0, 12).map((rev) => (
                <div
                  key={rev.trackId}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border p-3.5"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-bold">
                        {rev.trackTitle ?? `Bài hát #${rev.trackId}`}
                      </p>
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        Ưu tiên {Math.round(rev.priorityScore)} · Gu{' '}
                        {Math.round(rev.tasteMatchScore)}%
                      </span>
                      {rev.homepagePin && (
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-400">
                          Đã ghim
                        </span>
                      )}
                    </div>
                    <p
                      className="mt-1 text-xs leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {rev.summary}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {[...rev.genres, ...rev.moods].slice(0, 6).map((tag) => (
                        <span
                          key={`${rev.trackId}-${tag}`}
                          className="rounded-md border px-2 py-0.5 text-[10px]"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        void handleTrackFeedback(rev.trackId, rev.homepagePin ? 'unpin' : 'pin')
                      }
                      className="rounded-lg p-1.5 transition hover:bg-[var(--bg-hover)]"
                      style={{ color: rev.homepagePin ? 'var(--accent)' : 'var(--text-muted)' }}
                      title={rev.homepagePin ? 'Bỏ ghim khỏi Trang chủ' : 'Ghim lên Trang chủ'}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTrackFeedback(rev.trackId, 'demote')}
                      className="rounded-lg p-1.5 transition hover:bg-[var(--bg-hover)]"
                      style={{ color: 'var(--text-muted)' }}
                      title="Ít hiện bài này trên Trang chủ (14 ngày)"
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
    </div>
  );
}
