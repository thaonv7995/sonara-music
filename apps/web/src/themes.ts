export type ThemeId = 'obsidian' | 'emerald' | 'midnight' | 'vinyl' | 'daylight';

export interface ThemePreset {
  id: ThemeId;
  name: string;
  subtitle: string;
  isLight: boolean;
  canvas: string;
  surface: string;
  accent: string;
  accentRgb: string;
}

export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: 'obsidian',
    name: 'Đêm sâu',
    subtitle: 'Tối hiện đại · Đỏ Apple Music',
    isLight: false,
    canvas: '#09090b',
    surface: '#131318',
    accent: '#fa2d48',
    accentRgb: '250, 45, 72',
  },
  {
    id: 'emerald',
    name: 'Spotify Xanh',
    subtitle: 'Tối trầm · Xanh lá đặc trưng',
    isLight: false,
    canvas: '#0a0c0b',
    surface: '#121815',
    accent: '#1ed760',
    accentRgb: '30, 215, 96',
  },
  {
    id: 'midnight',
    name: 'Xanh Đêm',
    subtitle: 'Xanh thẫm · Tím chàm sâu lắng',
    isLight: false,
    canvas: '#070b14',
    surface: '#101728',
    accent: '#6366f1',
    accentRgb: '99, 102, 241',
  },
  {
    id: 'vinyl',
    name: 'Đĩa Than Ấm',
    subtitle: 'Nâu trầm · Vàng hổ phách ấm áp',
    isLight: false,
    canvas: '#13100e',
    surface: '#1f1a16',
    accent: '#e5a93c',
    accentRgb: '229, 169, 60',
  },
  {
    id: 'daylight',
    name: 'Ánh Sáng',
    subtitle: 'Nền trắng tinh gọn · Dễ đọc ban ngày',
    isLight: true,
    canvas: '#f5f5f7',
    surface: '#ffffff',
    accent: '#e11d48',
    accentRgb: '225, 29, 72',
  },
] as const;

const THEME_STORAGE_KEY = 'pm2.theme.v2';

export function loadSavedTheme(): ThemeId {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  if (THEME_PRESETS.some((preset) => preset.id === saved)) {
    return saved as ThemeId;
  }
  const legacy = localStorage.getItem('pm2.theme');
  if (legacy === 'light') return 'daylight';
  return 'obsidian';
}

export function applyTheme(themeId: ThemeId): void {
  document.documentElement.dataset.theme = themeId;
  const preset = THEME_PRESETS.find((t) => t.id === themeId) ?? THEME_PRESETS[0]!;
  document.documentElement.classList.toggle('dark', !preset.isLight);
  localStorage.setItem(THEME_STORAGE_KEY, themeId);
}

const ARTWORK_GRADIENTS = [
  'linear-gradient(135deg, #fa2d48 0%, #7c3aed 100%)',
  'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
  'linear-gradient(135deg, #10b981 0%, #0f766e 100%)',
  'linear-gradient(135deg, #f59e0b 0%, #dc2626 100%)',
  'linear-gradient(135deg, #ec4899 0%, #9333ea 100%)',
  'linear-gradient(135deg, #6366f1 0%, #06b6d4 100%)',
  'linear-gradient(135deg, #e11d48 0%, #f97316 100%)',
  'linear-gradient(135deg, #14b8a6 0%, #3b82f6 100%)',
];

export function getArtworkGradient(seed: number): string {
  return ARTWORK_GRADIENTS[Math.abs(seed) % ARTWORK_GRADIENTS.length]!;
}

export function formatDurationMs(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return '--:--';
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${String(sec).padStart(2, '0')}`;
}

export function getGreetingByHour(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Chào buổi sáng';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

export function formatTrackStatus(status: string): string {
  switch (status) {
    case 'ready':
      return 'Sẵn sàng';
    case 'processing':
      return 'Đang xử lý';
    case 'queued':
      return 'Trong hàng đợi';
    case 'uploading':
      return 'Đang tải lên';
    case 'failed':
      return 'Lỗi xử lý';
    default:
      return status;
  }
}
