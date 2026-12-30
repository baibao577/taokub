import { useEffect, useRef, useState } from 'react';
import { ToggleGroup } from '@base-ui/react/toggle-group';
import { Toggle } from '@base-ui/react/toggle';
import {
  ArrowRight,
  Columns,
  Copy,
  DownloadSimple,
  Moon,
  Question,
  SidebarSimple,
  Sun,
} from '@phosphor-icons/react';
import type { LayoutMode, ThemeMode } from '../services/storage';

export interface TopbarProps {
  title: string;
  tag: string;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onRenameTitle: (nextTitle: string) => void;
  layoutMode: LayoutMode;
  onLayoutModeChange: (mode: LayoutMode) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onCopyMarkdown: () => void;
  onExportText: () => void;
  onOpenSyntax: () => void;
}

export function Topbar({
  title,
  tag,
  sidebarOpen,
  onToggleSidebar,
  onRenameTitle,
  layoutMode,
  onLayoutModeChange,
  theme,
  onToggleTheme,
  onCopyMarkdown,
  onExportText,
  onOpenSyntax,
}: TopbarProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(title);
  }, [title]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const commitTitle = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== title) {
      onRenameTitle(trimmed);
    } else {
      setDraft(title);
    }
  };

  return (
    <header
      className="glass-chrome flex h-12 shrink-0 items-center justify-between gap-2 border-b px-4 select-none"
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      {/* Left: Sidebar toggle, taokub mark, editable title, category tag */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onToggleSidebar}
          title={sidebarOpen ? 'Hide sidebar (⌘\\)' : 'Show sidebar (⌘\\)'}
          aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <SidebarSimple size={17} weight={sidebarOpen ? 'fill' : 'regular'} />
        </button>

        <div
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-xs font-bold tracking-tight"
          style={{
            backgroundColor: 'var(--accent-soft)',
            color: 'var(--accent-text)',
          }}
          title="taokub — เท่ากับ"
        >
          =
        </div>

        <span
          className="hidden text-xs font-semibold tracking-tight sm:inline"
          style={{ color: 'var(--text-muted)' }}
        >
          taokub
        </span>

        <span
          className="hidden text-xs sm:inline"
          style={{ color: 'var(--border-strong)' }}
        >
          /
        </span>

        {editing ? (
          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTitle();
              if (e.key === 'Escape') {
                setDraft(title);
                setEditing(false);
              }
            }}
            className="min-w-[140px] max-w-[280px] rounded px-1.5 py-0.5 text-sm font-semibold outline-none ring-1"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
              borderColor: 'var(--accent)',
              boxShadow: '0 0 0 1px var(--accent)',
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            title="Click to rename sheet"
            className="truncate max-w-[200px] sm:max-w-[280px] rounded px-1.5 py-0.5 text-left text-sm font-semibold transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            {title}
          </button>
        )}

        {tag && (
          <span
            className="hidden shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium md:inline-block"
            style={{
              backgroundColor: 'var(--glass-pill)',
              color: 'var(--text-secondary)',
            }}
          >
            {tag}
          </span>
        )}
      </div>

      {/* Right: Layout ToggleGroup, Copy Markdown, Export .txt, Theme toggle, ? Syntax */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        <button
          type="button"
          onClick={() =>
            onLayoutModeChange(layoutMode === 'aligned' ? 'inline' : 'aligned')
          }
          title={
            layoutMode === 'aligned'
              ? 'Switch to Inline → mode'
              : 'Switch to Aligned Column mode'
          }
          aria-label="Toggle aligned or inline results"
          className="flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-hover)] sm:hidden"
          style={{
            backgroundColor: 'var(--glass-pill)',
            color: 'var(--text-primary)',
          }}
        >
          {layoutMode === 'aligned' ? (
            <Columns size={15} />
          ) : (
            <ArrowRight size={15} />
          )}
        </button>

        <ToggleGroup
          value={[layoutMode]}
          onValueChange={(next) => {
            if (next.length > 0) {
              const mode = next[next.length - 1] as LayoutMode;
              if (mode === 'aligned' || mode === 'inline') {
                onLayoutModeChange(mode);
              }
            }
          }}
          aria-label="Result layout mode"
          className="hidden items-center rounded-full p-0.5 sm:flex"
          style={{
            backgroundColor: 'var(--bg-hover)',
          }}
        >
          <Toggle
            value="aligned"
            className="rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-all data-[pressed]:bg-[var(--bg-paper)] data-[pressed]:text-[var(--text-primary)] data-[pressed]:shadow-xs"
            style={{
              color:
                layoutMode === 'aligned'
                  ? 'var(--text-primary)'
                  : 'var(--text-muted)',
            }}
          >
            Aligned
          </Toggle>
          <Toggle
            value="inline"
            className="rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-all data-[pressed]:bg-[var(--bg-paper)] data-[pressed]:text-[var(--text-primary)] data-[pressed]:shadow-xs"
            style={{
              color:
                layoutMode === 'inline'
                  ? 'var(--text-primary)'
                  : 'var(--text-muted)',
            }}
          >
            Inline →
          </Toggle>
        </ToggleGroup>

        <button
          type="button"
          onClick={onCopyMarkdown}
          title="Copy evaluated sheet as Markdown table"
          className="flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Copy size={14} />
          <span className="hidden lg:inline">Copy MD</span>
        </button>

        <button
          type="button"
          onClick={onExportText}
          title="Export as .txt file"
          className="hidden h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)] sm:flex"
          style={{ color: 'var(--text-secondary)' }}
        >
          <DownloadSimple size={14} />
          <span className="hidden xl:inline">Export</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label="Toggle color theme"
          className="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        <button
          type="button"
          onClick={onOpenSyntax}
          title="Syntax quick reference"
          className="flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors hover:opacity-85"
          style={{
            backgroundColor: 'var(--accent-soft)',
            color: 'var(--accent-text)',
          }}
        >
          <Question size={14} weight="bold" />
          <span className="hidden sm:inline">Syntax</span>
        </button>
      </div>
    </header>
  );
}
