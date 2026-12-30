import type { CalcValue, UnitSpec } from './types';
import { BLOCK_AGG_FUNCTIONS, type LexToken } from './lexer';
import {
  addValues,
  convertAmount,
  convertRateDenominator,
  convertValue,
  divideValues,
  makeRateUnit,
  multiplyValues,
  type UnitContext,
} from './units';

export interface EvalEnv {
  variables: Map<string, CalcValue>;
  emptyGroups?: Set<string>;
  prevValue: CalcValue | null;
  unitCtx: UnitContext;
  getSiblingValues: () => Array<{ label: string | null; value: CalcValue }>;
}

export interface ExprEvalOutput {
  value: CalcValue;
  traceTitle?: string;
  traceFormula?: string;
  isBlockAgg?: boolean;
  blockAggName?: string;
}

export function computeAggregation(
  fnName: string,
  values: CalcValue[],
  unitCtx: UnitContext,
): CalcValue {
  const norm = fnName.toLowerCase();
  if (norm === 'count') {
    return { amount: values.length, unit: null };
  }
  if (values.length === 0) {
    return { amount: 0, unit: null };
  }

  const first = values[0];
  const targetUnit = first.unit;
  const isPercent = Boolean(first.isPercent);

  // Convert all values to the first value's unit for compatible aggregation
  const amounts: number[] = [first.amount];
  for (let i = 1; i < values.length; i++) {
    const v = values[i];
    if (targetUnit && v.unit) {
      amounts.push(convertAmount(v.amount, v.unit, targetUnit, unitCtx));
    } else if (!targetUnit && !v.unit) {
      amounts.push(v.amount);
    } else if (v.amount === 0) {
      amounts.push(0);
    } else {
      throw new Error(
        `Unit mismatch in ${norm}(): cannot combine ${targetUnit?.code ?? 'plain number'} with ${v.unit?.code ?? 'plain number'}`,
      );
    }
  }

  let resultAmount = 0;
  if (norm === 'sum') {
    resultAmount = amounts.reduce((acc, x) => acc + x, 0);
  } else if (norm === 'avg' || norm === 'average') {
    resultAmount = amounts.reduce((acc, x) => acc + x, 0) / amounts.length;
  } else if (norm === 'min') {
    resultAmount = Math.min(...amounts);
  } else if (norm === 'max') {
    resultAmount = Math.max(...amounts);
  } else if (norm === 'median') {
    const sorted = [...amounts].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    resultAmount =
      sorted.length % 2 === 0
        ? (sorted[mid - 1] + sorted[mid]) / 2
        : sorted[mid];
  } else {
    throw new Error(`Unknown aggregation function: ${fnName}`);
  }

  return {
    amount: resultAmount,
    unit: targetUnit,
    isPercent: isPercent || undefined,
  };
}

class ExpressionParser {
  private pos = 0;
  private traceHintTitle: string | undefined;
  private traceNotes: string[] = [];

  constructor(
    private readonly tokens: LexToken[],
    private readonly env: EvalEnv,
  ) {}

  private peek(offset = 0): LexToken | null {
    const idx = this.pos + offset;
    return idx < this.tokens.length ? this.tokens[idx] : null;
  }

  private consume(): LexToken {
    return this.tokens[this.pos++];
  }

  private matchKeyword(kw: string): boolean {
    const t = this.peek();
    if (t && t.type === 'keyword' && t.normalized === kw) {
      this.pos++;
      return true;
    }
    return false;
  }

  parse(): ExprEvalOutput {
    if (this.tokens.length === 0) {
      throw new Error('Empty expression');
    }

    // Standalone block aggregation keyword: `sum`, `avg`, `average`, `min`, `max`, `median`, `count`
    if (
      this.tokens.length === 1 &&
      this.tokens[0].type === 'function' &&
      BLOCK_AGG_FUNCTIONS.has(this.tokens[0].normalized)
    ) {
      const fnName = this.tokens[0].normalized;
      const siblings = this.env.getSiblingValues();
      const val = computeAggregation(
        fnName,
        siblings.map((s) => s.value),
        this.env.unitCtx,
      );
      const names = siblings
        .map((s, idx) => s.label ?? `#${idx + 1}`)
        .join(', ');
      return {
        value: val,
        traceTitle: 'Block Aggregation',
        traceFormula: `${fnName}(${names})`,
        isBlockAgg: true,
        blockAggName: fnName,
      };
    }

    const value = this.parseConversion();

    if (this.pos < this.tokens.length) {
      const extra = this.peek()!;
      throw new Error(`Unexpected token "${extra.raw}"`);
    }

    return {
      value,
      traceTitle: this.traceHintTitle,
      traceFormula: this.traceNotes.length > 0 ? this.traceNotes.join(' · ') : undefined,
    };
  }

  /**
   * Lowest precedence:
   * - `<expr> in <unit>` / `<expr> to <unit>` / `<expr> in /<unit>`
   * - `<expr> as % of <expr>`
   * - `<expr> at <percent> margin`
   */
  private parseConversion(): CalcValue {
    let left = this.parseAdditive();

    while (this.pos < this.tokens.length) {
      const t = this.peek()!;

      // `<expr> in <unit>` or `<expr> to <unit>`
      if (t.type === 'keyword' && (t.normalized === 'in' || t.normalized === 'to')) {
        this.consume();
        const next = this.peek();
        if (!next) {
          throw new Error(`Expected target unit after "${t.raw}"`);
        }

        // Partial rate target: `in /yr`, `in /mo`
        if (next.type === 'operator' && next.normalized === '/') {
          this.consume();
          const denTok = this.peek();
          if (!denTok || denTok.type !== 'unit' || !denTok.unitSpec) {
            throw new Error('Expected unit after "/" in rate conversion');
          }
          this.consume();
          left = convertRateDenominator(left, denTok.unitSpec, this.env.unitCtx);
          this.traceHintTitle = 'Rate Conversion';
          continue;
        }

        if (next.type === 'unit' && next.unitSpec) {
          this.consume();
          const fromUnit = left.unit;
          left = convertValue(left, next.unitSpec, this.env.unitCtx);
          this.traceHintTitle =
            fromUnit?.dimension === 'currency' && next.unitSpec.dimension === 'currency'
              ? 'FX Conversion'
              : 'Unit Conversion';
          continue;
        }

        // Currency symbol target like `in $`
        if (next.type === 'prefix_currency' && next.unitSpec) {
          this.consume();
          let targetUnit: UnitSpec = next.unitSpec;
          // Check `in $/yr`
          const slashTok = this.peek();
          const denTok = this.peek(1);
          if (
            slashTok &&
            slashTok.type === 'operator' &&
            slashTok.normalized === '/' &&
            denTok &&
            denTok.type === 'unit' &&
            denTok.unitSpec
          ) {
            this.consume();
            this.consume();
            targetUnit = makeRateUnit(targetUnit, denTok.unitSpec);
          }
          left = convertValue(left, targetUnit, this.env.unitCtx);
          this.traceHintTitle = 'FX Conversion';
          continue;
        }

        throw new Error(`Unknown target unit "${next.raw}"`);
      }

      // `<expr> as % of <expr>`
      if (t.type === 'keyword' && t.normalized === 'as') {
        const pctTok = this.peek(1);
        const ofTok = this.peek(2);
        if (
          pctTok &&
          pctTok.type === 'percent_sign' &&
          ofTok &&
          ofTok.type === 'keyword' &&
          ofTok.normalized === 'of'
        ) {
          this.consume(); // as
          this.consume(); // %
          this.consume(); // of
          const right = this.parseAdditive();
          const { value: ratio } = divideValues(left, right, this.env.unitCtx);
          left = {
            amount: ratio.amount * 100,
            unit: null,
            isPercent: true,
          };
          this.traceHintTitle = 'Percentage Ratio';
          continue;
        }
      }

      // `<expr> at <percent> margin`
      if (t.type === 'keyword' && t.normalized === 'at') {
        this.consume();
        const pctVal = this.parseAdditive();
        if (!pctVal.isPercent) {
          throw new Error('Expected percentage after "at" (e.g. "at 30% margin")');
        }
        if (!this.matchKeyword('margin')) {
          throw new Error('Expected "margin" after percentage');
        }
        const denom = 1 - pctVal.amount / 100;
        if (denom === 0) {
          throw new Error('Margin cannot be 100%');
        }
        left = {
          amount: left.amount / denom,
          unit: left.unit,
        };
        this.traceHintTitle = 'Margin Pricing';
        continue;
      }

      break;
    }

    return left;
  }

  /**
   * Additive level: `+`, `-`, `plus`, `minus`, `ex <pct>`, `without <pct>`
   */
  private parseAdditive(): CalcValue {
    let left = this.parseMultiplicative();

    while (this.pos < this.tokens.length) {
      const t = this.peek()!;

      if (
        (t.type === 'operator' && (t.normalized === '+' || t.normalized === '-')) ||
        (t.type === 'keyword' && (t.normalized === 'plus' || t.normalized === 'minus'))
      ) {
        this.consume();
        const sign: 1 | -1 = t.normalized === '+' || t.normalized === 'plus' ? 1 : -1;
        const right = this.parseMultiplicative();
        left = addValues(left, right, sign, this.env.unitCtx);
        continue;
      }

      // Reverse VAT: `x ex 7%` / `x without 7%` -> `x / (1 + 0.07)`
      if (t.type === 'keyword' && (t.normalized === 'ex' || t.normalized === 'without')) {
        this.consume();
        const right = this.parseMultiplicative();
        if (!right.isPercent) {
          throw new Error(`Expected percentage after "${t.raw}" (e.g. "ex 7%")`);
        }
        const divisor = 1 + right.amount / 100;
        if (divisor === 0) throw new Error('Division by zero');
        left = {
          amount: left.amount / divisor,
          unit: left.unit,
        };
        this.traceHintTitle = 'Reverse Tax / Exclusion';
        continue;
      }

      break;
    }

    return left;
  }

  /**
   * Multiplicative level: `*`, `/`, `times`, `divided by`, `mod`,
   * plus prefix percentage phrases: `20% of x`, `20% off x`, `7% on x`.
   */
  private parseMultiplicative(): CalcValue {
    let left = this.parsePower();

    while (this.pos < this.tokens.length) {
      const t = this.peek()!;

      // `20% of x`, `20% off x`, `7% on x`
      if (
        left.isPercent &&
        t.type === 'keyword' &&
        (t.normalized === 'of' || t.normalized === 'off' || t.normalized === 'on')
      ) {
        this.consume();
        const right = this.parsePower();
        const frac = left.amount / 100;
        if (t.normalized === 'of') {
          left = { amount: right.amount * frac, unit: right.unit };
        } else if (t.normalized === 'off') {
          left = { amount: right.amount * (1 - frac), unit: right.unit };
        } else {
          left = { amount: right.amount * (1 + frac), unit: right.unit };
        }
        this.traceHintTitle = 'Percentage Calculation';
        continue;
      }

      if (
        (t.type === 'operator' && (t.normalized === '*' || t.normalized === '/')) ||
        (t.type === 'keyword' &&
          (t.normalized === 'times' || t.normalized === 'divided by' || t.normalized === 'mod'))
      ) {
        this.consume();
        const right = this.parsePower();
        if (t.normalized === '*' || t.normalized === 'times') {
          const res = multiplyValues(left, right, this.env.unitCtx);
          left = res.value;
          if (res.cancelled) {
            this.traceHintTitle = 'Unit Cancellation';
          }
        } else if (t.normalized === '/' || t.normalized === 'divided by') {
          const res = divideValues(left, right, this.env.unitCtx);
          left = res.value;
          if (res.cancelled) {
            this.traceHintTitle = 'Unit Cancellation';
          }
        } else {
          if (right.amount === 0) throw new Error('Division by zero in mod');
          left = {
            amount: left.amount % right.amount,
            unit: left.unit,
          };
        }
        continue;
      }

      break;
    }

    return left;
  }

  /**
   * Power & unary level:
   * Unary `-` / `+` has lower precedence than `^` on the left (`-5^2 = -25`),
   * while the exponent allows unary (`2^-3 = 0.125`).
   */
  private parsePower(): CalcValue {
    const t = this.peek();
    if (t && t.type === 'operator' && (t.normalized === '-' || t.normalized === '+')) {
      this.consume();
      const val = this.parsePower();
      return {
        amount: t.normalized === '-' ? -val.amount : val.amount,
        unit: val.unit,
        isPercent: val.isPercent,
      };
    }

    let base = this.parsePrimary();

    if (this.peek()?.type === 'operator' && this.peek()!.normalized === '^') {
      this.consume();
      const exp = this.parsePower();
      if (exp.unit) {
        throw new Error(`Exponent cannot have unit "${exp.unit.code}"`);
      }
      base = {
        amount: Math.pow(base.amount, exp.amount),
        unit: base.unit,
        isPercent: base.isPercent,
      };
    }

    return base;
  }

  private parsePrimary(): CalcValue {
    const t = this.peek();
    if (!t) {
      throw new Error('Unexpected end of expression');
    }

    // Parenthesized expression: `( ... )`
    if (t.type === 'lparen') {
      this.consume();
      const val = this.parseConversion();
      const close = this.peek();
      if (!close || close.type !== 'rparen') {
        throw new Error('Missing closing parenthesis ")"');
      }
      this.consume();
      return this.maybeAttachUnit(val);
    }

    // Prefix currency: `$20`, `$20/mo`, `฿500`, `¥32,000`
    if (t.type === 'prefix_currency' && t.unitSpec) {
      this.consume();
      const numTok = this.peek();
      if (!numTok || numTok.type !== 'number' || numTok.numValue === undefined) {
        throw new Error(`Expected number after "${t.raw}"`);
      }
      this.consume();
      let unit: UnitSpec = t.unitSpec;

      // Check immediate `/<unit>` for rates like `$20/mo` or `$3/1M`
      const slashTok = this.peek();
      const denTok = this.peek(1);
      if (
        slashTok &&
        slashTok.type === 'operator' &&
        slashTok.normalized === '/' &&
        denTok &&
        denTok.type === 'unit' &&
        denTok.unitSpec
      ) {
        this.consume();
        this.consume();
        unit = makeRateUnit(unit, denTok.unitSpec);
      } else if (
        slashTok &&
        slashTok.type === 'operator' &&
        slashTok.normalized === '/' &&
        denTok &&
        denTok.type === 'number' &&
        (denTok.raw === '1M' || denTok.raw === '1k' || denTok.raw === '1B')
      ) {
        this.consume();
        this.consume();
        const scale = denTok.raw === '1k' ? 1_000 : denTok.raw === '1M' ? 1_000_000 : 1_000_000_000;
        unit = makeRateUnit(unit, {
          code: denTok.raw,
          dimension: 'scalar',
          toBase: scale,
        });
      }

      return { amount: numTok.numValue, unit };
    }

    // Percent literal: `20%`
    if (t.type === 'percent' && t.numValue !== undefined) {
      this.consume();
      return { amount: t.numValue, unit: null, isPercent: true };
    }

    // Number literal, optionally followed by a unit (e.g. `18,500 THB`, `21.6 md`, `18,000 THB/md`)
    if (t.type === 'number' && t.numValue !== undefined) {
      this.consume();
      return this.maybeAttachUnit({ amount: t.numValue, unit: null });
    }

    // Function call: `avg(a, b, c)`, `round(x, 2)`, `pmt(5%/12, 360, 3000000)`
    if (t.type === 'function') {
      return this.parseFunctionCall();
    }

    // Variable reference (including `prev`)
    if (t.type === 'variable') {
      this.consume();
      if (t.normalized === 'prev') {
        if (!this.env.prevValue) {
          throw new Error('No previous value available for "prev"');
        }
        return this.env.prevValue;
      }
      const val = this.env.variables.get(t.normalized);
      if (!val) {
        throw new Error(`Undefined variable "${t.raw}"`);
      }
      return val;
    }

    if (t.type === 'unknown' && this.env.emptyGroups?.has(t.normalized)) {
      throw new Error(`"${t.raw}" has no indented items`);
    }

    throw new Error(`Unexpected token "${t.raw}"`);
  }

  private maybeAttachUnit(val: CalcValue): CalcValue {
    if (val.unit !== null) return val;
    const next = this.peek();
    if (next && next.type === 'unit' && next.unitSpec) {
      this.consume();
      return { amount: val.amount, unit: next.unitSpec };
    }
    return val;
  }

  private parseFunctionCall(): CalcValue {
    const fnTok = this.consume();
    const fnName = fnTok.normalized;

    const lp = this.peek();
    if (!lp || lp.type !== 'lparen') {
      // Bare block aggregation used inside an expression, e.g. `sum * 2` or `sum + 7%`
      if (BLOCK_AGG_FUNCTIONS.has(fnName)) {
        const siblings = this.env.getSiblingValues();
        return computeAggregation(
          fnName,
          siblings.map((s) => s.value),
          this.env.unitCtx,
        );
      }
      throw new Error(`Expected "(" after function "${fnTok.raw}"`);
    }
    this.consume(); // '('

    const args: CalcValue[] = [];
    if (this.peek()?.type !== 'rparen') {
      args.push(this.parseConversion());
      while (this.peek()?.type === 'comma') {
        this.consume();
        args.push(this.parseConversion());
      }
    }

    const rp = this.peek();
    if (!rp || rp.type !== 'rparen') {
      throw new Error(`Missing closing ")" in ${fnName}(...)`);
    }
    this.consume();

    if (BLOCK_AGG_FUNCTIONS.has(fnName)) {
      return computeAggregation(fnName, args, this.env.unitCtx);
    }

    switch (fnName) {
      case 'round': {
        if (args.length < 1 || args.length > 2) {
          throw new Error('round(value[, decimals]) expects 1 or 2 arguments');
        }
        const decimals = args.length === 2 ? args[1].amount : 0;
        const factor = Math.pow(10, decimals);
        return {
          amount: Math.round(args[0].amount * factor) / factor,
          unit: args[0].unit,
          isPercent: args[0].isPercent,
        };
      }
      case 'ceil': {
        if (args.length !== 1) throw new Error('ceil(value) expects 1 argument');
        return {
          amount: Math.ceil(args[0].amount),
          unit: args[0].unit,
          isPercent: args[0].isPercent,
        };
      }
      case 'floor': {
        if (args.length !== 1) throw new Error('floor(value) expects 1 argument');
        return {
          amount: Math.floor(args[0].amount),
          unit: args[0].unit,
          isPercent: args[0].isPercent,
        };
      }
      case 'abs': {
        if (args.length !== 1) throw new Error('abs(value) expects 1 argument');
        return {
          amount: Math.abs(args[0].amount),
          unit: args[0].unit,
          isPercent: args[0].isPercent,
        };
      }
      case 'sqrt': {
        if (args.length !== 1) throw new Error('sqrt(value) expects 1 argument');
        if (args[0].amount < 0) throw new Error('Cannot take sqrt of negative number');
        return {
          amount: Math.sqrt(args[0].amount),
          unit: args[0].unit,
        };
      }
      case 'pmt': {
        if (args.length !== 3) {
          throw new Error('pmt(rate, periods, principal) expects 3 arguments');
        }
        const r = args[0].isPercent ? args[0].amount / 100 : args[0].amount;
        const n = args[1].amount;
        const pv = args[2];
        if (n <= 0) throw new Error('pmt() periods must be greater than 0');
        const payment =
          r === 0
            ? pv.amount / n
            : (pv.amount * (r * Math.pow(1 + r, n))) / (Math.pow(1 + r, n) - 1);
        return { amount: payment, unit: pv.unit };
      }
      case 'compound': {
        if (args.length !== 3) {
          throw new Error('compound(principal, rate, periods) expects 3 arguments');
        }
        const principal = args[0];
        const r = args[1].isPercent ? args[1].amount / 100 : args[1].amount;
        const n = args[2].amount;
        return {
          amount: principal.amount * Math.pow(1 + r, n),
          unit: principal.unit,
        };
      }
      case 'cagr': {
        if (args.length !== 3) {
          throw new Error('cagr(start, end, years) expects 3 arguments');
        }
        const start = args[0];
        const end = args[1];
        const years = args[2].amount;
        if (start.amount <= 0) throw new Error('cagr() start value must be positive');
        if (years <= 0) throw new Error('cagr() years must be positive');
        const endConverted =
          start.unit && end.unit
            ? convertAmount(end.amount, end.unit, start.unit, this.env.unitCtx)
            : end.amount;
        const rate = Math.pow(endConverted / start.amount, 1 / years) - 1;
        return {
          amount: rate * 100,
          unit: null,
          isPercent: true,
        };
      }
      default:
        throw new Error(`Unknown function "${fnName}"`);
    }
  }
}

export function evaluateTokens(tokens: LexToken[], env: EvalEnv): ExprEvalOutput {
  const parser = new ExpressionParser(tokens, env);
  return parser.parse();
}
