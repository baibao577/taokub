import { Dialog } from '@base-ui/react/dialog';
import { X } from '@phosphor-icons/react';

export interface SyntaxDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface CheatsheetSection {
  title: string;
  items: { syntax: string; description: string }[];
}

const SECTIONS: CheatsheetSection[] = [
  {
    title: 'Sub-items & Indentation',
    items: [
      {
        syntax: 'Hotels:\n  Tokyo: 32,000 JPY * 3\n  Kyoto: 48,000 JPY',
        description: 'Parent line auto-sums indented children',
      },
      {
        syntax: 'Hotels (+ 10%):',
        description: 'Apply modifier to the parent group total',
      },
    ],
  },
  {
    title: 'What-If Checkboxes',
    items: [
      {
        syntax: '[x] Included item: 4,500 THB',
        description: 'Counted in parent sub-totals and sum',
      },
      {
        syntax: '[ ] Optional add-on: 12,000 THB',
        description: 'Skipped from totals (toggle anytime)',
      },
    ],
  },
  {
    title: 'Variables & References',
    items: [
      {
        syntax: 'rate = 18,000 THB/md',
        description: 'Define reusable rate or constant',
      },
      {
        syntax: 'Per Person: Total Trip / 2',
        description: 'Reference any previous label by name',
      },
    ],
  },
  {
    title: 'Excel-Style Functions',
    items: [
      {
        syntax: 'sum, avg, min, max, count',
        description: 'Aggregate top-level values above, or pass args',
      },
      {
        syntax: 'avg(Fixed Costs, Variable Costs)',
        description: 'Explicit function arguments supported',
      },
    ],
  },
  {
    title: 'VAT, Percentages & Margin',
    items: [
      {
        syntax: 'Subtotal + 7%',
        description: 'Add 7% VAT / tax or buffer',
      },
      {
        syntax: '10,700 THB ex 7%',
        description: 'Reverse VAT (extract pre-tax amount)',
      },
      {
        syntax: 'Saving as % of Income',
        description: 'Percentage ratio / margin calculation',
      },
    ],
  },
  {
    title: 'Currencies & FX Overrides',
    items: [
      {
        syntax: 'jpy = 0.23 thb',
        description: 'Lock custom exchange rate for this sheet',
      },
      {
        syntax: 'Grand Total in USD',
        description: 'Convert using live/cached FX rates',
      },
    ],
  },
  {
    title: 'Mandays & Effort Rates',
    items: [
      {
        syntax: '16 hr in md',
        description: 'Convert hours to mandays (1 md = 8 hr)',
      },
      {
        syntax: '12 md * 18,000 THB/md',
        description: 'Unit cancellation produces THB automatically',
      },
    ],
  },
];

export function SyntaxDialog({ open, onOpenChange }: SyntaxDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" />
        <Dialog.Popup
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[85vh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border shadow-2xl outline-none"
          style={{
            backgroundColor: 'var(--bg-paper)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          {/* Header */}
          <div
            className="flex items-center justify-between border-b px-5 py-3.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div>
              <Dialog.Title className="text-sm font-semibold">
                taokub Syntax Quick Reference
              </Dialog.Title>
              <Dialog.Description
                className="mt-0.5 text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                Write natural notes and math — indentation groups sub-totals automatically.
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Close syntax reference"
              className="flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X size={16} />
            </Dialog.Close>
          </div>

          {/* Body */}
          <div className="grid gap-4 overflow-y-auto p-5 sm:grid-cols-2">
            {SECTIONS.map((section) => (
              <section
                key={section.title}
                className="rounded-lg border p-3"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <h3
                  className="mb-2 text-[11px] font-semibold tracking-wider uppercase"
                  style={{ color: 'var(--accent-text)' }}
                >
                  {section.title}
                </h3>
                <div className="space-y-2.5">
                  {section.items.map((item) => (
                    <div key={item.syntax}>
                      <pre
                        className="overflow-x-auto rounded px-2 py-1 font-mono-calc text-[11.5px] leading-relaxed"
                        style={{
                          backgroundColor: 'var(--bg-paper)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {item.syntax}
                      </pre>
                      <p
                        className="mt-1 text-[11px]"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {item.description}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>

          {/* Footer */}
          <div
            className="flex items-center justify-between border-t px-5 py-2.5 text-[11px]"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            <span>Tip: Click any evaluated result to copy its value.</span>
            <span className="font-mono-calc">⌘\ / Ctrl+\ toggles sidebar</span>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
