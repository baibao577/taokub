import type { CalcValue, Dimension, EvalOptions, FxRateMap, UnitSpec } from './types';

export const DEFAULT_FX_RATES: FxRateMap = {
  ratesPerUsd: {
    USD: 1,
    THB: 34.2,
    JPY: 155,
    EUR: 0.92,
    GBP: 0.79,
    SGD: 1.34,
    KRW: 1380,
    TWD: 32.5,
    HKD: 7.82,
    CNY: 7.25,
    AUD: 1.54,
    CAD: 1.38,
    CHF: 0.88,
    VND: 25400,
    MYR: 4.45,
    USDT: 1,
    BTC: 0.0000105,
    ETH: 0.00031,
  },
  source: 'fallback',
};

export interface FxOverrideEntry {
  from: string;
  to: string;
  rate: number;
}

export interface UnitContext {
  fx: FxRateMap;
  fxOverrides: FxOverrideEntry[];
  hoursPerManday: number;
  mandaysPerWorkweek: number;
  mandaysPerManmonth: number;
}

export function createUnitContext(
  options?: EvalOptions,
  fxOverrides: FxOverrideEntry[] = [],
): UnitContext {
  return {
    fx: options?.fx ?? DEFAULT_FX_RATES,
    fxOverrides,
    hoursPerManday: options?.hoursPerManday ?? 8,
    mandaysPerWorkweek: options?.mandaysPerWorkweek ?? 5,
    mandaysPerManmonth: options?.mandaysPerManmonth ?? 20,
  };
}

interface RawUnitDef {
  code: string;
  aliases: string[];
  symbol?: string;
  prefix?: boolean;
  dimension: Dimension;
  toBase: number;
}

const CURRENCY_DEFS: RawUnitDef[] = [
  { code: 'USD', aliases: ['usd', 'dollar', 'dollars', '$'], symbol: '$', prefix: true, dimension: 'currency', toBase: 1 },
  { code: 'THB', aliases: ['thb', 'baht', '฿'], symbol: '฿', prefix: false, dimension: 'currency', toBase: 1 },
  { code: 'JPY', aliases: ['jpy', 'yen', '¥'], symbol: '¥', prefix: false, dimension: 'currency', toBase: 1 },
  { code: 'EUR', aliases: ['eur', 'euro', 'euros', '€'], symbol: '€', prefix: true, dimension: 'currency', toBase: 1 },
  { code: 'GBP', aliases: ['gbp', 'pound', 'pounds', '£'], symbol: '£', prefix: true, dimension: 'currency', toBase: 1 },
  { code: 'SGD', aliases: ['sgd'], dimension: 'currency', toBase: 1 },
  { code: 'KRW', aliases: ['krw', 'won'], dimension: 'currency', toBase: 1 },
  { code: 'TWD', aliases: ['twd'], dimension: 'currency', toBase: 1 },
  { code: 'HKD', aliases: ['hkd'], dimension: 'currency', toBase: 1 },
  { code: 'CNY', aliases: ['cny', 'rmb', 'yuan'], dimension: 'currency', toBase: 1 },
  { code: 'AUD', aliases: ['aud'], dimension: 'currency', toBase: 1 },
  { code: 'CAD', aliases: ['cad'], dimension: 'currency', toBase: 1 },
  { code: 'CHF', aliases: ['chf'], dimension: 'currency', toBase: 1 },
  { code: 'VND', aliases: ['vnd'], dimension: 'currency', toBase: 1 },
  { code: 'MYR', aliases: ['myr'], dimension: 'currency', toBase: 1 },
  { code: 'BTC', aliases: ['btc', 'bitcoin'], dimension: 'currency', toBase: 1 },
  { code: 'ETH', aliases: ['eth', 'ethereum'], dimension: 'currency', toBase: 1 },
  { code: 'USDT', aliases: ['usdt'], dimension: 'currency', toBase: 1 },
];

const STATIC_UNIT_DEFS: RawUnitDef[] = [
  ...CURRENCY_DEFS,

  // Effort (base = 1 hour)
  { code: 'hr', aliases: ['hr', 'hrs', 'hour', 'hours'], dimension: 'effort', toBase: 1 },
  { code: 'md', aliases: ['md', 'manday', 'mandays', 'man-day', 'man-days'], dimension: 'effort', toBase: 8 },
  { code: 'mw', aliases: ['mw', 'workweek', 'workweeks'], dimension: 'effort', toBase: 40 },
  { code: 'mm', aliases: ['mm', 'manmonth', 'manmonths'], dimension: 'effort', toBase: 160 },

  // Time (base = 1 second; 1 yr = 365 days = 12 mo exactly)
  { code: 'ms', aliases: ['ms', 'msec', 'millisecond', 'milliseconds'], dimension: 'time', toBase: 0.001 },
  { code: 's', aliases: ['s', 'sec', 'secs', 'second', 'seconds'], dimension: 'time', toBase: 1 },
  { code: 'min', aliases: ['min', 'mins', 'minute', 'minutes'], dimension: 'time', toBase: 60 },
  { code: 'day', aliases: ['day', 'days'], dimension: 'time', toBase: 86400 },
  { code: 'wk', aliases: ['wk', 'wks', 'week', 'weeks'], dimension: 'time', toBase: 604800 },
  { code: 'mo', aliases: ['mo', 'mos', 'month', 'months'], dimension: 'time', toBase: 2628000 },
  { code: 'yr', aliases: ['yr', 'yrs', 'year', 'years'], dimension: 'time', toBase: 31536000 },

  // Length (base = 1 meter)
  { code: 'mm', aliases: ['mm', 'millimeter', 'millimeters', 'millimetre', 'millimetres'], dimension: 'length', toBase: 0.001 },
  { code: 'cm', aliases: ['cm', 'centimeter', 'centimeters', 'centimetre', 'centimetres'], dimension: 'length', toBase: 0.01 },
  { code: 'm', aliases: ['m', 'meter', 'meters', 'metre', 'metres'], dimension: 'length', toBase: 1 },
  { code: 'km', aliases: ['km', 'kilometer', 'kilometers', 'kilometre', 'kilometres'], dimension: 'length', toBase: 1000 },
  { code: 'in', aliases: ['inch', 'inches'], dimension: 'length', toBase: 0.0254 },
  { code: 'ft', aliases: ['ft', 'foot', 'feet'], dimension: 'length', toBase: 0.3048 },
  { code: 'yd', aliases: ['yd', 'yds', 'yard', 'yards'], dimension: 'length', toBase: 0.9144 },
  { code: 'mi', aliases: ['mi', 'mile', 'miles'], dimension: 'length', toBase: 1609.344 },

  // Mass (base = 1 gram)
  { code: 'mg', aliases: ['mg', 'milligram', 'milligrams'], dimension: 'mass', toBase: 0.001 },
  { code: 'g', aliases: ['g', 'gram', 'grams'], dimension: 'mass', toBase: 1 },
  { code: 'kg', aliases: ['kg', 'kgs', 'kilogram', 'kilograms'], dimension: 'mass', toBase: 1000 },
  { code: 'oz', aliases: ['oz', 'ounce', 'ounces'], dimension: 'mass', toBase: 28.349523125 },
  { code: 'lb', aliases: ['lb', 'lbs'], dimension: 'mass', toBase: 453.59237 },

  // Area (base = 1 m2)
  { code: 'm2', aliases: ['m2', 'sqm'], dimension: 'area', toBase: 1 },
  { code: 'sqft', aliases: ['sqft', 'ft2'], dimension: 'area', toBase: 0.09290304 },
  { code: 'acre', aliases: ['acre', 'acres'], dimension: 'area', toBase: 4046.8564224 },
  { code: 'ha', aliases: ['ha', 'hectare', 'hectares'], dimension: 'area', toBase: 10000 },
  { code: 'rai', aliases: ['rai'], dimension: 'area', toBase: 1600 },
  { code: 'ngan', aliases: ['ngan'], dimension: 'area', toBase: 400 },
  { code: 'wah', aliases: ['wah', 'sqwah', 'talangwah'], dimension: 'area', toBase: 4 },

  // Volume (base = 1 liter)
  { code: 'ml', aliases: ['ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres'], dimension: 'volume', toBase: 0.001 },
  { code: 'l', aliases: ['l', 'liter', 'liters', 'litre', 'litres'], dimension: 'volume', toBase: 1 },
  { code: 'gal', aliases: ['gal', 'gallon', 'gallons'], dimension: 'volume', toBase: 3.785411784 },

  // Data (base = 1 byte, 1024-based)
  { code: 'b', aliases: ['b', 'byte', 'bytes'], dimension: 'data', toBase: 1 },
  { code: 'kb', aliases: ['kb', 'kilobyte', 'kilobytes'], dimension: 'data', toBase: 1024 },
  { code: 'mb', aliases: ['mb', 'megabyte', 'megabytes'], dimension: 'data', toBase: 1024 ** 2 },
  { code: 'gb', aliases: ['gb', 'gigabyte', 'gigabytes'], dimension: 'data', toBase: 1024 ** 3 },
  { code: 'tb', aliases: ['tb', 'terabyte', 'terabytes'], dimension: 'data', toBase: 1024 ** 4 },

  // Temperature
  { code: '°C', aliases: ['c', '°c', 'celsius'], dimension: 'temperature', toBase: 1 },
  { code: '°F', aliases: ['f', '°f', 'fahrenheit'], dimension: 'temperature', toBase: 1 },
  { code: 'K', aliases: ['k', 'kelvin'], dimension: 'temperature', toBase: 1 },

  // Scalar denominator units for rates like USD/1M
  { code: '1k', aliases: ['1k'], dimension: 'scalar', toBase: 1_000 },
  { code: '1M', aliases: ['1m'], dimension: 'scalar', toBase: 1_000_000 },
  { code: '1B', aliases: ['1b'], dimension: 'scalar', toBase: 1_000_000_000 },
];

// Build lookup map (note: 'mm' exists in both effort (manmonth) and length (millimeter);
// handle 'mm' carefully: default to length for 'mm' unless effort context, or 'manmonth' for effort.
// Wait: prompt lists `mm/manmonth/manmonths` under effort AND `mm/cm/m/km` under length!
// Let's map 'mm' to length by default and provide a disambiguation helper when converting/adding with effort!)
const UNIT_MAP = new Map<string, UnitSpec>();
const EFFORT_MM_SPEC: UnitSpec = { code: 'mm', dimension: 'effort', toBase: 160 };
const LENGTH_MM_SPEC: UnitSpec = { code: 'mm', dimension: 'length', toBase: 0.001 };

for (const def of STATIC_UNIT_DEFS) {
  const spec: UnitSpec = {
    code: def.code,
    symbol: def.symbol,
    prefix: def.prefix,
    dimension: def.dimension,
    toBase: def.toBase,
  };
  for (const alias of def.aliases) {
    // Keep 'mm' as length in primary map, while 'manmonth'/'manmonths' map to effort
    if (alias === 'mm' && def.dimension === 'effort') {
      continue;
    }
    UNIT_MAP.set(alias.toLowerCase(), spec);
  }
}

// Note: 'in' is also a keyword (`100 cm in m`), so 'in' as inches is handled specially
// when it appears as a unit target (e.g. `10 cm in in` or `12 in`).
const INCH_SPEC: UnitSpec = { code: 'in', dimension: 'length', toBase: 0.0254 };

export const CURRENCY_CODES = new Set(CURRENCY_DEFS.map((d) => d.code));

export const PREFIX_CURRENCY_SYMBOLS: Record<string, UnitSpec> = {
  '$': UNIT_MAP.get('usd')!,
  '฿': UNIT_MAP.get('thb')!,
  '€': UNIT_MAP.get('eur')!,
  '£': UNIT_MAP.get('gbp')!,
  '¥': UNIT_MAP.get('jpy')!,
};

export function isCurrencyCode(token: string): boolean {
  const u = UNIT_MAP.get(token.toLowerCase());
  return u !== undefined && u.dimension === 'currency';
}

export function lookupSimpleUnit(
  token: string,
  ctx?: UnitContext,
  options?: { allowInAsInch?: boolean; preferEffortMm?: boolean },
): UnitSpec | null {
  const key = token.trim().toLowerCase();
  if (!key) return null;

  if (key === 'in' && options?.allowInAsInch) {
    return INCH_SPEC;
  }

  if (key === 'mm' && options?.preferEffortMm) {
    const hpm = ctx?.hoursPerManday ?? 8;
    const mpm = ctx?.mandaysPerManmonth ?? 20;
    return { ...EFFORT_MM_SPEC, toBase: hpm * mpm };
  }

  const base = UNIT_MAP.get(key);
  if (!base) return null;

  if (base.dimension === 'effort' && ctx) {
    const hpm = ctx.hoursPerManday;
    if (base.code === 'md') return { ...base, toBase: hpm };
    if (base.code === 'mw') return { ...base, toBase: hpm * ctx.mandaysPerWorkweek };
    if (base.code === 'mm') return { ...base, toBase: hpm * ctx.mandaysPerManmonth };
  }

  return base;
}

export function makeRateUnit(numerator: UnitSpec, denominator: UnitSpec): UnitSpec {
  return {
    code: `${numerator.code}/${denominator.code}`,
    symbol: numerator.symbol,
    prefix: numerator.prefix,
    dimension: 'rate',
    toBase: 1,
    numerator,
    denominator,
  };
}

export function lookupUnit(
  token: string,
  ctx?: UnitContext,
  options?: { allowInAsInch?: boolean; preferEffortMm?: boolean },
): UnitSpec | null {
  const trimmed = token.trim();
  if (!trimmed) return null;

  const slashIdx = trimmed.indexOf('/');
  if (slashIdx > 0 && slashIdx < trimmed.length - 1) {
    const numStr = trimmed.slice(0, slashIdx).trim();
    const denStr = trimmed.slice(slashIdx + 1).trim();
    const num = lookupSimpleUnit(numStr, ctx, options);
    // In rates like THB/mm, prefer effort manmonth if numerator is currency
    const den = lookupSimpleUnit(denStr, ctx, {
      ...options,
      preferEffortMm: num?.dimension === 'currency',
    });
    if (num && den && num.dimension !== 'rate' && den.dimension !== 'rate') {
      return makeRateUnit(num, den);
    }
    return null;
  }

  return lookupSimpleUnit(trimmed, ctx, options);
}

/**
 * Convert an amount between two currencies, respecting document FX overrides first,
 * then falling back to FxRateMap (ratesPerUsd).
 */
export function convertCurrency(
  amount: number,
  fromCode: string,
  toCode: string,
  ctx: UnitContext,
): number {
  const from = fromCode.toUpperCase();
  const to = toCode.toUpperCase();
  if (from === to) return amount;

  // 1. Check direct or inverse override (most recent override wins)
  for (let i = ctx.fxOverrides.length - 1; i >= 0; i--) {
    const ov = ctx.fxOverrides[i];
    if (ov.from === from && ov.to === to) {
      return amount * ov.rate;
    }
    if (ov.from === to && ov.to === from) {
      return amount / ov.rate;
    }
  }

  // 2. Build effective ratesPerUsd applying overrides
  const rates: Record<string, number> = { ...ctx.fx.ratesPerUsd };
  for (const ov of ctx.fxOverrides) {
    // 1 ov.from = ov.rate ov.to
    // => rates[ov.from] = rates[ov.to] / ov.rate (if ov.to is known)
    if (rates[ov.to] !== undefined && ov.from !== 'USD') {
      rates[ov.from] = rates[ov.to] / ov.rate;
    } else if (rates[ov.from] !== undefined && ov.to !== 'USD') {
      rates[ov.to] = rates[ov.from] * ov.rate;
    }
  }

  const fromRate = rates[from];
  const toRate = rates[to];
  if (fromRate === undefined || toRate === undefined) {
    throw new Error(`No FX rate available for ${from} → ${to}`);
  }
  return (amount / fromRate) * toRate;
}

function convertTemperature(amount: number, fromCode: string, toCode: string): number {
  if (fromCode === toCode) return amount;
  // Convert to Celsius first
  let celsius: number;
  if (fromCode === '°C') celsius = amount;
  else if (fromCode === '°F') celsius = ((amount - 32) * 5) / 9;
  else if (fromCode === 'K') celsius = amount - 273.15;
  else throw new Error(`Unknown temperature unit: ${fromCode}`);

  if (toCode === '°C') return celsius;
  if (toCode === '°F') return (celsius * 9) / 5 + 32;
  if (toCode === 'K') return celsius + 273.15;
  throw new Error(`Unknown temperature unit: ${toCode}`);
}

export function areUnitsCompatible(a: UnitSpec | null, b: UnitSpec | null): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  if (a.dimension === b.dimension) {
    if (a.dimension === 'rate') {
      return (
        areUnitsCompatible(a.numerator ?? null, b.numerator ?? null) &&
        areUnitsCompatible(a.denominator ?? null, b.denominator ?? null)
      );
    }
    return true;
  }
  // Allow effort <-> time interoperability (1 effort hr = 3600 time s)
  if (
    (a.dimension === 'effort' && b.dimension === 'time') ||
    (a.dimension === 'time' && b.dimension === 'effort')
  ) {
    return true;
  }
  return false;
}

export function convertAmount(
  amount: number,
  from: UnitSpec,
  to: UnitSpec,
  ctx: UnitContext,
): number {
  if (from.code === to.code && from.dimension === to.dimension) {
    return amount;
  }

  // Disambiguate 'mm' if converting between effort and length-tagged 'mm'
  if (from.dimension === 'effort' && to.code === 'mm' && to.dimension === 'length') {
    const effortMm = lookupSimpleUnit('mm', ctx, { preferEffortMm: true })!;
    return (amount * from.toBase) / effortMm.toBase;
  }
  if (to.dimension === 'effort' && from.code === 'mm' && from.dimension === 'length') {
    const effortMm = lookupSimpleUnit('mm', ctx, { preferEffortMm: true })!;
    return (amount * effortMm.toBase) / to.toBase;
  }

  if (from.dimension === 'currency' && to.dimension === 'currency') {
    return convertCurrency(amount, from.code, to.code, ctx);
  }

  if (from.dimension === 'temperature' && to.dimension === 'temperature') {
    return convertTemperature(amount, from.code, to.code);
  }

  if (from.dimension === 'rate' && to.dimension === 'rate') {
    if (!from.numerator || !from.denominator || !to.numerator || !to.denominator) {
      throw new Error(`Invalid rate unit conversion: ${from.code} → ${to.code}`);
    }
    const numFactor = convertAmount(1, from.numerator, to.numerator, ctx);
    // How many `from.denominator` units are in 1 `to.denominator`?
    const denFactor = convertAmount(1, to.denominator, from.denominator, ctx);
    return amount * numFactor * denFactor;
  }

  // Effort <-> Time conversion (1 effort base hr = 3600 seconds)
  if (from.dimension === 'effort' && to.dimension === 'time') {
    const seconds = amount * from.toBase * 3600;
    return seconds / to.toBase;
  }
  if (from.dimension === 'time' && to.dimension === 'effort') {
    const hours = (amount * from.toBase) / 3600;
    return hours / to.toBase;
  }

  if (from.dimension === to.dimension) {
    return (amount * from.toBase) / to.toBase;
  }

  throw new Error(`Cannot convert ${from.code} (${from.dimension}) to ${to.code} (${to.dimension})`);
}

export function convertValue(
  val: CalcValue,
  target: UnitSpec,
  ctx: UnitContext,
): CalcValue {
  if (!val.unit) {
    throw new Error(`Cannot convert plain number ${val.amount} to ${target.code}`);
  }

  // Special case: converting a rate like `$20/mo` to a currency like `THB` converts the numerator
  if (val.unit.dimension === 'rate' && target.dimension === 'currency' && val.unit.numerator?.dimension === 'currency' && val.unit.denominator) {
    const newRate = makeRateUnit(target, val.unit.denominator);
    return {
      amount: convertAmount(val.amount, val.unit, newRate, ctx),
      unit: newRate,
    };
  }

  // Disambiguate target 'mm' when source is effort
  let resolvedTarget = target;
  if (val.unit.dimension === 'effort' && target.code === 'mm' && target.dimension === 'length') {
    resolvedTarget = lookupSimpleUnit('mm', ctx, { preferEffortMm: true })!;
  }

  return {
    amount: convertAmount(val.amount, val.unit, resolvedTarget, ctx),
    unit: resolvedTarget,
  };
}

/**
 * Convert a rate's denominator only, e.g. `$20/mo in /yr` -> `$240/yr`.
 */
export function convertRateDenominator(
  val: CalcValue,
  newDenom: UnitSpec,
  ctx: UnitContext,
): CalcValue {
  if (!val.unit || val.unit.dimension !== 'rate' || !val.unit.numerator || !val.unit.denominator) {
    throw new Error(`Cannot convert denominator of non-rate value to /${newDenom.code}`);
  }
  const targetRate = makeRateUnit(val.unit.numerator, newDenom);
  return convertValue(val, targetRate, ctx);
}

export function addValues(
  a: CalcValue,
  b: CalcValue,
  sign: 1 | -1,
  ctx: UnitContext,
): CalcValue {
  // Business percentage: x + 7% -> x * 1.07, x - 15% -> x * 0.85
  if (!a.isPercent && b.isPercent) {
    const factor = sign === 1 ? 1 + b.amount / 100 : 1 - b.amount / 100;
    return {
      amount: a.amount * factor,
      unit: a.unit,
    };
  }

  // Percent +/- Percent: 10% + 5% = 15%
  if (a.isPercent && b.isPercent) {
    return {
      amount: a.amount + sign * b.amount,
      unit: null,
      isPercent: true,
    };
  }

  // Both scalar
  if (!a.unit && !b.unit) {
    return { amount: a.amount + sign * b.amount, unit: null };
  }

  // Scalar + Unit -> error on incompatible or treat scalar? Usually adding plain number to unit:
  // If one has a unit and the other is scalar 0, preserve unit; otherwise throw unit mismatch
  if (!a.unit && b.unit) {
    if (a.amount === 0) {
      return { amount: sign * b.amount, unit: b.unit };
    }
    throw new Error(`Unit mismatch: cannot ${sign === 1 ? 'add' : 'subtract'} plain number and ${b.unit.code}`);
  }
  if (a.unit && !b.unit) {
    if (b.amount === 0) {
      return { amount: a.amount, unit: a.unit };
    }
    throw new Error(`Unit mismatch: cannot ${sign === 1 ? 'add' : 'subtract'} ${a.unit.code} and plain number`);
  }

  // Both have units
  const unitA = a.unit!;
  const unitB = b.unit!;
  if (!areUnitsCompatible(unitA, unitB)) {
    throw new Error(
      `Unit mismatch: cannot ${sign === 1 ? 'add' : 'subtract'} ${unitA.code} (${unitA.dimension}) and ${unitB.code} (${unitB.dimension})`,
    );
  }

  const convertedB = convertAmount(b.amount, unitB, unitA, ctx);
  return {
    amount: a.amount + sign * convertedB,
    unit: unitA,
  };
}

export function multiplyValues(
  a: CalcValue,
  b: CalcValue,
  ctx: UnitContext,
): { value: CalcValue; cancelled?: boolean } {
  // Handle percentage operands: x * 20% = x * 0.20
  if (a.isPercent && !b.isPercent) {
    return { value: { amount: (a.amount / 100) * b.amount, unit: b.unit } };
  }
  if (!a.isPercent && b.isPercent) {
    return { value: { amount: a.amount * (b.amount / 100), unit: a.unit } };
  }
  if (a.isPercent && b.isPercent) {
    return {
      value: { amount: (a.amount * b.amount) / 100, unit: null, isPercent: true },
    };
  }

  // Rate * compatible denominator (or scalar denominator like USD/1M * 2M)
  if (a.unit?.dimension === 'rate' && a.unit.numerator && a.unit.denominator) {
    if (a.unit.denominator.dimension === 'scalar' && !b.unit) {
      return {
        value: {
          amount: (a.amount * b.amount) / a.unit.denominator.toBase,
          unit: a.unit.numerator,
        },
        cancelled: true,
      };
    }
    if (b.unit && areUnitsCompatible(b.unit, a.unit.denominator)) {
      const bInDenom = convertAmount(b.amount, b.unit, a.unit.denominator, ctx);
      return {
        value: {
          amount: a.amount * bInDenom,
          unit: a.unit.numerator,
        },
        cancelled: true,
      };
    }
  }

  // Compatible denominator * Rate (commutative)
  if (b.unit?.dimension === 'rate' && b.unit.numerator && b.unit.denominator) {
    if (b.unit.denominator.dimension === 'scalar' && !a.unit) {
      return {
        value: {
          amount: (b.amount * a.amount) / b.unit.denominator.toBase,
          unit: b.unit.numerator,
        },
        cancelled: true,
      };
    }
    if (a.unit && areUnitsCompatible(a.unit, b.unit.denominator)) {
      const aInDenom = convertAmount(a.amount, a.unit, b.unit.denominator, ctx);
      return {
        value: {
          amount: aInDenom * b.amount,
          unit: b.unit.numerator,
        },
        cancelled: true,
      };
    }
  }

  // Scalar * Unit or Unit * Scalar
  if (!a.unit) {
    return { value: { amount: a.amount * b.amount, unit: b.unit } };
  }
  if (!b.unit) {
    return { value: { amount: a.amount * b.amount, unit: a.unit } };
  }

  // Length * Length -> Area (m2)
  if (a.unit.dimension === 'length' && b.unit.dimension === 'length') {
    const aMeters = a.amount * a.unit.toBase;
    const bMeters = b.amount * b.unit.toBase;
    return {
      value: {
        amount: aMeters * bMeters,
        unit: UNIT_MAP.get('m2')!,
      },
    };
  }

  throw new Error(
    `Cannot multiply ${a.unit.code} (${a.unit.dimension}) by ${b.unit.code} (${b.unit.dimension})`,
  );
}

export function divideValues(
  a: CalcValue,
  b: CalcValue,
  ctx: UnitContext,
): { value: CalcValue; cancelled?: boolean } {
  if (b.amount === 0) {
    throw new Error('Division by zero');
  }

  // x / 20% = x / 0.20
  if (!a.isPercent && b.isPercent) {
    return { value: { amount: a.amount / (b.amount / 100), unit: a.unit } };
  }
  if (a.isPercent && !b.isPercent && !b.unit) {
    return { value: { amount: a.amount / b.amount, unit: null, isPercent: true } };
  }
  if (a.isPercent && b.isPercent) {
    return { value: { amount: a.amount / b.amount, unit: null } };
  }

  // Unit / Scalar -> keeps Unit
  if (!b.unit) {
    return { value: { amount: a.amount / b.amount, unit: a.unit } };
  }

  // Scalar / Unit -> plain number if scalar? No, cannot divide scalar by unit meaningfully unless rate
  if (!a.unit) {
    throw new Error(`Cannot divide plain number by ${b.unit.code}`);
  }

  // Unit / Rate(Unit/Denom) -> Denom! (e.g. 388,800 THB / 18,000 THB/md = 21.6 md)
  if (
    b.unit.dimension === 'rate' &&
    b.unit.numerator &&
    b.unit.denominator &&
    areUnitsCompatible(a.unit, b.unit.numerator)
  ) {
    const aInNum = convertAmount(a.amount, a.unit, b.unit.numerator, ctx);
    if (b.unit.denominator.dimension === 'scalar') {
      return {
        value: { amount: (aInNum / b.amount) * b.unit.denominator.toBase, unit: null },
        cancelled: true,
      };
    }
    return {
      value: { amount: aInNum / b.amount, unit: b.unit.denominator },
      cancelled: true,
    };
  }

  // Compatible units cancel to scalar (e.g. 55,500 THB / 120,000 THB = 0.4625)
  if (areUnitsCompatible(a.unit, b.unit)) {
    const bInA = convertAmount(b.amount, b.unit, a.unit, ctx);
    if (bInA === 0) throw new Error('Division by zero');
    return {
      value: { amount: a.amount / bInA, unit: null },
      cancelled: true,
    };
  }

  // Different non-rate units form a rate (e.g. 388,800 THB / 21.6 md = 18,000 THB/md)
  if (a.unit.dimension !== 'rate' && b.unit.dimension !== 'rate') {
    return {
      value: {
        amount: a.amount / b.amount,
        unit: makeRateUnit(a.unit, b.unit),
      },
    };
  }

  throw new Error(
    `Cannot divide ${a.unit.code} (${a.unit.dimension}) by ${b.unit.code} (${b.unit.dimension})`,
  );
}
