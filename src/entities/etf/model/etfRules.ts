import { ETFPortfolio, ETFPrices, ETFRecommendation } from "./etfTypes";
import { predictionConfig } from "@/shared/lib/predictionConfig";

export const ETF_UNIVERSE = [
  {
    symbol: "SWRD",
    name: "iShares Core MSCI World UCITS ETF",
    targetAllocation: 0.6,
    price: 52.2,
  },
  {
    symbol: "EIMI",
    name: "iShares Core MSCI EM IMI UCITS ETF",
    targetAllocation: 0.05,
    price: 55.0,
  },
  {
    symbol: "DPYA",
    name: "iShares MSCI World Small Cap UCITS ETF",
    targetAllocation: 0.05,
    price: 6.56,
  },
  {
    symbol: "VDTA",
    name: "Vanguard FTSE Developed Europe UCITS ETF",
    targetAllocation: 0.1,
    price: 27.1,
  },
  {
    symbol: "LQDA",
    name: "iShares $ Corp Bond UCITS ETF",
    targetAllocation: 0.1,
    price: 6.32,
  },
  {
    symbol: "IDVY",
    name: "iShares Euro Dividend UCITS ETF",
    targetAllocation: 0.0,
    price: 25.8,
  },
  {
    symbol: "GLDM",
    name: "SPDR Gold MiniShares Trust",
    targetAllocation: 0.1,
    price: 86.76,
  },
] as const;

export const TARGET_ALLOCATIONS: Record<string, number> = Object.fromEntries(
  ETF_UNIVERSE.map((etf) => [etf.symbol, etf.targetAllocation]),
);

export const CURRENT_PRICES: ETFPrices = Object.fromEntries(
  ETF_UNIVERSE.map((etf) => [etf.symbol, etf.price]),
);

/** Last-resort fallback portfolio (used only when no client data and no DB snapshot). */
export const CURRENT_PORTFOLIO: ETFPortfolio = {
  totalValue: 16699.07,
  positions: {
    SWRD: 9968.29,
    EIMI: 1154.37,
    DPYA: 825.17,
    VDTA: 1517.1,
    LQDA: 1550.29,
    IDVY: 206.04,
    GLDM: 1477.81,
  },
};

// --- Thresholds (config-backed, with hardcoded fallback for SSR safety) ---

/** Minimum trade amount in USD (from config, fallback $50). */
export const MIN_INVESTMENT = predictionConfig.rebalance.minInvestment;

/** Rebalance deviation bands (from config). */
export const REBALANCE_THRESHOLDS = {
  ignore: predictionConfig.rebalance.ignore,
  consider: predictionConfig.rebalance.consider,
  action: predictionConfig.rebalance.action,
};

/** Allowed gap between the sum of target weights and 100%. */
export const TARGET_SUM_TOLERANCE = 0.001;

/**
 * Value held in ETF positions — the base for every weight calculation.
 *
 * `portfolio.totalValue` can include cash (e.g. IB NAV), which would make
 * every ETF look underweight. Weights must be measured against the invested
 * part only.
 */
export function getInvestedValue(portfolio: ETFPortfolio): number {
  return Object.values(portfolio.positions).reduce(
    (sum, value) => (Number.isFinite(value) && value > 0 ? sum + value : sum),
    0,
  );
}

/**
 * Cash (or any other non-ETF value) included in `portfolio.totalValue`.
 * Returns 0 when the total is not larger than the invested value.
 */
export function getCashValue(portfolio: ETFPortfolio): number {
  const cash = portfolio.totalValue - getInvestedValue(portfolio);
  return Number.isFinite(cash) && cash > 0.005 ? cash : 0;
}

/**
 * Check that target weights are valid fractions that sum to 100%.
 * Returns a Russian error message for the UI, or null when valid.
 */
export function validateTargetAllocations(
  targetAllocations: Record<string, number>,
): string | null {
  const entries = Object.entries(targetAllocations);
  if (entries.length === 0) {
    return "Целевые доли не заданы";
  }

  for (const [symbol, weight] of entries) {
    if (!Number.isFinite(weight) || weight < 0 || weight > 1) {
      return `Некорректная целевая доля для ${symbol}`;
    }
  }

  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  if (Math.abs(total - 1) > TARGET_SUM_TOLERANCE) {
    return `Сумма целевых долей должна быть 100%. Сейчас: ${(total * 100).toFixed(1)}%`;
  }

  return null;
}

export function getRebalanceStatus(
  deviation: number,
): "ignore" | "consider" | "action" {
  const absDeviation = Math.abs(deviation);
  if (absDeviation < REBALANCE_THRESHOLDS.ignore) return "ignore";
  if (absDeviation < REBALANCE_THRESHOLDS.consider) return "consider";
  return "action";
}

export async function getEffectiveTargetAllocations(): Promise<
  Record<string, number>
> {
  if (typeof window !== "undefined") {
    return TARGET_ALLOCATIONS;
  }

  try {
    const { getTargetAllocations } = await import("@/entities/portfolio");
    const dbRules = await getTargetAllocations();
    if (Object.keys(dbRules).length > 0) {
      return dbRules;
    }
  } catch (error) {
    console.warn(
      "Failed to load target allocations from DB, using fallback:",
      error,
    );
  }
  return TARGET_ALLOCATIONS;
}

/**
 * Load prices from the database (latest snapshot or portfolio_rules).
 * Falls back to hardcoded CURRENT_PRICES if DB is unavailable or empty.
 */
export async function getEffectivePrices(): Promise<ETFPrices> {
  if (typeof window !== "undefined") {
    return CURRENT_PRICES;
  }

  try {
    const { getLatestSnapshotPrices } = await import("@/entities/portfolio");
    const dbPrices = await getLatestSnapshotPrices();
    if (Object.keys(dbPrices).length > 0) {
      return dbPrices;
    }
  } catch (error) {
    console.warn("Failed to load prices from DB, using fallback:", error);
  }
  return CURRENT_PRICES;
}

export function applyPortfolioPrices(
  portfolio: ETFPortfolio,
  prices: ETFPrices,
): ETFPortfolio {
  const positions = { ...portfolio.positions };
  let totalValue = portfolio.totalValue;

  for (const [symbol, shares] of Object.entries(portfolio.shares ?? {})) {
    const price = prices[symbol];
    if (!Number.isFinite(shares) || !Number.isFinite(price) || price <= 0) {
      continue;
    }

    const previousValue = positions[symbol] ?? 0;
    const currentValue = shares * price;
    positions[symbol] = currentValue;
    totalValue += currentValue - previousValue;
  }

  return {
    ...portfolio,
    totalValue,
    positions,
    prices: { ...(portfolio.prices ?? {}), ...prices },
  };
}

export function calculateAllocation(
  portfolio: ETFPortfolio,
  contribution: number,
  prices: ETFPrices = CURRENT_PRICES,
  targetAllocations: Record<string, number> = TARGET_ALLOCATIONS,
  minInvestment: number = MIN_INVESTMENT,
): ETFRecommendation[] {
  if (!Number.isFinite(contribution) || contribution <= 0) {
    return [];
  }

  // Weights are measured against ETF holdings only — cash is excluded.
  const investedValue = getInvestedValue(portfolio);
  const totalAfter = investedValue + contribution;
  const recommendations: ETFRecommendation[] = [];
  let remaining = contribution;

  const sorted = Object.entries(targetAllocations)
    .map(([symbol, target]) => {
      const currentValue = portfolio.positions[symbol] || 0;
      const currentWeight =
        investedValue > 0 ? currentValue / investedValue : 0;
      const deviation = currentWeight - target;
      return { symbol, target, currentWeight, deviation, currentValue };
    })
    .sort((a, b) => a.deviation - b.deviation);

  for (const etf of sorted) {
    if (remaining < minInvestment) break;

    const targetValue = totalAfter * etf.target;
    const needed = Math.max(0, targetValue - etf.currentValue);
    const toInvest = Math.min(remaining, needed);

    if (toInvest < minInvestment) continue;

    const price = prices[etf.symbol];
    if (!price || price <= 0) continue;

    const shares = Math.floor(toInvest / price);

    if (shares === 0) continue;

    const amount = shares * price;
    const newValue = etf.currentValue + amount;
    const newWeight = newValue / totalAfter;

    recommendations.push({
      symbol: etf.symbol,
      target: etf.target,
      currentWeight: etf.currentWeight,
      deviation: etf.deviation,
      amount,
      shares,
      newWeight,
    });

    remaining -= amount;
  }

  return recommendations;
}

export function analyzePortfolio(
  portfolio: ETFPortfolio,
  targetAllocations: Record<string, number> = TARGET_ALLOCATIONS,
) {
  const investedValue = getInvestedValue(portfolio);
  return Object.entries(targetAllocations).map(([symbol, targetWeight]) => {
    const currentValue = portfolio.positions[symbol] || 0;
    const currentWeight =
      investedValue > 0 ? currentValue / investedValue : 0;
    const deviation = currentWeight - targetWeight;

    return {
      symbol,
      name: ETF_UNIVERSE.find((etf) => etf.symbol === symbol)?.name || symbol,
      currentValue,
      currentWeight,
      targetWeight,
      deviation,
      status: getRebalanceStatus(deviation),
    };
  });
}
