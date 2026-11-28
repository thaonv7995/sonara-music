import { Command, Search, X } from 'lucide-react';
import { useState } from 'react';
import { type WebTrackItem, apiFetch } from '../api/client.js';

export function CommandPaletteModal({
  tracks,
  onClose,
  onSelectTrack,
  onNavigate,
}: {
  tracks: WebTrackItem[];
  onClose: () => void;
  onSelectTrack: (track: WebTrackItem) => void;
  onNavigate: (
    tab: 'discover' | 'library' | 'playlists' | 'mixes' | 'analytics' | 'settings',
  ) => void;
}) {
  const [q, setQ] = useState('');
  const lowered = q.toLowerCase();
  const matched = tracks.filter((t) => t.title.toLowerCase().includes(lowered)).slice(0, 8);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 pt-24 backdrop-blur-md">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/15 bg-zinc-900 text-zinc-100 shadow-2xl">
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
          <Search className="h-4 w-4 text-rose-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Gõ tên bài hát hoặc chuyển nhanh màn hình..."
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 space-y-4 overflow-y-auto p-4">
          <div>
            <p className="mb-2 px-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
              Điều hướng nhanh
            </p>
            <div className="grid grid-cols-3 gap-2 text-xs">
              {(
                [
                  ['discover', 'Khám phá'],
                  ['library', 'Kho nhạc & Upload'],
                  ['playlists', 'Playlists & Smart'],
                  ['mixes', 'DJ Mix Studio'],
                  ['analytics', 'Thống kê'],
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
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-left hover:border-rose-500/50"
                >
                  <Command className="h-3.5 w-3.5 text-rose-400" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 px-2 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
              Bài hát khớp nhanh ({matched.length})
            </p>
            {matched.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  onSelectTrack(t);
                  onClose();
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-white/5"
              >
                <span className="truncate font-medium">{t.title}</span>
                <span className="text-xs text-zinc-400">
                  {t.audioFeatures?.bpm ? `${Math.round(t.audioFeatures.bpm)} BPM` : t.status}
                </span>
              </button>
            ))}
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
    '[00:10.00] Dòng lời hát đồng bộ đầu tiên\n[00:16.50] Dòng lời hát thứ hai',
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="w-full max-w-xl rounded-2xl border border-white/15 bg-zinc-900 p-6 text-zinc-100 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-bold">Trình biên tập LRC — {track.title}</h3>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-3 flex items-center gap-3">
          <span className="text-xs text-zinc-400">Ngôn ngữ:</span>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="rounded-lg border border-white/15 bg-zinc-950 px-3 py-1.5 text-xs"
          >
            <option value="vi">Tiếng Việt (vi)</option>
            <option value="en">English (en)</option>
            <option value="und">Tự động (und)</option>
          </select>
        </div>

        <textarea
          rows={10}
          value={lrcText}
          onChange={(e) => setLrcText(e.target.value)}
          className="w-full rounded-xl border border-white/15 bg-zinc-950 p-3 font-mono text-xs text-zinc-200 outline-none focus:border-rose-500"
          placeholder="[mm:ss.xx] Nhập nội dung lời bài hát đồng bộ..."
        />

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 px-4 py-2 text-xs hover:bg-white/5"
          >
            Huỷ
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400"
          >
            {saving ? 'Đang lưu...' : 'Lưu LRC đồng bộ'}
          </button>
        </div>
      </div>
    </div>
  );
}
