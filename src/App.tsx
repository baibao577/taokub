import { Component, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { Toast } from '@base-ui/react/toast';
import { X } from '@phosphor-icons/react';
import { evaluateDocument } from './engine';
import type { DocumentEvalResult, FxRateMap } from './engine/types';
import { fetchFxRates, getCachedOrFallbackFx } from './services/fxRates';
import { exportToMarkdownTable } from './services/markdownExport';
import {
  createSheetFromTemplate,
  exportSheetAsTextFile,
  generateSheetId,
  loadActiveSheetId,
  loadLayoutMode,
  loadSheets,
  loadSidebarOpen,
  loadTheme,
  readImportedTextFile,
  saveActiveSheetId,
  saveLayoutMode,
  saveSheets,
  saveSidebarOpen,
  saveTheme,
  type LayoutMode,
  type Sheet,
  type ThemeMode,
} from './services/storage';
import type { SheetTemplate } from './services/templates';
import { SheetEditor } from './ui/SheetEditor';
import { Sidebar, type SheetPreviewMeta } from './ui/Sidebar';
import { StatusBar } from './ui/StatusBar';
import { SyntaxDialog } from './ui/SyntaxDialog';
import { Topbar } from './ui/Topbar';

class EditorErrorBoundary extends Component<
  { children: ReactNode; resetKey: string },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="mx-auto my-10 max-w-md rounded-2xl border p-6 text-center glass-sheet">
          <p className="text-sm font-semibold" style={{ color: 'var(--danger)' }}>
            Editor recovered from an unexpected error
          </p>
          <p className="mt-1 font-mono-calc text-xs" style={{ color: 'var(--text-secondary)' }}>
            {this.state.error.message}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="mt-4 rounded-full px-4 py-1.5 text-xs font-semibold"
            style={{ backgroundColor: 'var(--accent)', color: '#ffffff' }}
          >
            Reload Editor
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function ToastList() {
  const { toasts } = Toast.useToastManager();

  return (
    <Toast.Portal>
      <Toast.Viewport className="fixed right-4 bottom-10 z-50 flex w-[300px] max-w-[calc(100vw-2rem)] flex-col gap-2 outline-none">
        {toasts.map((toast) => (
          <Toast.Root
            key={toast.id}
            toast={toast}
            className="flex items-start justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs shadow-lg transition-all"
            style={{
              backgroundColor: 'var(--bg-paper)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <Toast.Content className="min-w-0 flex-1">
              {toast.title && (
                <Toast.Title className="font-semibold">
                  {toast.title}
                </Toast.Title>
              )}
              {toast.description && (
                <Toast.Description
                  className="mt-0.5 truncate"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {toast.description}
                </Toast.Description>
              )}
            </Toast.Content>
            <Toast.Close
              aria-label="Dismiss notification"
              className="flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-muted)' }}
            >
              <X size={12} />
            </Toast.Close>
          </Toast.Root>
        ))}
      </Toast.Viewport>
    </Toast.Portal>
  );
}

function AppShell() {
  const toastManager = Toast.useToastManager();

  const [sheets, setSheets] = useState<Sheet[]>(() => loadSheets());
  const [activeSheetId, setActiveSheetId] = useState<string>(() =>
    loadActiveSheetId(sheets),
  );
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(() =>
    loadLayoutMode(),
  );
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    loadSidebarOpen(),
  );
  const [syntaxOpen, setSyntaxOpen] = useState(false);

  const [fx, setFx] = useState<FxRateMap>(() => getCachedOrFallbackFx());
  const [fxRefreshing, setFxRefreshing] = useState(false);

  // Sync theme attribute to <html>
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    saveTheme(theme);
  }, [theme]);

  // Persist sheets, active sheet, layout, and sidebar state
  useEffect(() => {
    saveSheets(sheets);
  }, [sheets]);

  useEffect(() => {
    if (activeSheetId) saveActiveSheetId(activeSheetId);
  }, [activeSheetId]);

  useEffect(() => {
    saveLayoutMode(layoutMode);
  }, [layoutMode]);

  useEffect(() => {
    saveSidebarOpen(sidebarOpen);
  }, [sidebarOpen]);

  // Background FX rate refresh on mount (respects 12h cache)
  useEffect(() => {
    let cancelled = false;
    fetchFxRates(false).then((nextFx) => {
      if (!cancelled) setFx(nextFx);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Keyboard shortcut: Cmd/Ctrl + \ toggles sidebar
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        setSidebarOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeSheet = useMemo(
    () => sheets.find((s) => s.id === activeSheetId) ?? sheets[0],
    [sheets, activeSheetId],
  );

  // Evaluate all sheets so sidebar headlines and active sheet stay live
  const evalMap = useMemo(() => {
    const map: Record<string, DocumentEvalResult> = {};
    for (const sheet of sheets) {
      map[sheet.id] = evaluateDocument(sheet.content, { fx });
    }
    return map;
  }, [sheets, fx]);

  const activeEval: DocumentEvalResult = useMemo(
    () =>
      evalMap[activeSheet.id] ?? evaluateDocument(activeSheet.content, { fx }),
    [evalMap, activeSheet, fx],
  );

  const sheetMeta = useMemo(() => {
    const meta: Record<string, SheetPreviewMeta> = {};
    for (const sheet of sheets) {
      const res = evalMap[sheet.id];
      meta[sheet.id] = {
        lineCount: sheet.content.split('\n').length,
        headline: res?.headline ?? null,
      };
    }
    return meta;
  }, [sheets, evalMap]);

  const notify = useCallback(
    (title: string, description?: string) => {
      toastManager.add({ title, description });
    },
    [toastManager],
  );

  const handleContentChange = useCallback(
    (nextContent: string) => {
      const now = new Date().toISOString();
      setSheets((prev) =>
        prev.map((s) =>
          s.id === activeSheet.id
            ? { ...s, content: nextContent, updatedAt: now }
            : s,
        ),
      );
    },
    [activeSheet.id],
  );

  const handleRenameSheet = useCallback((id: string, nextTitle: string) => {
    const now = new Date().toISOString();
    setSheets((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, title: nextTitle, updatedAt: now } : s,
      ),
    );
  }, []);

  const handleCreateFromTemplate = useCallback(
    (template: SheetTemplate) => {
      const created = createSheetFromTemplate(template);
      setSheets((prev) => [created, ...prev]);
      setActiveSheetId(created.id);
      notify('Created sheet', created.title);
    },
    [notify],
  );

  const handleDuplicateSheet = useCallback(
    (id: string) => {
      const source = sheets.find((s) => s.id === id);
      if (!source) return;
      const copy: Sheet = {
        ...source,
        id: generateSheetId(),
        title: `${source.title} (Copy)`,
        updatedAt: new Date().toISOString(),
      };
      setSheets((prev) => {
        const idx = prev.findIndex((s) => s.id === id);
        const next = [...prev];
        next.splice(idx + 1, 0, copy);
        return next;
      });
      setActiveSheetId(copy.id);
      notify('Duplicated sheet', copy.title);
    },
    [sheets, notify],
  );

  const handleDeleteSheet = useCallback(
    (id: string) => {
      if (sheets.length <= 1) return;
      const target = sheets.find((s) => s.id === id);
      const remaining = sheets.filter((s) => s.id !== id);
      setSheets(remaining);
      if (activeSheetId === id && remaining[0]) {
        setActiveSheetId(remaining[0].id);
      }
      if (target) {
        notify('Deleted sheet', target.title);
      }
    },
    [sheets, activeSheetId, notify],
  );

  const handleImportFile = useCallback(
    async (file: File) => {
      try {
        const { title, content } = await readImportedTextFile(file);
        const imported: Sheet = {
          id: generateSheetId(),
          title,
          tag: 'Imported',
          content,
          updatedAt: new Date().toISOString(),
        };
        setSheets((prev) => [imported, ...prev]);
        setActiveSheetId(imported.id);
        notify('Imported sheet', file.name);
      } catch {
        notify('Import failed', `Could not read ${file.name}`);
      }
    },
    [notify],
  );

  const handleCopyValue = useCallback(
    async (val: string, label?: string) => {
      try {
        await navigator.clipboard.writeText(val);
        notify('Copied value', label ? `${label}: ${val}` : val);
      } catch {
        notify('Copy failed', 'Clipboard access was blocked');
      }
    },
    [notify],
  );

  const handleCopyMarkdown = useCallback(async () => {
    const md = exportToMarkdownTable(activeEval);
    try {
      await navigator.clipboard.writeText(md);
      notify('Copied Markdown table', activeSheet.title);
    } catch {
      notify('Copy failed', 'Clipboard access was blocked');
    }
  }, [activeEval, activeSheet.title, notify]);

  const handleExportText = useCallback(() => {
    exportSheetAsTextFile(activeSheet);
    notify('Exported .txt file', `${activeSheet.title}.txt`);
  }, [activeSheet, notify]);

  const handleRefreshFx = useCallback(async () => {
    setFxRefreshing(true);
    const nextFx = await fetchFxRates(true);
    setFx(nextFx);
    setFxRefreshing(false);
    if (nextFx.source === 'live') {
      notify('Exchange rates updated', 'Live FX rates refreshed');
    } else {
      notify('Using offline rates', 'Could not reach FX CDN');
    }
  }, [notify]);

  return (
    <div className="taokub-backdrop flex h-full w-full flex-col overflow-hidden">
      <Topbar
        title={activeSheet.title}
        tag={activeSheet.tag}
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        onRenameTitle={(next) => handleRenameSheet(activeSheet.id, next)}
        layoutMode={layoutMode}
        onLayoutModeChange={setLayoutMode}
        theme={theme}
        onToggleTheme={() =>
          setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
        }
        onCopyMarkdown={handleCopyMarkdown}
        onExportText={handleExportText}
        onOpenSyntax={() => setSyntaxOpen(true)}
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          open={sidebarOpen}
          onCloseMobile={() => {
            if (window.innerWidth < 768) {
              setSidebarOpen(false);
            }
          }}
          sheets={sheets}
          activeSheetId={activeSheet.id}
          sheetMeta={sheetMeta}
          onSelectSheet={setActiveSheetId}
          onCreateFromTemplate={handleCreateFromTemplate}
          onRenameSheet={handleRenameSheet}
          onDuplicateSheet={handleDuplicateSheet}
          onDeleteSheet={handleDeleteSheet}
          onImportFile={handleImportFile}
          fx={fx}
          fxRefreshing={fxRefreshing}
          onRefreshFx={handleRefreshFx}
        />

        <main className="min-w-0 flex-1 overflow-y-auto">
          <EditorErrorBoundary resetKey={activeSheet.id}>
            <SheetEditor
              content={activeSheet.content}
              onChange={handleContentChange}
              evalResult={activeEval}
              layoutMode={layoutMode}
              theme={theme}
              onCopyValue={handleCopyValue}
            />
          </EditorErrorBoundary>
        </main>
      </div>

      <StatusBar evalResult={activeEval} fx={fx} />

      <SyntaxDialog open={syntaxOpen} onOpenChange={setSyntaxOpen} />
      <ToastList />
    </div>
  );
}

export function App() {
  return (
    <Toast.Provider timeout={2600}>
      <AppShell />
    </Toast.Provider>
  );
}

export default App;
