import { CheckCircle, CloudSlash, CurrencyCircleDollar } from '@phosphor-icons/react';
import type { DocumentEvalResult, FxRateMap } from '../engine/types';
import { formatFxUpdatedAgo } from '../services/fxRates';

export interface StatusBarProps {
  evalResult: DocumentEvalResult;
  fx: FxRateMap;
  hoursPerManday?: number;
}

export function StatusBar({
  evalResult,
  fx,
  hoursPerManday = 8,
}: StatusBarProps) {
  const overrideEntries = Object.entries(evalResult.fxOverrides);
  const { evaluatedCount, checkedCount, skippedCount } = evalResult.stats;

  const fxSummary =
    overrideEntries.length > 0
      ? overrideEntries
          .slice(0, 2)
          .map(
            ([src, ov]) =>
              `1 ${src.toUpperCase()} = ${ov.rate} ${ov.target.toUpperCase()}`,
          )
          .join(' · ')
      : `FX ${fx.source} (${formatFxUpdatedAgo(fx.updatedAt)})`;

  return (
    <footer
      className="glass-chrome hidden h-[30px] shrink-0 items-center justify-between gap-3 border-t px-4 text-[11px] select-none sm:flex"
      style={{
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-muted)',
      }}
    >
      {/* Left: local offline save + effort ratio + FX status/override */}
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex shrink-0 items-center gap-1">
          <CloudSlash size={13} />
          <span className="hidden sm:inline">Saved locally · Offline ready</span>
          <span className="sm:hidden">Local</span>
        </span>

        <span
          className="hidden h-3 w-px sm:inline-block"
          style={{ backgroundColor: 'var(--border-subtle)' }}
        />

        <span className="hidden shrink-0 font-mono-calc md:inline">
          1 md = {hoursPerManday} hr
        </span>

        <span
          className="hidden h-3 w-px md:inline-block"
          style={{ backgroundColor: 'var(--border-subtle)' }}
        />

        <span
          className="flex min-w-0 items-center gap-1 truncate font-mono-calc"
          style={{
            color:
              overrideEntries.length > 0
                ? 'var(--accent-text)'
                : 'var(--text-muted)',
          }}
        >
          <CurrencyCircleDollar size={13} className="shrink-0" />
          <span className="truncate">{fxSummary}</span>
        </span>
      </div>

      {/* Right: evaluated / checked / skipped stats */}
      <div className="flex shrink-0 items-center gap-3 tabular-nums">
        <span>{evaluatedCount} calc</span>
        {(checkedCount > 0 || skippedCount > 0) && (
          <span className="flex items-center gap-1">
            <CheckCircle size={13} style={{ color: 'var(--accent-text)' }} />
            <span>{checkedCount}</span>
            {skippedCount > 0 && (
              <span style={{ color: 'var(--text-muted)' }}>
                · {skippedCount} skipped
              </span>
            )}
          </span>
        )}
      </div>
    </footer>
  );
}
