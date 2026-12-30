# taokub (เท่ากับ)

A clean, spreadsheet-free plain-text notepad calculator for everyday budgets, travel trip costing, manday estimation, and monthly cashflow. 100% front-end, offline-ready, and saved locally in your browser.

**Live app:** https://baibao577.github.io/taokub/

## Features

- **Indented Sub-items & Auto Sub-totals:** Indent with `Tab` (2 spaces) to group items (`Flights:`, `Hotels:`); parent lines auto-sum enabled children or apply modifiers (`Hotels (+ 10%):`, `Food (avg):`).
- **What-If Checkboxes (`[x]` / `[ ]`):** Click inline checkboxes to include/exclude optional costs live without deleting lines.
- **Labels as Auto-Variables:** Any `Label: expr` (including multi-word & Thai labels) becomes a reusable variable downstream (`Total Trip / 2`).
- **Excel & Business Math:** `sum`, `avg`/`average`, `min`, `max`, `median`, `count`, `round`, `pmt`, `compound`, `cagr`, plus `+ 7%`, reverse VAT (`1070 ex 7%`), `as % of`, and `at 30% margin`.
- **Currencies, Manday Rates & Units:** 18 currencies with cached live CDN FX rates + offline fallback + inline sheet overrides (`jpy = 0.23 thb`), effort/rate unit cancellation (`23.4 md * 18,000 THB/md`), physical units, and Thai area units (`rai`, `ngan`, `wah`).
- **Clean Glassmorphism Workspace:** Centered 840px frosted sheet, `Aligned | Inline →` toggle, Light/Dark themes, collapsible sub-items, hover Parse Inspector, `.txt`/`.numi` import/export, and one-click **Copy Markdown Table**.

## Development

```bash
npm install
npm test            # Run pure-TS calculation regression suite (Vitest)
npm run dev         # Start local dev server
npm run build       # Type-check and build static dist/
npm run calc        # Evaluate a text sheet via headless CLI
```
