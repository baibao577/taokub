import type { HighlightSpan, TokenKind, UnitSpec } from './types';
import {
  lookupSimpleUnit,
  lookupUnit,
  PREFIX_CURRENCY_SYMBOLS,
  type UnitContext,
} from './units';

export type LexTokenType =
  | 'number'
  | 'percent'
  | 'prefix_currency'
  | 'unit'
  | 'operator'
  | 'keyword'
  | 'function'
  | 'variable'
  | 'lparen'
  | 'rparen'
  | 'comma'
  | 'percent_sign'
  | 'unknown';

export interface LexToken {
  type: LexTokenType;
  raw: string;
  normalized: string;
  from: number; // 0-based within exprRaw
  to: number;
  numValue?: number;
  unitSpec?: UnitSpec;
  highlightKind: TokenKind;
}

export const BLOCK_AGG_FUNCTIONS = new Set([
  'sum',
  'avg',
  'average',
  'min',
  'max',
  'median',
  'count',
]);

export const ALL_FUNCTIONS = new Set([
  ...BLOCK_AGG_FUNCTIONS,
  'round',
  'ceil',
  'floor',
  'abs',
  'sqrt',
  'pmt',
  'compound',
  'cagr',
]);

const KEYWORDS = new Set([
  'in',
  'to',
  'of',
  'off',
  'on',
  'ex',
  'without',
  'as',
  'at',
  'margin',
  'plus',
  'minus',
  'times',
  'mod',
]);

const BOUNDARY_CHARS = new Set([
  ' ',
  '\t',
  '+',
  '-',
  '*',
  '/',
  '×',
  '÷',
  '^',
  '(',
  ')',
  ',',
]);

function isBoundary(str: string, idx: number): boolean {
  if (idx >= str.length) return true;
  return BOUNDARY_CHARS.has(str[idx]);
}

function isAsciiWordChar(ch: string): boolean {
  return /[a-zA-Z0-9_°]/.test(ch);
}

export function lexExpression(
  exprRaw: string,
  knownVars: string[],
  unitCtx: UnitContext,
): LexToken[] {
  const tokens: LexToken[] = [];
  const lowerExpr = exprRaw.toLowerCase();
  // Sort known vars longest-first for greedy matching
  const sortedVars = [...knownVars].sort((a, b) => b.length - a.length);

  let i = 0;
  const len = exprRaw.length;

  while (i < len) {
    const ch = exprRaw[i];

    // Skip whitespace
    if (ch === ' ' || ch === '\t') {
      i++;
      continue;
    }

    const prevToken = tokens.length > 0 ? tokens[tokens.length - 1] : null;
    const afterConversionKw =
      prevToken !== null &&
      prevToken.type === 'keyword' &&
      (prevToken.normalized === 'in' || prevToken.normalized === 'to');

    // Prefix currency symbol: $, ฿, €, £, ¥
    if (PREFIX_CURRENCY_SYMBOLS[ch]) {
      tokens.push({
        type: 'prefix_currency',
        raw: ch,
        normalized: ch,
        from: i,
        to: i + 1,
        unitSpec: PREFIX_CURRENCY_SYMBOLS[ch],
        highlightKind: 'unit',
      });
      i++;
      continue;
    }

    // Parentheses & comma
    if (ch === '(') {
      tokens.push({
        type: 'lparen',
        raw: '(',
        normalized: '(',
        from: i,
        to: i + 1,
        highlightKind: 'paren',
      });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({
        type: 'rparen',
        raw: ')',
        normalized: ')',
        from: i,
        to: i + 1,
        highlightKind: 'paren',
      });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({
        type: 'comma',
        raw: ',',
        normalized: ',',
        from: i,
        to: i + 1,
        highlightKind: 'comma',
      });
      i++;
      continue;
    }

    // Standalone '%' (e.g. `as % of`)
    if (ch === '%') {
      tokens.push({
        type: 'percent_sign',
        raw: '%',
        normalized: '%',
        from: i,
        to: i + 1,
        highlightKind: 'keyword',
      });
      i++;
      continue;
    }

    // Single-char operators
    if (ch === '+' || ch === '-' || ch === '*' || ch === '×' || ch === '/' || ch === '÷' || ch === '^') {
      const norm = ch === '×' ? '*' : ch === '÷' ? '/' : ch;
      tokens.push({
        type: 'operator',
        raw: ch,
        normalized: norm,
        from: i,
        to: i + 1,
        highlightKind: 'operator',
      });
      i++;
      continue;
    }

    // Numbers (and shorthand 1.5k, 2.4M, 1B, or 20%)
    // Also check if this is a scalar denominator unit like `1M`, `1k`, `1B` right after `/`
    if (
      (ch >= '0' && ch <= '9') ||
      (ch === '.' && i + 1 < len && exprRaw[i + 1] >= '0' && exprRaw[i + 1] <= '9')
    ) {
      // Check if previous token was '/' and we're in a rate denominator like `USD/1M`
      const numMatch = exprRaw
        .slice(i)
        .match(/^(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)/);
      if (numMatch) {
        const numStr = numMatch[0];
        const baseVal = Number(numStr.replace(/,/g, ''));
        let end = i + numStr.length;

        // Check immediate '%'
        if (end < len && exprRaw[end] === '%') {
          tokens.push({
            type: 'percent',
            raw: exprRaw.slice(i, end + 1),
            normalized: exprRaw.slice(i, end + 1),
            from: i,
            to: end + 1,
            numValue: baseVal,
            highlightKind: 'percent',
          });
          i = end + 1;
          continue;
        }

        // Check immediate shorthand suffix: k/K, M, B (when followed by boundary)
        if (end < len && isBoundary(exprRaw, end + 1)) {
          const suf = exprRaw[end];
          // Avoid treating `300K in c` as 300,000 if followed by temperature conversion
          const restLower = lowerExpr.slice(end + 1).trimStart();
          const looksLikeKelvinConv =
            (suf === 'k' || suf === 'K') &&
            /^(?:in|to)\s+(?:c|°c|celsius|f|°f|fahrenheit)\b/.test(restLower);

          if ((suf === 'k' || suf === 'K') && !looksLikeKelvinConv) {
            tokens.push({
              type: 'number',
              raw: exprRaw.slice(i, end + 1),
              normalized: exprRaw.slice(i, end + 1),
              from: i,
              to: end + 1,
              numValue: baseVal * 1_000,
              highlightKind: 'number',
            });
            i = end + 1;
            continue;
          }
          if (suf === 'M') {
            tokens.push({
              type: 'number',
              raw: exprRaw.slice(i, end + 1),
              normalized: exprRaw.slice(i, end + 1),
              from: i,
              to: end + 1,
              numValue: baseVal * 1_000_000,
              highlightKind: 'number',
            });
            i = end + 1;
            continue;
          }
          if (suf === 'B') {
            tokens.push({
              type: 'number',
              raw: exprRaw.slice(i, end + 1),
              normalized: exprRaw.slice(i, end + 1),
              from: i,
              to: end + 1,
              numValue: baseVal * 1_000_000_000,
              highlightKind: 'number',
            });
            i = end + 1;
            continue;
          }
        }

        tokens.push({
          type: 'number',
          raw: numStr,
          normalized: numStr,
          from: i,
          to: end,
          numValue: baseVal,
          highlightKind: 'number',
        });
        i = end;
        continue;
      }
    }

    // Multi-word keyword: `divided by`
    if (
      lowerExpr.startsWith('divided by', i) &&
      isBoundary(exprRaw, i + 10)
    ) {
      tokens.push({
        type: 'keyword',
        raw: exprRaw.slice(i, i + 10),
        normalized: 'divided by',
        from: i,
        to: i + 10,
        highlightKind: 'keyword',
      });
      i += 10;
      continue;
    }

    // Known variable names (greedy longest-match, case-insensitive, Unicode-safe)
    // Skip variable match right after `in` / `to` so units like `in m` or `in md` take priority
    if (!afterConversionKw) {
      let matchedVar: string | null = null;
      for (const v of sortedVars) {
        if (v.length === 0) continue;
        if (lowerExpr.startsWith(v, i) && isBoundary(exprRaw, i + v.length)) {
          // If this var name is also a function name and followed by '(', prefer function
          const afterSpaces = exprRaw.slice(i + v.length).trimStart();
          if (ALL_FUNCTIONS.has(v) && afterSpaces.startsWith('(')) {
            continue;
          }
          matchedVar = v;
          break;
        }
      }
      if (matchedVar !== null) {
        tokens.push({
          type: 'variable',
          raw: exprRaw.slice(i, i + matchedVar.length),
          normalized: matchedVar,
          from: i,
          to: i + matchedVar.length,
          highlightKind: 'variable',
        });
        i += matchedVar.length;
        continue;
      }
    }

    // Read a word / unit token (supporting °C, °F, man-day, m2, THB/md, USD/1M, or Unicode words)
    let end = i;
    while (end < len && !BOUNDARY_CHARS.has(exprRaw[end]) && exprRaw[end] !== '%') {
      end++;
    }
    // Check if we can also consume a compound rate `<unit>/<denom>` like `THB/md`, `USD/1M`
    const word = exprRaw.slice(i, end);
    const wordLower = word.toLowerCase();

    if (end < len && exprRaw[end] === '/') {
      let denEnd = end + 1;
      while (denEnd < len && !BOUNDARY_CHARS.has(exprRaw[denEnd]) && exprRaw[denEnd] !== '%') {
        denEnd++;
      }
      const compoundRaw = exprRaw.slice(i, denEnd);
      const compoundUnit = lookupUnit(compoundRaw, unitCtx, { allowInAsInch: afterConversionKw });
      if (compoundUnit) {
        tokens.push({
          type: 'unit',
          raw: compoundRaw,
          normalized: compoundUnit.code,
          from: i,
          to: denEnd,
          unitSpec: compoundUnit,
          highlightKind: 'unit',
        });
        i = denEnd;
        continue;
      }
    }

    // Check `prev` keyword variable
    if (wordLower === 'prev' && !afterConversionKw) {
      tokens.push({
        type: 'variable',
        raw: word,
        normalized: 'prev',
        from: i,
        to: end,
        highlightKind: 'variable',
      });
      i = end;
      continue;
    }

    // Check functions
    if (ALL_FUNCTIONS.has(wordLower) && !afterConversionKw) {
      // Disambiguate `min`: after a number (e.g. `90 min` or `90 min in hr`), `min` is minutes unit!
      // When followed by `(` or standalone (not preceded by a number), `min` is the `min` function.
      const nextNonSpace = exprRaw.slice(end).trimStart()[0];
      const precededByNumber =
        prevToken !== null &&
        (prevToken.type === 'number' || prevToken.type === 'rparen');
      if (wordLower === 'min' && precededByNumber && nextNonSpace !== '(') {
        const minUnit = lookupSimpleUnit('min', unitCtx);
        if (minUnit) {
          tokens.push({
            type: 'unit',
            raw: word,
            normalized: minUnit.code,
            from: i,
            to: end,
            unitSpec: minUnit,
            highlightKind: 'unit',
          });
          i = end;
          continue;
        }
      }

      tokens.push({
        type: 'function',
        raw: word,
        normalized: wordLower,
        from: i,
        to: end,
        highlightKind: 'function',
      });
      i = end;
      continue;
    }

    // Check `in` as inch when after conversion keyword (`10 cm in in`)
    if (wordLower === 'in' && afterConversionKw) {
      const inchUnit = lookupSimpleUnit('in', unitCtx, { allowInAsInch: true });
      if (inchUnit) {
        tokens.push({
          type: 'unit',
          raw: word,
          normalized: inchUnit.code,
          from: i,
          to: end,
          unitSpec: inchUnit,
          highlightKind: 'unit',
        });
        i = end;
        continue;
      }
    }

    // Check keywords (`in`, `to`, `of`, `off`, `on`, `ex`, `without`, `as`, `at`, `margin`, `plus`, `minus`, `times`, `mod`)
    if (KEYWORDS.has(wordLower)) {
      tokens.push({
        type: 'keyword',
        raw: word,
        normalized: wordLower,
        from: i,
        to: end,
        highlightKind: wordLower === 'mod' ? 'operator' : 'keyword',
      });
      i = end;
      continue;
    }

    // Check unit
    const unitSpec = lookupSimpleUnit(word, unitCtx, {
      allowInAsInch: afterConversionKw,
    });
    if (unitSpec) {
      tokens.push({
        type: 'unit',
        raw: word,
        normalized: unitSpec.code,
        from: i,
        to: end,
        unitSpec,
        highlightKind: 'unit',
      });
      i = end;
      continue;
    }

    // Unknown word
    tokens.push({
      type: 'unknown',
      raw: word,
      normalized: wordLower,
      from: i,
      to: end,
      highlightKind: 'text',
    });
    i = end;
  }

  return tokens;
}

export function tokensToHighlights(
  tokens: LexToken[],
  exprStartCol: number,
): HighlightSpan[] {
  return tokens.map((t) => ({
    from: exprStartCol + t.from,
    to: exprStartCol + t.to,
    kind: t.highlightKind,
  }));
}
