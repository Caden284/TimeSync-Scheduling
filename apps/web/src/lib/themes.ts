// Seasonal themes. Every `indigo-*` class in the app reads its colour from
// CSS variables (tailwind.config.ts), so switching a theme recolours buttons,
// links, highlights and calendar accents at once, plus the sidebar and the
// page background. Accent colours are dark enough for white text on them and
// for text in them on white (4.5:1 or better).

export interface Theme {
  id: string;
  name: string;
  month?: number;        // 1–12: the month "Automatic" uses it for
  accent: string;        // the 600 shade; lighter and darker shades are mixed from it
  sidebar: string;
  page: string;
  emoji: string;
}

export const THEMES: Theme[] = [
  { id: 'classic',      name: 'Classic',          accent: '#4f46e5', sidebar: '#030712', page: '#f9fafb', emoji: '🗓️' },
  { id: 'winter-frost', name: 'Winter Frost',     month: 1,  accent: '#0369a1', sidebar: '#0b1b2e', page: '#f3f8fc', emoji: '❄️' },
  { id: 'valentine',    name: 'Valentine',        month: 2,  accent: '#e11d48', sidebar: '#2a0a15', page: '#fdf5f7', emoji: '💗' },
  { id: 'spring-bloom', name: 'Spring Bloom',     month: 3,  accent: '#15803d', sidebar: '#0b2016', page: '#f4faf5', emoji: '🌱' },
  { id: 'april-showers',name: 'April Showers',    month: 4,  accent: '#0f766e', sidebar: '#062522', page: '#f2faf9', emoji: '🌦️' },
  { id: 'blossom',      name: 'Blossom',          month: 5,  accent: '#a21caf', sidebar: '#23082a', page: '#fbf5fc', emoji: '🌸' },
  { id: 'summer-sun',   name: 'Summer Sun',       month: 6,  accent: '#c2410c', sidebar: '#2a1206', page: '#fdf8f3', emoji: '☀️' },
  { id: 'fireworks',    name: 'Fireworks',        month: 7,  accent: '#1d4ed8', sidebar: '#0b1530', page: '#f5f7fd', emoji: '🎆' },
  { id: 'back-to-school', name: 'Back to School', month: 8,  accent: '#6d28d9', sidebar: '#190f33', page: '#f8f6fd', emoji: '📚' },
  { id: 'harvest',      name: 'Harvest Gold',     month: 9,  accent: '#a16207', sidebar: '#1f1705', page: '#fbf9f1', emoji: '🌾' },
  { id: 'autumn',       name: 'Autumn Leaves',    month: 10, accent: '#b45309', sidebar: '#1c1208', page: '#fdf7f1', emoji: '🍂' },
  { id: 'thanksgiving', name: 'Thanksgiving',     month: 11, accent: '#9a3412', sidebar: '#24150a', page: '#faf6f1', emoji: '🦃' },
  { id: 'holiday',      name: 'Holiday',          month: 12, accent: '#b91c1c', sidebar: '#0c2416', page: '#f7faf7', emoji: '🎄' },
];

export const AUTO_THEME = 'auto';

// The org's setting ('auto' or a theme id) resolved for a date.
export function resolveTheme(setting: string | null | undefined, date = new Date()): Theme {
  if (setting && setting !== AUTO_THEME) {
    const fixed = THEMES.find(t => t.id === setting);
    if (fixed) return fixed;
  }
  return THEMES.find(t => t.month === date.getMonth() + 1) ?? THEMES[0];
}

const SHADES: [number, 'white' | 'black' | null, number][] = [
  [50, 'white', 0.93], [100, 'white', 0.85], [200, 'white', 0.7], [300, 'white', 0.5],
  [400, 'white', 0.3], [500, 'white', 0.13], [600, null, 0],
  [700, 'black', 0.18], [800, 'black', 0.34], [900, 'black', 0.5], [950, 'black', 0.66],
];

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

// "r g b" triplets for each shade, as Tailwind's <alpha-value> syntax expects.
export function palette(accent: string): Record<number, string> {
  const base = rgb(accent);
  const out: Record<number, string> = {};
  for (const [shade, toward, amount] of SHADES) {
    const target = toward === 'white' ? 255 : 0;
    out[shade] = base.map(c => Math.round(toward ? c + (target - c) * amount : c)).join(' ');
  }
  return out;
}

export function themeVariables(theme: Theme): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [shade, value] of Object.entries(palette(theme.accent))) vars[`--accent-${shade}`] = value;
  vars['--sidebar-bg'] = rgb(theme.sidebar).join(' ');
  vars['--page-bg'] = rgb(theme.page).join(' ');
  return vars;
}

export function applyTheme(theme: Theme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  for (const [k, v] of Object.entries(themeVariables(theme))) root.style.setProperty(k, v);
  root.dataset.theme = theme.id;
}
