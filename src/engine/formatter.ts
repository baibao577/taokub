import type { CalcValue, UnitSpec } from './types';

export function cleanNumber(n: number): number {
  if (!Number.isFinite(n)) return n;
  if (Math.abs(n) < 1e-12) return 0;
  return Number(n.toPrecision(12));
}

function addCommas(numStr: string): string {
  const [intPart, decPart] = numStr.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decPart !== undefined ? `${formattedInt}.${decPart}` : formattedInt;
}

function formatNumericPart(
  absAmount: number,
  options: { isCurrency: boolean; isCrypto: boolean; isPercent: boolean },
): string {
  const cleaned = cleanNumber(absAmount);
  if (!Number.isFinite(cleaned)) {
    return String(cleaned);
  }

  // Exact integer check
  if (Math.abs(cleaned - Math.round(cleaned)) < 1e-9) {
    return addCommas(String(Math.round(cleaned)));
  }

  if (options.isCrypto) {
    const fixed = cleaned.toFixed(6).replace(/\.?0+$/, '');
    return addCommas(fixed);
  }

  if (options.isCurrency) {
    const fixed = cleaned.toFixed(2);
    // Trim .00 if rounding produced an exact integer
    if (fixed.endsWith('.00')) {
      return addCommas(fixed.slice(0, -3));
    }
    return addCommas(fixed);
  }

  if (options.isPercent) {
    const fixed = cleaned.toFixed(2).replace(/\.?0+$/, '');
    return addCommas(fixed);
  }

  // General numbers & physical/effort units: up to 2 decimals (or up to 4 if tiny)
  const maxDecimals = cleaned > 0 && cleaned < 0.01 ? 4 : 2;
  const fixed = cleaned.toFixed(maxDecimals).replace(/\.?0+$/, '');
  return addCommas(fixed);
}

function isCryptoCurrency(unit: UnitSpec | null): boolean {
  if (!unit) return false;
  return unit.code === 'BTC' || unit.code === 'ETH';
}

export function formatValue(val: CalcValue): string {
  const cleaned = cleanNumber(val.amount);
  const isNeg = cleaned < 0;
  const abs = Math.abs(cleaned);
  const sign = isNeg ? '-' : '';

  if (val.isPercent) {
    const numStr = formatNumericPart(abs, {
      isCurrency: false,
      isCrypto: false,
      isPercent: true,
    });
    return `${sign}${numStr}%`;
  }

  if (!val.unit) {
    const numStr = formatNumericPart(abs, {
      isCurrency: false,
      isCrypto: false,
      isPercent: false,
    });
    return `${sign}${numStr}`;
  }

  const unit = val.unit;

  if (unit.dimension === 'rate' && unit.numerator && unit.denominator) {
    const numUnit = unit.numerator;
    const isCurrency = numUnit.dimension === 'currency';
    const numStr = formatNumericPart(abs, {
      isCurrency,
      isCrypto: isCryptoCurrency(numUnit),
      isPercent: false,
    });
    if (numUnit.prefix && numUnit.symbol) {
      return `${sign}${numUnit.symbol}${numStr}/${unit.denominator.code}`;
    }
    return `${sign}${numStr} ${numUnit.code}/${unit.denominator.code}`;
  }

  const isCurrency = unit.dimension === 'currency';
  const numStr = formatNumericPart(abs, {
    isCurrency,
    isCrypto: isCryptoCurrency(unit),
    isPercent: false,
  });

  if (unit.prefix && unit.symbol) {
    return `${sign}${unit.symbol}${numStr}`;
  }

  return `${sign}${numStr} ${unit.code}`;
}

export function formatCopyValue(val: CalcValue): string {
  const cleaned = cleanNumber(val.amount);
  if (!Number.isFinite(cleaned)) return String(cleaned);

  if (val.isPercent) {
    const rounded = Number(cleaned.toFixed(4));
    return `${rounded}%`;
  }

  if (Math.abs(cleaned - Math.round(cleaned)) < 1e-9) {
    return String(Math.round(cleaned));
  }

  const maxDecimals = val.unit?.dimension === 'currency' && !isCryptoCurrency(val.unit) ? 2 : 4;
  return String(Number(cleaned.toFixed(maxDecimals)));
}
