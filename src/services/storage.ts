import { INITIAL_SHEETS_TEMPLATES, type SheetTemplate } from './templates';

export type ThemeMode = 'light' | 'dark';
export type LayoutMode = 'aligned' | 'inline';

export interface Sheet {
  id: string;
  title: string;
  tag: string;
  content: string;
  updatedAt: string;
}

const KEYS = {
  SHEETS: 'taokub_sheets_v1',
  ACTIVE_SHEET: 'taokub_active_sheet_v1',
  THEME: 'taokub_theme_v1',
  LAYOUT: 'taokub_layout_v1',
  SIDEBAR_OPEN: 'taokub_sidebar_open_v1',
} as const;

export function generateSheetId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sheet_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createSheetFromTemplate(template: SheetTemplate): Sheet {
  return {
    id: generateSheetId(),
    title: template.title,
    tag: template.tag,
    content: template.content,
    updatedAt: new Date().toISOString(),
  };
}

export function loadSheets(): Sheet[] {
  try {
    const raw = localStorage.getItem(KEYS.SHEETS);
    if (raw) {
      const parsed = JSON.parse(raw) as Sheet[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fall through to starter templates
  }

  const initial = INITIAL_SHEETS_TEMPLATES.map(createSheetFromTemplate);
  saveSheets(initial);
  return initial;
}

export function saveSheets(sheets: Sheet[]): void {
  try {
    localStorage.setItem(KEYS.SHEETS, JSON.stringify(sheets));
  } catch {
    // Ignore storage errors
  }
}

export function loadActiveSheetId(sheets: Sheet[]): string {
  try {
    const stored = localStorage.getItem(KEYS.ACTIVE_SHEET);
    if (stored && sheets.some((s) => s.id === stored)) {
      return stored;
    }
  } catch {
    // Ignore
  }
  return sheets[0]?.id ?? '';
}

export function saveActiveSheetId(id: string): void {
  try {
    localStorage.setItem(KEYS.ACTIVE_SHEET, id);
  } catch {
    // Ignore
  }
}

export function loadTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem(KEYS.THEME);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // Ignore
  }
  if (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(KEYS.THEME, theme);
  } catch {
    // Ignore
  }
}

export function loadLayoutMode(): LayoutMode {
  try {
    const stored = localStorage.getItem(KEYS.LAYOUT);
    if (stored === 'aligned' || stored === 'inline') return stored;
  } catch {
    // Ignore
  }
  if (typeof window !== 'undefined' && window.innerWidth < 640) {
    return 'inline';
  }
  return 'aligned';
}

export function saveLayoutMode(mode: LayoutMode): void {
  try {
    localStorage.setItem(KEYS.LAYOUT, mode);
  } catch {
    // Ignore
  }
}

export function loadSidebarOpen(): boolean {
  try {
    const stored = localStorage.getItem(KEYS.SIDEBAR_OPEN);
    if (stored === 'true') return true;
    if (stored === 'false') return false;
  } catch {
    // Ignore
  }
  if (typeof window !== 'undefined') {
    return window.innerWidth >= 900;
  }
  return true;
}

export function saveSidebarOpen(open: boolean): void {
  try {
    localStorage.setItem(KEYS.SIDEBAR_OPEN, String(open));
  } catch {
    // Ignore
  }
}

export function exportSheetAsTextFile(sheet: Sheet): void {
  const safeName =
    sheet.title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u0e00-\u0e7f]+/gi, '-')
      .replace(/^-+|-+$/g, '') || 'taokub-sheet';

  const blob = new Blob([sheet.content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function readImportedTextFile(
  file: File,
): Promise<{ title: string; content: string }> {
  const content = await file.text();
  const baseName = file.name.replace(/\.(txt|numi|md)$/i, '').trim();
  const title = baseName || 'Imported Sheet';
  return { title, content };
}
