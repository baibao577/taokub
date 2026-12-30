import { useCallback, useEffect, useRef, useState } from 'react';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentLess,
  indentMore,
  indentWithTab,
} from '@codemirror/commands';
import { CheckSquare, TextIndent, TextOutdent } from '@phosphor-icons/react';
import { foldGutter, foldedRanges, foldService, indentUnit } from '@codemirror/language';
import {
  Compartment,
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
} from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
  highlightActiveLine,
  keymap,
} from '@codemirror/view';
import type { DocumentEvalResult, LineEvalResult } from '../engine/types';

export interface SheetEditorProps {
  content: string;
  onChange: (next: string) => void;
  evalResult: DocumentEvalResult;
  layoutMode: 'aligned' | 'inline';
  theme: 'light' | 'dark';
  onCopyValue: (val: string, label?: string) => void;
}

interface EditorMetaPayload {
  evalResult: DocumentEvalResult;
  layoutMode: 'aligned' | 'inline';
}

interface PositionedRow {
  lineIndex: number;
  top: number;
  height: number;
  leaderLeft: number;
  line: LineEvalResult;
}

const setMetaEffect = StateEffect.define<EditorMetaPayload>();

class CheckboxWidget extends WidgetType {
  constructor(
    private readonly checked: boolean,
    private readonly from: number,
    private readonly to: number,
  ) {
    super();
  }

  eq(other: CheckboxWidget): boolean {
    return (
      this.checked === other.checked &&
      this.from === other.from &&
      this.to === other.to
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'taokub-checkbox-widget';
    btn.dataset.checked = String(this.checked);
    btn.setAttribute('aria-label', this.checked ? 'Uncheck item' : 'Check item');
    btn.textContent = this.checked ? '✓' : '';
    btn.onmousedown = (e) => {
      e.preventDefault();
      view.dispatch({
        changes: {
          from: this.from,
          to: this.to,
          insert: this.checked ? '[ ]' : '[x]',
        },
      });
    };
    return btn;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

class InlineResultWidget extends WidgetType {
  constructor(
    private readonly line: LineEvalResult,
    private readonly onCopy: (val: string, label?: string) => void,
  ) {
    super();
  }

  eq(other: InlineResultWidget): boolean {
    return (
      this.line.formatted === other.line.formatted &&
      this.line.role === other.line.role &&
      this.line.error === other.line.error
    );
  }

  toDOM(): HTMLElement {
    const wrap = document.createElement('span');
    wrap.className = 'taokub-inline-result';

    const arrow = document.createElement('span');
    arrow.className = 'taokub-inline-arrow';
    arrow.textContent = '→';
    wrap.appendChild(arrow);

    const badge = document.createElement('span');
    if (this.line.error) {
      badge.className = 'taokub-pill-error';
      badge.textContent = `⚠ ${this.line.error}`;
    } else if (this.line.role === 'skipped') {
      badge.className = 'taokub-pill-skipped';
      badge.textContent = 'skipped';
    } else if (this.line.role === 'total') {
      badge.className = 'taokub-pill-total';
      badge.textContent = this.line.formatted;
    } else if (this.line.role === 'parent') {
      badge.className = 'taokub-pill-parent';
      badge.textContent = this.line.formatted;
    } else {
      badge.style.color =
        this.line.role === 'secondary'
          ? 'var(--accent-text)'
          : this.line.role === 'meta'
            ? 'var(--text-muted)'
            : 'var(--text-secondary)';
      if (this.line.role === 'secondary') badge.style.fontWeight = '600';
      badge.textContent = this.line.formatted;
    }

    if (this.line.trace) {
      wrap.title = `${this.line.trace.title}: ${this.line.trace.formula} (${this.line.trace.meta})`;
    }
    if (this.line.copyValue && !this.line.error && this.line.role !== 'skipped') {
      wrap.onmousedown = (e) => {
        e.preventDefault();
        this.onCopy(this.line.copyValue, this.line.label ?? undefined);
      };
    }

    wrap.appendChild(badge);
    return wrap;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

function renderFormattedValue(formatted: string) {
  // Split trailing unit/currency code (e.g. "87,390 THB" -> "87,390" + "THB")
  // so digits carry primary visual weight while the unit stays neat and quiet.
  const match = formatted.match(/^([-−$€£¥฿]?[\d,.]+%?)(\s+)(.+)$/);
  if (!match) return formatted;
  return (
    <>
      <span>{match[1]}</span>
      <span className="taokub-unit-suffix">{match[3]}</span>
    </>
  );
}

function buildDecorations(
  state: EditorState,
  meta: EditorMetaPayload | null,
  onCopy: (val: string, label?: string) => void,
): DecorationSet {
  if (!meta) return Decoration.none;
  const { evalResult, layoutMode } = meta;

  const entries: Array<{ from: number; to: number; deco: Decoration }> = [];
  let seenTotalDivider = false;

  for (const lineRes of evalResult.lines) {
    if (!lineRes) continue;
    const docLineNo = lineRes.lineIndex + 1;
    if (docLineNo > state.doc.lines) break;
    const docLine = state.doc.line(docLineNo);

    // Line-level classes (heading, comment, parent, total divider, skipped, indent guides)
    const lineClasses: string[] = [];
    if (lineRes.kind === 'heading') {
      lineClasses.push('cm-taokub-heading');
      seenTotalDivider = false;
    }
    if (lineRes.kind === 'comment') {
      lineClasses.push('cm-taokub-comment');
    }
    if (lineRes.kind === 'parent_group') {
      lineClasses.push('cm-taokub-parent');
    }
    if (lineRes.role === 'total' && !seenTotalDivider) {
      lineClasses.push('cm-taokub-total-top');
      seenTotalDivider = true;
    }
    if (lineRes.checkbox === 'unchecked') lineClasses.push('cm-taokub-skipped');
    if (lineRes.depth === 1) lineClasses.push('cm-taokub-depth-1');
    if (lineRes.depth === 2) lineClasses.push('cm-taokub-depth-2');
    if (lineRes.depth >= 3) lineClasses.push('cm-taokub-depth-3');

    if (lineClasses.length > 0) {
      entries.push({
        from: docLine.from,
        to: docLine.from,
        deco: Decoration.line({ class: lineClasses.join(' ') }),
      });
    }

    // Syntax highlight marks + clickable checkbox widget
    for (const span of lineRes.highlights) {
      const from = Math.min(docLine.from + span.from, docLine.to);
      const to = Math.min(docLine.from + span.to, docLine.to);
      if (to <= from) continue;

      if (span.kind === 'checkbox' && lineRes.checkbox) {
        entries.push({
          from,
          to,
          deco: Decoration.replace({
            widget: new CheckboxWidget(lineRes.checkbox === 'checked', from, to),
          }),
        });
      } else {
        entries.push({
          from,
          to,
          deco: Decoration.mark({ class: `tok-${span.kind}` }),
        });
      }
    }

    // Inline mode result widget right after text
    if (layoutMode === 'inline' && (lineRes.formatted || lineRes.error || lineRes.role === 'skipped')) {
      entries.push({
        from: docLine.to,
        to: docLine.to,
        deco: Decoration.widget({
          widget: new InlineResultWidget(lineRes, onCopy),
          side: 1,
        }),
      });
    }
  }

  // Sort strictly by from, then side/to as required by RangeSetBuilder
  entries.sort((a, b) => a.from - b.from || a.to - b.to);

  const builder = new RangeSetBuilder<Decoration>();
  for (const e of entries) {
    // Guard against overlapping replace decorations
    try {
      builder.add(e.from, e.to, e.deco);
    } catch {
      // Skip overlapping span safely
    }
  }
  return builder.finish();
}

export function SheetEditor({
  content,
  onChange,
  evalResult,
  layoutMode,
  onCopyValue,
}: SheetEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onCopyRef = useRef(onCopyValue);
  const evalRef = useRef(evalResult);
  const layoutRef = useRef(layoutMode);

  onChangeRef.current = onChange;
  onCopyRef.current = onCopyValue;
  evalRef.current = evalResult;
  layoutRef.current = layoutMode;

  const [rows, setRows] = useState<PositionedRow[]>([]);
  const [hoveredLine, setHoveredLine] = useState<number | null>(null);

  const measureRows = useCallback(() => {
    const view = viewRef.current;
    const host = hostRef.current;
    if (!view || !host || layoutRef.current !== 'aligned') {
      setRows([]);
      return;
    }

    const hostRect = host.getBoundingClientRect();
    const docOffsetTop = view.documentTop - hostRect.top;
    const folded = foldedRanges(view.state);
    const seenBlockTops = new Set<number>();
    const next: PositionedRow[] = [];

    for (const lineRes of evalRef.current.lines) {
      if (!lineRes) continue;
      if (!lineRes.formatted && !lineRes.error && lineRes.role !== 'skipped') continue;
      const docLineNo = lineRes.lineIndex + 1;
      if (docLineNo > view.state.doc.lines) break;
      const docLine = view.state.doc.line(docLineNo);

      // Skip any line whose start falls inside a folded range
      let hiddenByFold = false;
      folded.between(docLine.from, docLine.from, (from, to) => {
        if (docLine.from > from && docLine.from <= to) {
          hiddenByFold = true;
        }
      });
      if (hiddenByFold) continue;

      const block = view.lineBlockAt(docLine.from);
      if (block.height <= 0) continue;

      // Guarantee two pills can never overlap on the same visual line block
      const blockTopKey = Math.round(block.top);
      if (seenBlockTops.has(blockTopKey)) continue;
      seenBlockTops.add(blockTopKey);

      let leaderLeft = 0;
      try {
        // If this line itself has a fold widget at its end, measure end of visible block
        let measurePos = docLine.to;
        folded.between(docLine.from, docLine.to, (_from, to) => {
          if (to > measurePos) measurePos = to;
        });
        const endCoords = view.coordsAtPos(measurePos);
        if (endCoords) {
          leaderLeft = Math.max(0, endCoords.right - hostRect.left + 14);
        }
      } catch {
        leaderLeft = 0;
      }

      next.push({
        lineIndex: lineRes.lineIndex,
        top: block.top + docOffsetTop,
        height: block.height,
        leaderLeft,
        line: lineRes,
      });
    }

    setRows(next);
  }, []);

  // Initialize CodeMirror 6 instance once
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const metaField = StateField.define<EditorMetaPayload | null>({
      create: () => ({ evalResult: evalRef.current, layoutMode: layoutRef.current }),
      update(value, tr) {
        for (const eff of tr.effects) {
          if (eff.is(setMetaEffect)) return eff.value;
        }
        return value;
      },
    });

    const decoField = StateField.define<DecorationSet>({
      create: (state) =>
        buildDecorations(
          state,
          { evalResult: evalRef.current, layoutMode: layoutRef.current },
          (v, l) => onCopyRef.current(v, l),
        ),
      update(deco, tr) {
        let metaChanged = false;
        for (const eff of tr.effects) {
          if (eff.is(setMetaEffect)) metaChanged = true;
        }
        if (metaChanged || tr.docChanged) {
          const meta = tr.state.field(metaField);
          return buildDecorations(tr.state, meta, (v, l) =>
            onCopyRef.current(v, l),
          );
        }
        return deco.map(tr.changes);
      },
      provide: (f) => EditorView.decorations.from(f),
    });

    const taokubFoldService = foldService.of((state, lineStart) => {
      const lineNo = state.doc.lineAt(lineStart).number;
      const lineRes = evalRef.current.lines[lineNo - 1];
      if (!lineRes || !lineRes.hasChildren || lineRes.foldEndLine === undefined) {
        return null;
      }
      const endDocLineNo = Math.min(lineRes.foldEndLine + 1, state.doc.lines);
      const startLine = state.doc.line(lineNo);
      const endLine = state.doc.line(endDocLineNo);
      if (endLine.to <= startLine.to) return null;
      return { from: startLine.to, to: endLine.to };
    });

    const wrapCompartment = new Compartment();

    const state = EditorState.create({
      doc: content,
      extensions: [
        history(),
        indentUnit.of('  '),
        highlightActiveLine(),
        EditorView.lineWrapping,
        wrapCompartment.of([]),
        taokubFoldService,
        foldGutter({
          openText: '▾',
          closedText: '▸',
        }),
        keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
        metaField,
        decoField,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
          const hasEffects = update.transactions.some((tr) => tr.effects.length > 0);
          if (
            update.docChanged ||
            update.geometryChanged ||
            update.viewportChanged ||
            hasEffects
          ) {
            requestAnimationFrame(() => measureRows());
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent: host });
    viewRef.current = view;

    const ro = new ResizeObserver(() => {
      requestAnimationFrame(() => measureRows());
    });
    ro.observe(host);

    requestAnimationFrame(() => measureRows());

    return () => {
      ro.disconnect();
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measureRows]);

  // Sync external sheet switches into CodeMirror doc
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== content) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: content },
      });
    }
  }, [content]);

  // Push fresh evaluation + layoutMode decorations into CM6 and re-measure
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: setMetaEffect.of({ evalResult, layoutMode }),
    });
    requestAnimationFrame(() => measureRows());
  }, [evalResult, layoutMode, measureRows]);

  const runIndent = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    indentMore(view);
  }, []);

  const runOutdent = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    indentLess(view);
  }, []);

  const toggleLineCheckbox = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    const head = view.state.selection.main.head;
    const line = view.state.doc.lineAt(head);
    const match = line.text.match(/^(\s*)(\[[ xX]\]\s?)/);
    if (match) {
      const start = line.from + match[1].length;
      const end = start + match[2].length;
      const isChecked = /\[[xX]\]/.test(match[2]);
      view.dispatch({
        changes: { from: start, to: end, insert: isChecked ? '[ ] ' : '[x] ' },
      });
    } else {
      const indentMatch = line.text.match(/^(\s*)/);
      const insertPos = line.from + (indentMatch ? indentMatch[1].length : 0);
      view.dispatch({
        changes: { from: insertPos, to: insertPos, insert: '[x] ' },
      });
    }
  }, []);

  const insertSnippet = useCallback((snippet: string) => {
    const view = viewRef.current;
    if (!view) return;
    const { from, to } = view.state.selection.main;
    view.dispatch({
      changes: { from, to, insert: snippet },
      selection: { anchor: from + snippet.length },
    });
  }, []);

  const [keyboardOffset, setKeyboardOffset] = useState(0);

  // Keep mobile quick-edit bar pinned cleanly above the virtual keyboard on iOS/Android
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const syncViewport = () => {
      const hiddenBottom = Math.max(
        0,
        window.innerHeight - vv.height - vv.offsetTop,
      );
      setKeyboardOffset(hiddenBottom);
    };
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    syncViewport();
    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
    };
  }, []);

  return (
    <div className="mx-auto w-full max-w-[840px] px-2 pt-2.5 pb-20 sm:px-6 sm:py-8">
      <div
        className="glass-sheet relative overflow-visible rounded-xl sm:rounded-2xl"
        style={{
          minHeight: '540px',
        }}
      >
        <div
          ref={hostRef}
          className={`taokub-cm-host relative ${
            layoutMode === 'aligned' ? 'layout-aligned' : 'layout-inline'
          }`}
        >
          {/* Synced right-hand result column + dotted leaders (Aligned Column mode) */}
          {layoutMode === 'aligned' && (
            <div className="pointer-events-none absolute inset-0 z-10">
              {rows.map((row) => {
                const { line } = row;
                const display = line.error
                  ? `⚠ ${line.error}`
                  : line.role === 'skipped'
                    ? 'skipped'
                    : line.formatted;
                const isClickable = Boolean(
                  line.copyValue && !line.error && line.role !== 'skipped',
                );
                const isHovered = hoveredLine === row.lineIndex;

                const isWrapped = row.height > 44;

                return (
                  <div
                    key={row.lineIndex}
                    className={`absolute right-0 left-0 flex justify-end pr-3 sm:pr-6 ${
                      isWrapped ? 'items-start pt-[3px]' : 'items-center'
                    }`}
                    style={{
                      top: `${row.top}px`,
                      height: `${row.height}px`,
                    }}
                  >
                    {/* Subtle dotted leader connecting text end to right result (desktop/tablet) */}
                    {row.leaderLeft > 0 && !isWrapped && (
                      <div
                        className="pointer-events-none absolute hidden transition-opacity duration-150 sm:block"
                        style={{
                          left: `${row.leaderLeft}px`,
                          right: '176px',
                          borderBottom: isHovered
                            ? '1.5px dotted var(--accent)'
                            : '1px dotted var(--border-strong)',
                          opacity: isHovered ? 0.7 : 0.35,
                        }}
                      />
                    )}

                    {/* Result pill */}
                    <div
                      className="pointer-events-auto relative flex items-center"
                      onMouseEnter={() => setHoveredLine(row.lineIndex)}
                      onMouseLeave={() =>
                        setHoveredLine((prev) =>
                          prev === row.lineIndex ? null : prev,
                        )
                      }
                    >
                      <button
                        type="button"
                        disabled={!isClickable}
                        onClick={() => {
                          if (isClickable) {
                            onCopyValue(line.copyValue, line.label ?? undefined);
                          }
                        }}
                        className={`font-mono-calc tabular-nums text-[12px] sm:text-[13.5px] transition-opacity ${
                          isClickable ? 'cursor-pointer hover:opacity-85' : 'cursor-default'
                        } ${
                          line.error
                            ? 'taokub-pill-error'
                            : line.role === 'skipped'
                              ? 'taokub-pill-skipped'
                              : line.role === 'total'
                                ? 'taokub-pill-total'
                                : line.role === 'parent'
                                  ? 'taokub-pill-parent'
                                  : ''
                        }`}
                        style={
                          line.error ||
                          line.role === 'skipped' ||
                          line.role === 'total' ||
                          line.role === 'parent'
                            ? undefined
                            : {
                                color:
                                  line.role === 'secondary'
                                    ? 'var(--accent-text)'
                                    : line.role === 'meta'
                                      ? 'var(--text-muted)'
                                      : 'var(--text-secondary)',
                                fontWeight: line.role === 'secondary' ? 600 : 400,
                              }
                        }
                      >
                        {line.error || line.role === 'skipped' || line.role === 'meta'
                          ? display
                          : renderFormattedValue(display)}
                      </button>

                      {/* Hover Parse Inspector — frosted glass popover */}
                      {isHovered && line.trace && (
                        <div className="glass-popover pointer-events-none absolute right-[calc(100%+14px)] z-30 w-[300px] rounded-2xl px-4 py-3 text-left">
                          <div className="mb-1 flex items-center justify-between text-[10px] font-bold tracking-wider uppercase">
                            <span style={{ color: 'var(--accent-text)' }}>
                              {line.trace.title}
                            </span>
                            <span style={{ color: 'var(--text-muted)' }}>
                              {isClickable ? 'Click to copy' : ''}
                            </span>
                          </div>
                          <div
                            className="font-mono-calc mb-1 text-[12px] font-medium"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {line.trace.formula}
                          </div>
                          <div
                            className="text-[11px] leading-snug"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {line.trace.meta}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Mobile-only quick-edit bar (swipeable horizontally without triggering taps or keyboard) */}
      <div
        className="glass-drawer fixed right-0 left-0 z-30 flex touch-pan-x items-center gap-1.5 overflow-x-auto border-t px-2.5 pt-2 sm:hidden"
        style={{
          bottom: `${keyboardOffset}px`,
          paddingBottom:
            keyboardOffset > 0
              ? '8px'
              : 'max(8px, env(safe-area-inset-bottom))',
          borderColor: 'var(--border-subtle)',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            runIndent();
          }}
          className="flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium active:scale-95"
          style={{
            backgroundColor: 'var(--glass-pill)',
            color: 'var(--text-primary)',
          }}
        >
          <TextIndent size={15} />
          <span>Indent</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            runOutdent();
          }}
          className="flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium active:scale-95"
          style={{
            backgroundColor: 'var(--glass-pill)',
            color: 'var(--text-primary)',
          }}
        >
          <TextOutdent size={15} />
          <span>Outdent</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleLineCheckbox();
          }}
          className="flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium active:scale-95"
          style={{
            backgroundColor: 'var(--accent-soft)',
            color: 'var(--accent-text)',
          }}
        >
          <CheckSquare size={15} weight="duotone" />
          <span>[x]</span>
        </button>

        <span
          className="mx-0.5 h-4 w-px shrink-0"
          style={{ backgroundColor: 'var(--border-subtle)' }}
        />

        {['sum', 'in THB', '+ 7%', 'ex 7%'].map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              insertSnippet(chip);
            }}
            className="font-mono-calc shrink-0 rounded-full px-3 py-1.5 text-[11.5px] font-medium active:scale-95"
            style={{
              backgroundColor: 'var(--glass-pill)',
              color: 'var(--text-secondary)',
            }}
          >
            {chip}
          </button>
        ))}
      </div>
    </div>
  );
}
