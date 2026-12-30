import type { FxRateMap } from '../engine/types';

const FX_API_URL =
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json';
const FX_CACHE_KEY = 'taokub_fx_rates_v1';
const FX_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

const SUPPORTED_CURRENCIES = [
  'USD',
  'THB',
  'JPY',
  'EUR',
  'GBP',
  'SGD',
  'AUD',
  'CAD',
  'CHF',
  'CNY',
  'HKD',
  'KRW',
  'TWD',
  'MYR',
  'VND',
  'IDR',
  'INR',
  'PHP',
  'NZD',
  'SEK',
  'NOK',
  'DKK',
  'AED',
] as const;

export const FALLBACK_FX_RATES: FxRateMap = {
  ratesPerUsd: {
    USD: 1,
    THB: 34.2,
    JPY: 155.0,
    EUR: 0.92,
    GBP: 0.79,
    SGD: 1.34,
    AUD: 1.54,
    CAD: 1.39,
    CHF: 0.88,
    CNY: 7.24,
    HKD: 7.78,
    KRW: 1390,
    TWD: 32.5,
    MYR: 4.45,
    VND: 25400,
    IDR: 15850,
    INR: 84.4,
    PHP: 58.6,
    NZD: 1.69,
    SEK: 10.9,
    NOK: 11.0,
    DKK: 6.86,
    AED: 3.67,
  },
  source: 'fallback',
};

interface CachedFxPayload {
  ratesPerUsd: Record<string, number>;
  updatedAt: string;
}

function readCache(): CachedFxPayload | null {
  try {
    const raw = localStorage.getItem(FX_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedFxPayload;
    if (
      !parsed ||
      typeof parsed.updatedAt !== 'string' ||
      typeof parsed.ratesPerUsd !== 'object' ||
      !parsed.ratesPerUsd
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(payload: CachedFxPayload): void {
  try {
    localStorage.setItem(FX_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function isCacheFresh(updatedAt: string): boolean {
  const ts = Date.parse(updatedAt);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts < FX_CACHE_TTL_MS;
}

export function getCachedOrFallbackFx(): FxRateMap {
  const cached = readCache();
  if (cached) {
    return {
      ratesPerUsd: { ...FALLBACK_FX_RATES.ratesPerUsd, ...cached.ratesPerUsd },
      source: 'cached',
      updatedAt: cached.updatedAt,
    };
  }
  return FALLBACK_FX_RATES;
}

export async function fetchFxRates(forceRefresh = false): Promise<FxRateMap> {
  const cached = readCache();
  if (!forceRefresh && cached && isCacheFresh(cached.updatedAt)) {
    return {
      ratesPerUsd: { ...FALLBACK_FX_RATES.ratesPerUsd, ...cached.ratesPerUsd },
      source: 'cached',
      updatedAt: cached.updatedAt,
    };
  }

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    const res = await fetch(FX_API_URL, {
      signal: controller.signal,
      cache: forceRefresh ? 'no-store' : 'default',
    });
    window.clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = (await res.json()) as { usd?: Record<string, number> };
    const usdMap = data?.usd;
    if (!usdMap || typeof usdMap !== 'object') {
      throw new Error('Malformed FX payload');
    }

    const ratesPerUsd: Record<string, number> = {
      ...FALLBACK_FX_RATES.ratesPerUsd,
      USD: 1,
    };

    for (const code of SUPPORTED_CURRENCIES) {
      const rate = usdMap[code.toLowerCase()];
      if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
        ratesPerUsd[code] = rate;
      }
    }

    const updatedAt = new Date().toISOString();
    writeCache({ ratesPerUsd, updatedAt });

    return {
      ratesPerUsd,
      source: 'live',
      updatedAt,
    };
  } catch {
    if (cached) {
      return {
        ratesPerUsd: { ...FALLBACK_FX_RATES.ratesPerUsd, ...cached.ratesPerUsd },
        source: 'cached',
        updatedAt: cached.updatedAt,
      };
    }
    return FALLBACK_FX_RATES;
  }
}

export function formatFxUpdatedAgo(updatedAt?: string): string {
  if (!updatedAt) return 'offline fallback';
  const ts = Date.parse(updatedAt);
  if (Number.isNaN(ts)) return 'offline fallback';

  const diffMs = Math.max(0, Date.now() - ts);
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'updated just now';
  if (diffMin < 60) return `updated ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `updated ${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `updated ${diffDays}d ago`;
}
