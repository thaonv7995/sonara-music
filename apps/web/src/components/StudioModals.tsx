import { ArrowRight, Music2, Pencil, Search, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { type WebTrackItem, apiFetch, resolveSameOriginMediaUrl } from '../api/client.js';
import { formatDurationMs, getArtworkGradient } from '../themes.js';

export type NavSection = 'home' | 'assistant' | 'library' | 'playlists' | 'add' | 'settings';

export function CommandPaletteModal({
  tracks,
  onClose,
  onSelectTrack,
  onNavigate,
}: {
  tracks: WebTrackItem[];
  onClose: () => void;
  onSelectTrack: (track: WebTrackItem) => void;
  onNavigate: (tab: NavSection) => void;
}) {
  const [q, setQ] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lowered = q.trim().toLowerCase();
  const matched = tracks
    .filter((t) => {
      if (!lowered) return true;
      const artistText = t.artists
        .map((a) => a.name)
        .join(' ')
        .toLowerCase();
      return t.title.toLowerCase().includes(lowered) || artistText.includes(lowered);
    })
    .slice(0, 8);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <div
      className="pm-backdrop-enter fixed inset-0 z-50 flex items-start justify-center bg-black/65 p-4 pt-20 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          onClose();
        } else if (e.key === 'ArrowDown' && matched.length > 0) {
          e.preventDefault();
          setSelectedIdx((i) => (i + 1) % matched.length);
        } else if (e.key === 'ArrowUp' && matched.length > 0) {
          e.preventDefault();
          setSelectedIdx((i) => (i <= 0 ? matched.length - 1 : i - 1));
        } else if (e.key === 'Enter' && matched[selectedIdx]?.status === 'ready') {
          e.preventDefault();
          onSelectTrack(matched[selectedIdx]!);
          onClose();
        }
      }}
    >
      <div
        className="pm-modal-enter w-full max-w-xl overflow-hidden rounded-2xl border shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        <div
          className="flex items-center gap-3 border-b px-4 py-3.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <input
            ref={inputRef}
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSelectedIdx(0);
            }}
            placeholder="Tìm nhanh bài hát, nghệ sĩ hoặc chuyển trang..."
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
          />
          <button
            type="button"
            onClick={onClose}
            className="pm-press rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[420px] space-y-5 overflow-y-auto p-4">
          <div>
            <p
              className="mb-2 px-2 text-[11px] font-semibold tracking-wider uppercase"
              style={{ color: 'var(--text-muted)' }}
            >
              Chuyển nhanh
            </p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(
                [
                  ['home', 'Trang chủ'],
                  ['assistant', 'Trợ lý'],
                  ['library', 'Thư viện'],
                  ['playlists', 'Playlist'],
                  ['add', 'Thêm nhạc'],
                  ['settings', 'Cài đặt'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    onNavigate(key);
                    onClose();
                  }}
                  className="pm-press flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-medium hover:border-[var(--accent)]"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: 'var(--bg-elevated)',
                  }}
                >
                  <span>{label}</span>
                  <ArrowRight className="h-3.5 w-3.5 opacity-60" />
                </button>
              ))}
            </div>
          </div>

          <div>
            <p
              className="mb-2 px-2 text-[11px] font-semibold tracking-wider uppercase"
              style={{ color: 'var(--text-muted)' }}
            >
              Bài hát ({matched.length})
            </p>
            {matched.length === 0 ? (
              <p className="px-2 py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                Không tìm thấy bài hát phù hợp.
              </p>
            ) : (
              <div className="space-y-1">
                {matched.map((t, idx) => {
                  const highlighted = idx === selectedIdx;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={t.status !== 'ready'}
                      onMouseEnter={() => setSelectedIdx(idx)}
                      onClick={() => {
                        onSelectTrack(t);
                        onClose();
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition hover:bg-[var(--bg-hover)] disabled:opacity-45"
                      style={{
                        backgroundColor: highlighted ? 'var(--bg-active)' : undefined,
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg text-white"
                          style={{ background: getArtworkGradient(t.id) }}
                        >
                          {t.artworkUrl ? (
                            <img
                              src={resolveSameOriginMediaUrl(t.artworkUrl)}
                              alt={t.title}
                              className="h-full w-full object-cover"
                              loading="lazy"
                            />
                          ) : (
                            <Music2 className="h-4 w-4 opacity-90" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{t.title}</p>
                          <p className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                            {t.artists.map((a) => a.name).join(', ') || 'Nghệ sĩ chưa rõ'}
                          </p>
                        </div>
                      </div>
                      <span
                        className="shrink-0 text-xs tabular-nums"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {formatDurationMs(t.durationMs)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function LyricsEditorModal({
  track,
  onClose,
  onSaved,
}: {
  track: WebTrackItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [language, setLanguage] = useState('vi');
  const [lrcText, setLrcText] = useState(
    '[00:10.00] Nhập lời bài hát có mốc thời gian tại đây\n[00:16.50] Chạm vào từng câu khi phát để tua nhanh',
  );
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiFetch(`/api/v2/tracks/${track.id}/lyrics`, {
        method: 'PUT',
        body: JSON.stringify({
          language,
          lrcContent: lrcText,
          source: 'manual',
        }),
      });
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="pm-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div
        className="pm-modal-enter w-full max-w-xl rounded-2xl border p-6 shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold">Chỉnh sửa lời bài hát</h3>
            <p className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
              {track.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-3 flex items-center gap-3">
          <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Ngôn ngữ:
          </span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="rounded-lg border px-3 py-1.5 text-xs outline-none"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="vi">Tiếng Việt</option>
            <option value="en">Tiếng Anh</option>
            <option value="und">Tự động nhận diện</option>
          </select>
        </div>

        <textarea
          rows={10}
          value={lrcText}
          onChange={(e) => setLrcText(e.target.value)}
          className="w-full rounded-xl border p-3.5 font-mono text-xs leading-relaxed outline-none focus:border-[var(--accent)]"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
          placeholder="[mm:ss.xx] Nhập lời bài hát..."
        />

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border px-4 py-2 text-xs font-medium transition hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            Huỷ
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="rounded-xl px-4 py-2 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-contrast)',
            }}
          >
            {saving ? 'Đang lưu...' : 'Lưu lời bài hát'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function DeleteTrackConfirmModal({
  track,
  onClose,
  onConfirm,
}: {
  track: WebTrackItem;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [deleting, setDeleting] = useState(false);

  const handleConfirm = async () => {
    setDeleting(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="pm-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !deleting) onClose();
      }}
    >
      <div
        className="pm-modal-enter w-full max-w-md rounded-2xl border p-6 shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        <div className="mb-4 flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-500">
            <Trash2 className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold">Xoá bài hát khỏi thư viện?</h3>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Bài hát <strong style={{ color: 'var(--text-primary)' }}>{track.title}</strong> sẽ bị
              xoá vĩnh viễn khỏi thư viện, playlist và bộ nhớ lưu trữ.
            </p>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="rounded-xl border px-4 py-2 text-xs font-medium transition hover:bg-[var(--bg-hover)] disabled:opacity-50"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            Huỷ
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void handleConfirm()}
            className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-50"
          >
            {deleting ? 'Đang xoá...' : 'Xoá vĩnh viễn'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function EditTrackModal({
  track,
  onClose,
  onSave,
}: {
  track: WebTrackItem;
  onClose: () => void;
  onSave: (newTitle: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(track.title);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      await onSave(trimmed);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="pm-backdrop-enter fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !saving) onClose();
      }}
    >
      <div
        className="pm-modal-enter w-full max-w-md rounded-2xl border p-6 shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Pencil className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            <h3 className="text-base font-bold">Đổi tên bài hát</h3>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="pm-press rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <input
            ref={inputRef}
            type="text"
            required
            maxLength={255}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Nhập tiêu đề mới..."
            className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:border-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-xl border px-4 py-2 text-xs font-medium transition hover:bg-[var(--bg-hover)] disabled:opacity-50"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              Huỷ
            </button>
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="rounded-xl px-4 py-2 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-contrast)',
              }}
            >
              {saving ? 'Đang lưu...' : 'Lưu tiêu đề'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
