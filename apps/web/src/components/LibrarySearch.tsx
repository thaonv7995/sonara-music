import { ArrowRight, Music2, Search } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import type { WebTrackItem } from '../api/client.js';
import { useTrackSearchPreview } from '../hooks/useTrackSearchPreview.js';

export function LibrarySearch({
  value,
  onSearch,
  onPlay,
  onOpenQuickSearch,
}: {
  value: string;
  onSearch: (query: string) => void;
  onPlay: (track: WebTrackItem, queue: WebTrackItem[]) => void;
  onOpenQuickSearch: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const listId = useId();
  const query = draft.trim();
  const showSuggestions = open && Boolean(query);
  const { preview, retry } = useTrackSearchPreview(showSuggestions ? query : '', 6);
  const suggestions = preview?.items.filter((track) => track.status === 'ready') ?? [];
  const selected = suggestions[selectedIndex];

  useEffect(() => {
    setDraft(value);
    setSelectedIndex(-1);
  }, [value]);

  const activeOptionId = showSuggestions && selected ? `${listId}-${selected.id}` : undefined;
  useEffect(() => {
    if (activeOptionId)
      document.getElementById(activeOptionId)?.scrollIntoView({ block: 'nearest' });
  }, [activeOptionId]);

  const search = () => {
    setOpen(false);
    setSelectedIndex(-1);
    onSearch(query);
  };

  const play = (track: WebTrackItem) => {
    setOpen(false);
    setSelectedIndex(-1);
    onPlay(track, suggestions);
  };

  return (
    <form
      className="relative max-w-md flex-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (showSuggestions && selected) play(selected);
        else search();
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setSelectedIndex(-1);
        }
      }}
    >
      <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
      <input
        type="search"
        role="combobox"
        aria-label="Tìm bài hát hoặc nghệ sĩ trong thư viện"
        aria-expanded={showSuggestions}
        aria-controls={showSuggestions ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={activeOptionId}
        value={draft}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          setOpen(true);
          setSelectedIndex(-1);
          if (!next && value) onSearch('');
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape' && showSuggestions) {
            event.preventDefault();
            setOpen(false);
            setSelectedIndex(-1);
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            if (!query) return;
            event.preventDefault();
            setOpen(true);
            if (suggestions.length === 0) return;
            const last = suggestions.length - 1;
            setSelectedIndex((index) =>
              event.key === 'ArrowDown'
                ? index >= last
                  ? 0
                  : index + 1
                : index <= 0
                  ? last
                  : index - 1,
            );
          }
        }}
        autoComplete="off"
        placeholder="Tìm bài hát, nghệ sĩ..."
        className="w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pr-14 pl-10 text-sm text-[var(--text-primary)] outline-none transition focus:border-[var(--accent)]"
      />
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          setSelectedIndex(-1);
          onOpenQuickSearch();
        }}
        aria-label="Mở tìm kiếm nhanh"
        title="Mở tìm kiếm nhanh"
        className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]"
      >
        ⌘K
      </button>
      {showSuggestions && (
        <div className="absolute top-full z-40 mt-2 w-full min-w-48 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-2xl">
          <div
            id={listId}
            // biome-ignore lint/a11y/useSemanticElements: A combobox popup is separate from its text input.
            role="listbox"
            tabIndex={-1}
            aria-label="Bài hát gợi ý"
            className="max-h-64 overflow-y-auto"
          >
            {suggestions.map((track, index) => (
              <button
                key={track.id}
                id={`${listId}-${track.id}`}
                type="button"
                // biome-ignore lint/a11y/useSemanticElements: Combobox options are activated by pointer or from the text input.
                role="option"
                aria-selected={index === selectedIndex}
                tabIndex={-1}
                onClick={() => play(track)}
                className="flex w-full min-w-0 items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-[var(--bg-hover)] aria-selected:bg-[var(--bg-active)]"
              >
                <Music2 className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{track.title}</span>
                  <span className="block truncate text-xs text-[var(--text-muted)]">
                    {track.artists.map((artist) => artist.name).join(', ')}
                  </span>
                </span>
              </button>
            ))}
          </div>
          {!preview && (
            <output className="block px-2.5 py-2 text-xs text-[var(--text-muted)]">
              Đang tìm bài hát…
            </output>
          )}
          {preview?.failed ? (
            <div className="flex flex-wrap items-center gap-2 px-2.5 py-2 text-xs">
              <output className="text-[var(--text-muted)]">Không tải được gợi ý.</output>
              <button type="button" className="font-semibold text-[var(--accent)]" onClick={retry}>
                Thử lại
              </button>
            </div>
          ) : preview?.total === 0 ? (
            <output className="block px-2.5 py-2 text-xs text-[var(--text-muted)]">
              Không tìm thấy bài hát phù hợp.
            </output>
          ) : (
            <button
              type="button"
              onClick={search}
              className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-[var(--accent)] hover:bg-[var(--bg-hover)]"
            >
              {preview ? `Xem tất cả ${preview.total} kết quả` : 'Tìm trong toàn thư viện'}
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>
          )}
        </div>
      )}
    </form>
  );
}
