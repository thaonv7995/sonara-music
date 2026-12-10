import { RotateCcw } from 'lucide-react';
import { useId } from 'react';
import type { TrackCatalogOptions, TrackFacets } from '../api/client.js';

export type LibraryFilterOptions = Omit<TrackCatalogOptions, 'scope'>;

const fieldClass =
  'flex min-w-0 flex-col gap-1.5 text-xs font-semibold text-[var(--text-secondary)]';
const selectClass =
  'h-9 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent)]';

export function LibraryFilters({
  value,
  facets,
  failed,
  onChange,
  onRetry,
}: {
  value: LibraryFilterOptions;
  facets: TrackFacets | null;
  failed: boolean;
  onChange: (value: LibraryFilterOptions) => void;
  onRetry: () => void;
}) {
  const id = useId();
  const hasOptions =
    value.artistId !== undefined ||
    value.albumId !== undefined ||
    Boolean(value.genre) ||
    value.sort === 'title';

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className={fieldClass}>
          <label htmlFor={`${id}-artist`}>Ca sĩ</label>
          <select
            id={`${id}-artist`}
            className={selectClass}
            value={value.artistId ?? ''}
            onChange={(event) =>
              onChange({
                ...value,
                artistId: event.target.value ? Number(event.target.value) : undefined,
              })
            }
          >
            <option value="">Tất cả ca sĩ</option>
            {facets?.artists.map((artist) => (
              <option key={artist.id} value={artist.id}>
                {artist.name}
              </option>
            ))}
          </select>
        </div>
        <div className={fieldClass}>
          <label htmlFor={`${id}-album`}>Album</label>
          <select
            id={`${id}-album`}
            className={selectClass}
            value={value.albumId ?? ''}
            onChange={(event) =>
              onChange({
                ...value,
                albumId: event.target.value ? Number(event.target.value) : undefined,
              })
            }
          >
            <option value="">Tất cả album</option>
            <option value="0">Chưa có album</option>
            {facets?.albums.map((album) => (
              <option key={album.id} value={album.id}>
                {album.name}
              </option>
            ))}
          </select>
        </div>
        <div className={fieldClass}>
          <label htmlFor={`${id}-genre`}>Thể loại</label>
          <select
            id={`${id}-genre`}
            className={selectClass}
            value={value.genre ?? ''}
            onChange={(event) => onChange({ ...value, genre: event.target.value || undefined })}
          >
            <option value="">Tất cả thể loại</option>
            {facets?.genres.map((genre) => (
              <option key={genre} value={genre}>
                {genre}
              </option>
            ))}
          </select>
        </div>
        <div className={fieldClass}>
          <label htmlFor={`${id}-order`}>Sắp xếp</label>
          <select
            id={`${id}-order`}
            className={selectClass}
            value={value.sort ?? 'newest'}
            onChange={(event) =>
              onChange({ ...value, sort: event.target.value === 'title' ? 'title' : undefined })
            }
          >
            <option value="newest">Mới thêm</option>
            <option value="title">Tên bài (A–Z)</option>
          </select>
        </div>
      </div>
      {(hasOptions || failed) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          {failed && (
            <div className="flex items-center gap-2">
              <output className="text-[var(--text-muted)]">Không tải được danh mục bộ lọc.</output>
              <button
                type="button"
                onClick={onRetry}
                className="font-semibold text-[var(--accent)]"
              >
                Thử lại
              </button>
            </div>
          )}
          {hasOptions && (
            <button
              type="button"
              onClick={() => onChange({})}
              className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-[var(--accent)] hover:bg-[var(--bg-hover)]"
            >
              <RotateCcw className="h-3 w-3" />
              Đặt lại bộ lọc
            </button>
          )}
        </div>
      )}
    </div>
  );
}
