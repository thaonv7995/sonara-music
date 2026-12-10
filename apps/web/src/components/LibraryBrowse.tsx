import { ChevronLeft, ChevronRight, Music2, Play } from 'lucide-react';
import { useEffect, useState } from 'react';
import { type WebTrackItem, apiFetch, resolveSameOriginMediaUrl } from '../api/client.js';
import { LIBRARY_PAGE_SIZE } from '../hooks/useTrackCatalog.js';
import { getArtworkGradient } from '../themes.js';

export type LibraryView = 'pages' | 'scroll';

const controlClass =
  'inline-flex h-9 items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 text-xs font-semibold hover:bg-[var(--bg-hover)] disabled:opacity-35';

export function LibraryViewSwitch({
  view,
  onChange,
}: { view: LibraryView; onChange: (view: LibraryView) => void }) {
  return (
    <div className="inline-flex gap-1 rounded-xl border border-[var(--border-subtle)] p-1">
      {(
        [
          ['pages', 'Theo trang'],
          ['scroll', 'Cuộn liên tục'],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          onClick={() => onChange(value)}
          className="rounded-lg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] aria-pressed:bg-[var(--bg-active)] aria-pressed:text-[var(--accent)]"
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function LibraryPageControls({
  page,
  total,
  onChange,
  footer = false,
}: { page: number; total: number; onChange: (page: number) => void; footer?: boolean }) {
  const pageCount = Math.ceil(total / LIBRARY_PAGE_SIZE);
  if (pageCount <= 1) return null;

  return (
    <nav
      aria-label={footer ? 'Phân trang cuối danh sách' : 'Phân trang thư viện'}
      className="flex flex-wrap items-center gap-2"
    >
      <button
        type="button"
        className={controlClass}
        aria-label="Trang trước"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <form
        className="flex items-center gap-2 text-xs text-[var(--text-secondary)]"
        onSubmit={(event) => {
          event.preventDefault();
          const next = Number(new FormData(event.currentTarget).get('page'));
          if (Number.isInteger(next) && next >= 1 && next <= pageCount) onChange(next);
        }}
      >
        <label className="flex items-center gap-2">
          Trang
          <input
            key={page}
            type="number"
            name="page"
            defaultValue={page}
            min={1}
            max={pageCount}
            required
            aria-label="Số trang"
            className="h-9 w-[4.25rem] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[var(--text-primary)]"
          />
        </label>
        <span>/ {pageCount}</span>
        <button type="submit" className={controlClass}>
          Đi
        </button>
      </form>
      <button
        type="button"
        className={controlClass}
        aria-label="Trang tiếp"
        disabled={page >= pageCount}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </nav>
  );
}

const RECOMMENDATION_LIMIT = 6;

export function LibraryRecommendations({
  seed,
  fallbackTracks,
  onPlay,
}: {
  seed?: WebTrackItem;
  fallbackTracks: WebTrackItem[];
  onPlay: (track: WebTrackItem, queue: WebTrackItem[]) => void;
}) {
  const [radio, setRadio] = useState<{ seedId: number; tracks: WebTrackItem[] } | null>(null);
  const seedId = seed?.id;

  useEffect(() => {
    if (seedId === undefined) return;
    const request = new AbortController();
    void apiFetch<{ items: WebTrackItem[] }>(`/api/v2/tracks/${seedId}/radio?limit=12`, {
      signal: request.signal,
    })
      .then(({ items }) => {
        if (!request.signal.aborted) {
          setRadio({
            seedId,
            tracks: items.filter((item) => item.id !== seedId && item.status === 'ready'),
          });
        }
      })
      .catch(() => {});
    return () => request.abort();
  }, [seedId]);

  const similarTracks = radio?.seedId === seedId ? (radio?.tracks ?? []) : [];
  const isSimilar = similarTracks.length > 0;
  const pool = isSimilar ? similarTracks : fallbackTracks;
  const recommendations = [
    ...new Map(
      pool.filter((track) => track.status === 'ready').map((track) => [track.id, track]),
    ).values(),
  ].slice(0, RECOMMENDATION_LIMIT);
  if (recommendations.length === 0) return null;

  return (
    <section aria-label="Gợi ý nghe" className="space-y-2.5">
      <div>
        <h3 className="text-sm font-bold">Gợi ý nghe</h3>
        {isSimilar && seed && (
          <p className="truncate text-xs text-[var(--text-muted)]">Tương tự {seed.title}</p>
        )}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {recommendations.map((track) => (
          <button
            key={track.id}
            type="button"
            onClick={() => onPlay(track, recommendations)}
            className="group flex w-40 shrink-0 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 text-left hover:bg-[var(--bg-hover)] sm:w-48"
          >
            <span
              className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg text-white"
              style={{ background: getArtworkGradient(track.id) }}
              aria-hidden="true"
            >
              {track.artworkUrl ? (
                <img
                  src={resolveSameOriginMediaUrl(track.artworkUrl)}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : (
                <Music2 className="h-4 w-4" />
              )}
              <span className="absolute inset-0 grid place-items-center bg-black/50 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                <Play className="h-4 w-4" fill="currentColor" />
              </span>
            </span>
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold">{track.title}</span>
              <span className="block truncate text-[11px] text-[var(--text-muted)]">
                {track.artists.map((artist) => artist.name).join(', ')}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
