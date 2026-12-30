// Pure TypeScript shared contracts for SheetPad calculation engine.
// Zero DOM or React dependencies.

export type Dimension =
  | 'scalar'
  | 'percent'
  | 'currency'
  | 'effort'
  | 'time'
  | 'length'
  | 'mass'
  | 'area'
  | 'volume'
  | 'data'
  | 'temperature'
  | 'rate';

export interface UnitSpec {
  code: string;        // Canonical code e.g. 'THB', 'USD', 'md', 'hr', 'km', 'm2'
  symbol?: string;     // Display prefix/suffix e.g. '$', '€', '¥', '฿'
  prefix?: boolean;    // True for '$12,000', false for '12,000 THB'
  dimension: Dimension;
  toBase: number;      // Factor to convert to dimension's base unit (unused for currency & temp)
  // For compound rates like 'THB/md' or 'USD/mo':
  numerator?: UnitSpec;
  denominator?: UnitSpec;
}

export interface CalcValue {
  amount: number;
  unit: UnitSpec | null; // null means plain scalar number
  isPercent?: boolean;   // e.g. 46.25% stored as amount=46.25, isPercent=true
}

export type TokenKind =
  | 'heading'
  | 'comment'
  | 'checkbox'
  | 'label'
  | 'number'
  | 'percent'
  | 'unit'
  | 'operator'
  | 'keyword'
  | 'function'
  | 'variable'
  | 'paren'
  | 'comma'
  | 'text';

export interface HighlightSpan {
  from: number; // 0-based column offset within the raw line
  to: number;
  kind: TokenKind;
}

export type LineKind =
  | 'blank'
  | 'heading'
  | 'comment'
  | 'fx_override'
  | 'parent_group'
  | 'expression'
  | 'text';

export interface LineNode {
  lineIndex: number;       // 0-based line number
  raw: string;             // Original line text
  indent: number;          // Indent level (number of leading spaces; tab = 2 spaces)
  depth: number;           // Normalized tree depth (0, 1, 2, ...)
  kind: LineKind;
  checkbox: 'checked' | 'unchecked' | null;
  checkboxCol?: number;    // Start column of '[x]' or '[ ]' in raw line
  label: string | null;    // Text before ':' or '=' if present
  varName: string | null;  // Normalized variable key (lowercase trimmed)
  exprRaw: string;         // Expression portion (with inline comment stripped)
  exprStartCol: number;    // Column offset where exprRaw starts in raw line
  commentRaw: string | null;
  commentStartCol?: number;
  parentIndex: number | null;
  childIndices: number[];
  // For parent groups with modifiers like "Hotels (+ 10%):" or "Food (avg):"
  parentModifier?: string | null;
}

export type ResultRole =
  | 'none'
  | 'meta'
  | 'child'
  | 'parent'
  | 'total'
  | 'secondary'
  | 'skipped'
  | 'error';

export interface LineEvalResult {
  lineIndex: number;
  raw: string;
  depth: number;
  kind: LineKind;
  checkbox: 'checked' | 'unchecked' | null;
  hasChildren: boolean;
  label: string | null;
  varName: string | null;
  value: CalcValue | null;
  formatted: string;       // Display string e.g. '84,150 THB', '21.6 md', '46.25%'
  copyValue: string;       // Clean value for clipboard e.g. '84150' or '84,150 THB'
  role: ResultRole;
  error?: string;
  trace?: {
    title: string;         // e.g. 'Parse Inspector', 'Unit Cancellation', 'Sub-total'
    formula: string;       // e.g. '(32,000 JPY × 3) → 96,000 JPY × 0.23'
    meta: string;          // e.g. 'Variable: Tokyo 3 nights · Parent: Hotels'
  };
  highlights: HighlightSpan[];
  foldEndLine?: number;    // Last line index of descendants if hasChildren
}

export interface FxRateMap {
  /** Rates relative to 1 USD: e.g. { USD: 1, THB: 34.2, JPY: 155.0, EUR: 0.92 } */
  ratesPerUsd: Record<string, number>;
  source: 'live' | 'cached' | 'fallback';
  updatedAt?: string; // ISO string
}

export interface EvalOptions {
  fx?: FxRateMap;
  hoursPerManday?: number;    // default 8
  mandaysPerWorkweek?: number; // default 5
  mandaysPerManmonth?: number; // default 20
}

export interface DocumentEvalResult {
  lines: LineEvalResult[];
  headline: string | null;    // Primary summary value for sidebar preview
  fxOverrides: Record<string, { target: string; rate: number; lineIndex: number }>;
  stats: {
    evaluatedCount: number;
    checkedCount: number;
    skippedCount: number;
    topLevelValues: CalcValue[];
  };
}
