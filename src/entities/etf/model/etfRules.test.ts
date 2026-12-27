import { describe, expect, it } from "vitest";
import {
  analyzePortfolio,
  applyPortfolioPrices,
  calculateAllocation,
  getCashValue,
  getInvestedValue,
  validateTargetAllocations,
} from "./etfRules";
import type { ETFPortfolio, ETFPrices } from "./etfTypes";

const targets: Record<string, number> = {
  SWRD: 0.6,
  EIMI: 0.05,
  DPYA: 0.05,
  VDTA: 0.1,
  LQDA: 0.1,
  IDVY: 0,
  GLDM: 0.1,
};

const prices: ETFPrices = {
  SWRD: 52.2,
  EIMI: 55,
  DPYA: 6.56,
  VDTA: 27.1,
  LQDA: 6.32,
  IDVY: 25.8,
  GLDM: 86.76,
};

const positions: Record<string, number> = {
  SWRD: 9968.29,
  EIMI: 1154.37,
  DPYA: 825.17,
  VDTA: 1517.1,
  LQDA: 1550.29,
  IDVY: 206.04,
  GLDM: 1477.81,
};

const portfolio: ETFPortfolio = { totalValue: 16699.07, positions };

describe("getInvestedValue / getCashValue", () => {
  it("sums ETF positions and ignores invalid values", () => {
    const value = getInvestedValue({
      totalValue: 0,
      positions: { A: 100, B: Number.NaN, C: -5, D: 50.5 },
    });
    expect(value).toBeCloseTo(150.5, 6);
  });

  it("reports cash as the part of the total not held in ETFs", () => {
    expect(getCashValue({ ...portfolio, totalValue: 19699.07 })).toBeCloseTo(
      3000,
      2,
    );
    expect(getCashValue(portfolio)).toBe(0);
  });
});

describe("calculateAllocation", () => {
  it("buys whole shares of the most underweight ETFs", () => {
    const recs = calculateAllocation(portfolio, 1000, prices, targets, 50);

    expect(recs.map((r) => r.symbol)).toEqual(["GLDM", "VDTA", "LQDA", "SWRD"]);
    for (const rec of recs) {
      expect(Number.isInteger(rec.shares)).toBe(true);
      expect(rec.amount).toBeCloseTo(rec.shares * prices[rec.symbol], 6);
    }
    const spent = recs.reduce((sum, r) => sum + r.amount, 0);
    expect(spent).toBeLessThanOrEqual(1000);
  });

  it("is not skewed by cash included in totalValue", () => {
    const withCash = { ...portfolio, totalValue: portfolio.totalValue + 3000 };

    expect(calculateAllocation(withCash, 1000, prices, targets, 50)).toEqual(
      calculateAllocation(portfolio, 1000, prices, targets, 50),
    );
  });

  it("returns no recommendations for invalid contributions", () => {
    for (const contribution of [0, -500, Number.NaN, Infinity]) {
      expect(
        calculateAllocation(portfolio, contribution, prices, targets, 50),
      ).toEqual([]);
    }
  });

  it("skips ETFs without a valid price", () => {
    const recs = calculateAllocation(
      portfolio,
      1000,
      { ...prices, GLDM: 0 },
      targets,
      50,
    );
    expect(recs.find((r) => r.symbol === "GLDM")).toBeUndefined();
  });

  it("allocates an empty portfolio by target weights", () => {
    const recs = calculateAllocation(
      { totalValue: 0, positions: {} },
      1000,
      prices,
      targets,
      50,
    );
    const swrd = recs.find((r) => r.symbol === "SWRD");
    expect(swrd?.shares).toBe(Math.floor(600 / prices.SWRD));
  });
});

describe("analyzePortfolio", () => {
  it("measures weights against ETF holdings, not cash", () => {
    const withCash = { ...portfolio, totalValue: portfolio.totalValue + 3000 };
    const swrd = analyzePortfolio(withCash, targets).find(
      (row) => row.symbol === "SWRD",
    );
    expect(swrd?.currentWeight).toBeCloseTo(
      positions.SWRD / getInvestedValue(portfolio),
      6,
    );
  });
});

describe("applyPortfolioPrices", () => {
  it("revalues positions from shares and keeps the total in sync", () => {
    const priced = applyPortfolioPrices(
      {
        totalValue: 1100,
        positions: { SWRD: 1000 },
        shares: { SWRD: 20 },
      },
      { SWRD: 55 },
    );
    expect(priced.positions.SWRD).toBe(1100);
    expect(priced.totalValue).toBe(1200);
  });
});

describe("validateTargetAllocations", () => {
  it("accepts weights that sum to 100%", () => {
    expect(validateTargetAllocations(targets)).toBeNull();
  });

  it("rejects a sum other than 100%", () => {
    expect(validateTargetAllocations({ ...targets, SWRD: 0.9 })).toContain(
      "130.0%",
    );
  });

  it("rejects empty or out-of-range weights", () => {
    expect(validateTargetAllocations({})).not.toBeNull();
    expect(validateTargetAllocations({ A: 1.5, B: -0.5 })).not.toBeNull();
    expect(validateTargetAllocations({ A: Number.NaN })).not.toBeNull();
  });
});
