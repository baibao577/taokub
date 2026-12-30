import { useRef, useState } from 'react';
import { Menu } from '@base-ui/react/menu';
import {
  AirplaneTilt,
  ArrowsClockwise,
  CopySimple,
  DotsThree,
  DownloadSimple,
  FileText,
  PencilSimple,
  PiggyBank,
  Timer,
  Trash,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import type { FxRateMap } from '../engine/types';
import { formatFxUpdatedAgo } from '../services/fxRates';
import type { Sheet } from '../services/storage';
import {
  STARTER_TEMPLATES,
  type SheetTemplate,
  type TemplateIconKey,
} from '../services/templates';

export interface SheetPreviewMeta {
  lineCount: number;
  headline: string | null;
}

export interface SidebarProps {
  open: boolean;
  onCloseMobile: () => void;
  sheets: Sheet[];
  activeSheetId: string;
  sheetMeta: Record<string, SheetPreviewMeta>;
  onSelectSheet: (id: string) => void;
  onCreateFromTemplate: (template: SheetTemplate) => void;
  onRenameSheet: (id: string, nextTitle: string) => void;
  onDuplicateSheet: (id: string) => void;
  onDeleteSheet: (id: string) => void;
  onImportFile: (file: File) => void;
  onExportText: () => void;
  fx: FxRateMap;
  fxRefreshing: boolean;
  onRefreshFx: () => void;
}

function TemplateIcon({ iconKey }: { iconKey: TemplateIconKey }) {
  switch (iconKey) {
    case 'travel':
      return <AirplaneTilt size={16} weight="duotone" />;
    case 'manday':
      return <Timer size={16} weight="duotone" />;
    case 'budget':
      return <PiggyBank size={16} weight="duotone" />;
    case 'blank':
    default:
      return <FileText size={16} weight="duotone" />;
  }
}

export function Sidebar({
  open,
  onCloseMobile,
  sheets,
  activeSheetId,
  sheetMeta,
  onSelectSheet,
  onCreateFromTemplate,
  onRenameSheet,
  onDuplicateSheet,
  onDeleteSheet,
  onImportFile,
  onExportText,
  fx,
  fxRefreshing,
  onRefreshFx,
}: SidebarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const startRename = (sheet: Sheet) => {
    setRenamingId(sheet.id);
    setRenameDraft(sheet.title);
  };

  const commitRename = (sheet: Sheet) => {
    const trimmed = renameDraft.trim();
    if (trimmed && trimmed !== sheet.title) {
      onRenameSheet(sheet.id, trimmed);
    }
    setRenamingId(null);
  };

  const fxDotColor =
    fx.source === 'live'
      ? '#10b981'
      : fx.source === 'cached'
        ? '#f59e0b'
        : '#94a3b8';

  const fxLabel =
    fx.source === 'live'
      ? 'FX Live'
      : fx.source === 'cached'
        ? 'FX Cached'
        : 'FX Offline';

  const renderSidebarBody = (isMobileDrawer: boolean) => (
    <aside
      className={`${
        isMobileDrawer ? 'glass-drawer' : 'glass-sidebar'
      } flex h-full w-[264px] shrink-0 flex-col border-r select-none md:w-[240px]`}
      style={{ borderColor: 'var(--border-subtle)' }}
    >
      {/* Mobile drawer header */}
      <div
        className="flex h-12 items-center justify-between border-b px-3.5 md:hidden"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2">
          <span
            className="flex h-6 w-6 items-center justify-center rounded-lg text-xs font-bold"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent-text)',
            }}
          >
            =
          </span>
          <span
            className="text-sm font-semibold"
            style={{ color: 'var(--text-primary)' }}
          >
            taokub
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <X size={16} />
        </button>
      </div>

      {/* Scrollable middle section */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3">
        {/* MY SHEETS */}
        <div className="mb-4">
          <div
            className="mb-1.5 flex items-center justify-between px-2 text-[10px] font-semibold tracking-wider uppercase"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>MY SHEETS</span>
            <span className="tabular-nums">{sheets.length}</span>
          </div>

          <ul className="space-y-0.5">
            {sheets.map((sheet) => {
              const isActive = sheet.id === activeSheetId;
              const meta = sheetMeta[sheet.id];
              const isRenaming = renamingId === sheet.id;

              return (
                <li key={sheet.id} className="group relative">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (!isRenaming) {
                        onSelectSheet(sheet.id);
                        onCloseMobile();
                      }
                    }}
                    onKeyDown={(e) => {
                      if (!isRenaming && (e.key === 'Enter' || e.key === ' ')) {
                        e.preventDefault();
                        onSelectSheet(sheet.id);
                        onCloseMobile();
                      }
                    }}
                    className="flex w-full cursor-pointer items-start justify-between gap-1.5 rounded-lg px-2 py-2 text-left transition-colors"
                    style={{
                      backgroundColor: isActive
                        ? 'var(--bg-active)'
                        : 'transparent',
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <input
                          type="text"
                          autoFocus
                          value={renameDraft}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => commitRename(sheet)}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === 'Enter') commitRename(sheet);
                            if (e.key === 'Escape') setRenamingId(null);
                          }}
                          className="w-full rounded px-1 py-0.5 text-xs font-medium outline-none"
                          style={{
                            backgroundColor: 'var(--bg-paper)',
                            color: 'var(--text-primary)',
                            boxShadow: '0 0 0 1px var(--accent)',
                          }}
                        />
                      ) : (
                        <div
                          className="truncate text-xs font-medium"
                          style={{
                            color: isActive
                              ? 'var(--accent-text)'
                              : 'var(--text-primary)',
                          }}
                        >
                          {sheet.title}
                        </div>
                      )}

                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px]">
                        <span
                          className="tabular-nums"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {meta?.lineCount ?? 0} lines
                        </span>
                        {meta?.headline && (
                          <span
                            className="truncate font-mono-calc text-[11px] font-medium"
                            style={{
                              color: isActive
                                ? 'var(--accent-text)'
                                : 'var(--text-secondary)',
                            }}
                          >
                            {meta.headline}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Base UI Menu per sheet */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <Menu.Root>
                        <Menu.Trigger
                          aria-label={`Actions for ${sheet.title}`}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded opacity-60 transition-opacity hover:bg-[var(--bg-hover)] hover:opacity-100 group-hover:opacity-100"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <DotsThree size={16} weight="bold" />
                        </Menu.Trigger>
                        <Menu.Portal>
                          <Menu.Positioner sideOffset={4} align="end">
                            <Menu.Popup
                              className="glass-popover z-50 min-w-[144px] rounded-xl p-1 outline-none"
                            >
                              <Menu.Item
                                onClick={() => startRename(sheet)}
                                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs outline-none data-[highlighted]:bg-[var(--bg-hover)]"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                <PencilSimple size={14} />
                                Rename
                              </Menu.Item>
                              <Menu.Item
                                onClick={() => onDuplicateSheet(sheet.id)}
                                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs outline-none data-[highlighted]:bg-[var(--bg-hover)]"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                <CopySimple size={14} />
                                Duplicate
                              </Menu.Item>
                              <Menu.Separator
                                className="my-1 h-px"
                                style={{
                                  backgroundColor: 'var(--border-subtle)',
                                }}
                              />
                              <Menu.Item
                                disabled={sheets.length <= 1}
                                onClick={() => onDeleteSheet(sheet.id)}
                                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs outline-none data-[highlighted]:bg-[var(--danger-soft)] data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40"
                                style={{ color: 'var(--danger)' }}
                              >
                                <Trash size={14} />
                                Delete
                              </Menu.Item>
                            </Menu.Popup>
                          </Menu.Positioner>
                        </Menu.Portal>
                      </Menu.Root>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        {/* + NEW FROM TEMPLATE */}
        <div>
          <div
            className="mb-1.5 px-2 text-[10px] font-semibold tracking-wider uppercase"
            style={{ color: 'var(--text-muted)' }}
          >
            + NEW FROM TEMPLATE
          </div>
          <div className="space-y-0.5">
            {STARTER_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => {
                  onCreateFromTemplate(tpl);
                  onCloseMobile();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span style={{ color: 'var(--accent-text)' }}>
                  <TemplateIcon iconKey={tpl.iconKey} />
                </span>
                <span className="truncate">{tpl.title}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Footer: FX status pill + Import .txt / .numi */}
      <div
        className="space-y-1 border-t p-2.5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <button
          type="button"
          onClick={onRefreshFx}
          disabled={fxRefreshing}
          title="Click to refresh live exchange rates"
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-60"
          style={{
            backgroundColor: 'var(--glass-pill)',
            color: 'var(--text-secondary)',
          }}
        >
          <span className="flex items-center gap-1.5 font-medium">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: fxDotColor }}
            />
            {fxLabel}
          </span>
          <span
            className="flex items-center gap-1 text-[10px]"
            style={{ color: 'var(--text-muted)' }}
          >
            {fxRefreshing ? 'refreshing…' : formatFxUpdatedAgo(fx.updatedAt)}
            <ArrowsClockwise
              size={12}
              className={fxRefreshing ? 'animate-spin' : ''}
            />
          </span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,.numi,.md,text/plain"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onImportFile(file);
              e.target.value = '';
            }
          }}
        />
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <UploadSimple size={14} />
            Import
          </button>
          <button
            type="button"
            onClick={() => {
              onExportText();
              onCloseMobile();
            }}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <DownloadSimple size={14} />
            Export .txt
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      {open && (
        <div className="hidden h-full md:block">{renderSidebarBody(false)}</div>
      )}

      {/* Mobile slide-over drawer */}
      {open && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-slate-950/35 backdrop-blur-md"
            style={{ WebkitBackdropFilter: 'blur(12px)' }}
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-2xl">
            {renderSidebarBody(true)}
          </div>
        </div>
      )}
    </>
  );
}
