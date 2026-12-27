// src/entities/ledger/model/returns.ts
// Portfolio return math: money-weighted (XIRR) and time-weighted (TWR).
// Pure functions — no DB or network access.

import type { CashFlow, Trade } from "./ledgerTypes";

const MS_PER_DAY = 86_400_000;
const DAYS_PER_YEAR = 365;

function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / MS_PER_DAY;
}

/** A dated amount from the investor's point of view (out < 0, in > 0). */
export interface DatedAmount {
  date: string; // YYYY-MM-DD
  amount: number;
}

/**
 * Annualized money-weighted return (XIRR).
 *
 * Solves sum(amount_i / (1 + r)^(t_i / 365)) = 0 with Newton's method,
 * falling back to bisection. Returns null when there is no sign change
 * (no solution) or fewer than two flows.
 */
export function xirr(flows: DatedAmount[]): number | null {
  if (flows.length < 2) return null;
  if (!flows.some((f) => f.amount < 0) || !flows.some((f) => f.amount > 0)) {
    return null;
  }

  const sorted = [...flows].sort((a, b) => a.date.localeCompare(b.date));
  const start = sorted[0].date;
  const years = sorted.map((f) => daysBetween(start, f.date) / DAYS_PER_YEAR);

  const npv = (rate: number) =>
    sorted.reduce((sum, f, i) => sum + f.amount / (1 + rate) ** years[i], 0);
  const dNpv = (rate: number) =>
    sorted.reduce(
      (sum, f, i) => sum - (years[i] * f.amount) / (1 + rate) ** (years[i] + 1),
      0,
    );

  // Newton's method from 10%.
  let rate = 0.1;
  for (let i = 0; i < 50; i++) {
    const value = npv(rate);
    if (Math.abs(value) < 1e-7) return rate;
    const slope = dNpv(rate);
    if (!Number.isFinite(slope) || slope === 0) break;
    const next = rate - value / slope;
    if (!Number.isFinite(next) || next <= -0.9999) break;
    rate = next;
  }

  // Bisection fallback on (-99.99%, 1000%).
  let low = -0.9999;
  let high = 10;
  let fLow = npv(low);
  if (fLow * npv(high) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (low + high) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-7 || high - low < 1e-10) return mid;
    if (fLow * fMid < 0) {
      high = mid;
    } else {
      low = mid;
      fLow = fMid;
    }
  }
  return (low + high) / 2;
}

/** Totals that explain where the current value came from. */
export interface ContributionBreakdown {
  /** Deposits minus withdrawals. */
  netInvested: number;
  deposits: number;
  withdrawals: number;
  /** Dividends after withholding tax. */
  dividendsNet: number;
  /** Fees and trade commissions (negative = cost). */
  costs: number;
  interest: number;
  /** Current value minus net invested. */
  totalGain: number;
  /** Part of the gain from price changes: total gain minus dividends, costs, interest. */
  marketGain: number;
}

/**
 * Split the current account value into money put in and what it earned.
 * Only flows and trades in `baseCurrency` are counted.
 */
export function buildBreakdown(
  cashFlows: CashFlow[],
  trades: Trade[],
  currentValue: number,
  baseCurrency: string,
): ContributionBreakdown {
  const sum = (types: CashFlow["type"][]) =>
    cashFlows
      .filter((f) => f.currency === baseCurrency && types.includes(f.type))
      .reduce((total, f) => total + f.amount, 0);

  const deposits = sum(["deposit"]);
  const withdrawals = -sum(["withdrawal"]);
  const netInvested = deposits - withdrawals;
  const dividendsNet = sum(["dividend", "withholding_tax"]);
  const commissions = trades
    .filter((t) => t.currency === baseCurrency)
    .reduce((total, t) => total + t.commission, 0);
  const costs = sum(["fee"]) + commissions;
  const interest = sum(["interest"]);
  const totalGain = currentValue - netInvested;

  return {
    netInvested,
    deposits,
    withdrawals,
    dividendsNet,
    costs,
    interest,
    totalGain,
    marketGain: totalGain - dividendsNet - costs - interest,
  };
}

/**
 * External flows for XIRR: deposits are money out of the investor's pocket
 * (negative), withdrawals money back (positive), plus the current value as
 * a final inflow on `valueDate`.
 */
export function xirrFlows(
  cashFlows: CashFlow[],
  currentValue: number,
  valueDate: string,
  baseCurrency: string,
): DatedAmount[] {
  const external = cashFlows
    .filter(
      (f) =>
        f.currency === baseCurrency &&
        (f.type === "deposit" || f.type === "withdrawal"),
    )
    .map((f) => ({ date: f.date, amount: -f.amount }));
  return [...external, { date: valueDate, amount: currentValue }];
}

/** Daily closes for one symbol, sorted ascending by date. */
export type PriceSeries = Array<{ date: string; close: number }>;

/** Last close on or before `date`, or null if none. */
export function priceOnOrBefore(
  series: PriceSeries,
  date: string,
): number | null {
  let result: number | null = null;
  for (const point of series) {
    if (point.date > date) break;
    result = point.close;
  }
  return result;
}

/** Holdings and cash rebuilt from the journal up to and including a date. */
export interface ReconstructedState {
  shares: Record<string, number>;
  cash: number;
}

/**
 * Rebuild holdings and cash from all trades and flows on or before `date`.
 * `excludeKey` leaves out one flow (to value the account just before it).
 */
export function reconstructState(
  cashFlows: CashFlow[],
  trades: Trade[],
  date: string,
  baseCurrency: string,
  excludeKeys: ReadonlySet<string> = new Set(),
): ReconstructedState {
  const shares: Record<string, number> = {};
  let cash = 0;

  for (const flow of cashFlows) {
    if (flow.date > date || flow.currency !== baseCurrency) continue;
    if (excludeKeys.has(flow.sourceKey)) continue;
    cash += flow.amount;
  }
  for (const trade of trades) {
    if (trade.date > date) continue;
    shares[trade.symbol] = (shares[trade.symbol] ?? 0) + trade.quantity;
    if (trade.currency === baseCurrency) {
      cash += trade.proceeds + trade.commission;
    }
  }
  return { shares, cash };
}

/** Value of a reconstructed state at the closes of `date`. */
export function valueState(
  state: ReconstructedState,
  prices: Record<string, PriceSeries>,
  date: string,
): number | null {
  let value = state.cash;
  for (const [symbol, quantity] of Object.entries(state.shares)) {
    if (Math.abs(quantity) < 1e-9) continue;
    const series = prices[symbol];
    const close = series ? priceOnOrBefore(series, date) : null;
    if (close === null) return null;
    value += quantity * close;
  }
  return value;
}

export interface TwrResult {
  /** Cumulative time-weighted return over the whole period. */
  cumulative: number;
  /** Annualized; null for periods shorter than a year. */
  annualized: number | null;
  startDate: string;
  endDate: string;
}

/**
 * Time-weighted return: chain the returns of the sub-periods between
 * deposits and withdrawals, so the timing and size of contributions do not
 * affect the result. Each sub-period starts right after a flow and ends just
 * before the next one (valued at that day's closes); the last one ends at
 * `endValue` on `endDate` (the latest snapshot / NAV).
 *
 * Returns null when a valuation needs a price that is missing.
 */
export function timeWeightedReturn(
  cashFlows: CashFlow[],
  trades: Trade[],
  prices: Record<string, PriceSeries>,
  endValue: number,
  endDate: string,
  baseCurrency: string,
): TwrResult | null {
  const external = cashFlows
    .filter(
      (f) =>
        f.currency === baseCurrency &&
        (f.type === "deposit" || f.type === "withdrawal") &&
        f.date <= endDate,
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  if (external.length === 0) return null;

  // Group flows by day: all flows of one day form one boundary.
  const flowDates = [...new Set(external.map((f) => f.date))];

  let growth = 1;
  let valueAfterPrevious: number | null = null;

  for (const date of flowDates) {
    const dayKeys = new Set(
      external.filter((f) => f.date === date).map((f) => f.sourceKey),
    );
    const before = valueState(
      reconstructState(cashFlows, trades, date, baseCurrency, dayKeys),
      prices,
      date,
    );
    const after = valueState(
      reconstructState(cashFlows, trades, date, baseCurrency),
      prices,
      date,
    );
    if (before === null || after === null) return null;

    if (valueAfterPrevious !== null && valueAfterPrevious > 0) {
      growth *= before / valueAfterPrevious;
    }
    valueAfterPrevious = after;
  }

  if (valueAfterPrevious !== null && valueAfterPrevious > 0) {
    growth *= endValue / valueAfterPrevious;
  }

  const startDate = flowDates[0];
  const days = daysBetween(startDate, endDate);
  const cumulative = growth - 1;
  const annualized =
    days >= DAYS_PER_YEAR ? growth ** (DAYS_PER_YEAR / days) - 1 : null;

  return { cumulative, annualized, startDate, endDate };
}

/**
 * Symbols whose share count rebuilt from trades differs from the latest
 * snapshot — a sign that the journal does not cover the whole history.
 */
export function findShareMismatches(
  reconstructed: Record<string, number>,
  snapshotShares: Record<string, number>,
  tolerance = 0.01,
): string[] {
  const symbols = new Set([
    ...Object.keys(reconstructed),
    ...Object.keys(snapshotShares),
  ]);
  return [...symbols]
    .filter(
      (symbol) =>
        Math.abs((reconstructed[symbol] ?? 0) - (snapshotShares[symbol] ?? 0)) >
        tolerance,
    )
    .sort();
}
