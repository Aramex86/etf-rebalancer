import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { CashFlow, Trade } from "./ledgerTypes";
import { parseLedger } from "./parseLedger";
import {
  buildBreakdown,
  findShareMismatches,
  reconstructState,
  timeWeightedReturn,
  xirr,
  xirrFlows,
} from "./returns";

const csv = readFileSync(
  fileURLToPath(
    new URL(
      "../../../shared/lib/__fixtures__/ib-activity-statement-en.csv",
      import.meta.url,
    ),
  ),
  "utf8",
);

function deposit(date: string, amount: number, n = 1): CashFlow {
  return {
    date,
    type: amount > 0 ? "deposit" : "withdrawal",
    amount,
    currency: "USD",
    symbol: null,
    description: "",
    sourceKey: `cf|${date}|${amount}#${n}`,
  };
}

function buy(date: string, symbol: string, quantity: number, price: number): Trade {
  return {
    date,
    symbol,
    quantity,
    price,
    proceeds: -quantity * price,
    commission: 0,
    currency: "USD",
    sourceKey: `tr|${date}|${symbol}`,
  };
}

describe("xirr", () => {
  it("matches a one-year 10% gain", () => {
    const rate = xirr([
      { date: "2023-01-01", amount: -1000 },
      { date: "2024-01-01", amount: 1100 },
    ]);
    expect(rate).toBeCloseTo(0.1, 6);
  });

  it("handles monthly contributions", () => {
    // 12 deposits of 100, worth 1200 at the end: zero return.
    const flows = Array.from({ length: 12 }, (_, i) => ({
      date: `2024-${String(i + 1).padStart(2, "0")}-01`,
      amount: -100,
    }));
    flows.push({ date: "2024-12-31", amount: 1200 });
    expect(xirr(flows)).toBeCloseTo(0, 6);
  });

  it("handles a loss", () => {
    const rate = xirr([
      { date: "2023-01-01", amount: -1000 },
      { date: "2024-01-01", amount: 800 },
    ]);
    expect(rate).toBeCloseTo(-0.2, 6);
  });

  it("returns null without both inflows and outflows", () => {
    expect(xirr([{ date: "2024-01-01", amount: -100 }])).toBeNull();
    expect(
      xirr([
        { date: "2024-01-01", amount: -100 },
        { date: "2024-02-01", amount: -100 },
      ]),
    ).toBeNull();
  });
});

describe("buildBreakdown on the sample statement", () => {
  const { cashFlows, trades } = parseLedger(csv);
  const breakdown = buildBreakdown(cashFlows, trades, 4092.1, "USD");

  it("splits value into money put in and what it earned", () => {
    expect(breakdown.deposits).toBeCloseTo(4000, 6);
    expect(breakdown.withdrawals).toBeCloseTo(50, 6);
    expect(breakdown.netInvested).toBeCloseTo(3950, 6);
    expect(breakdown.dividendsNet).toBeCloseTo(0.7, 6);
    expect(breakdown.costs).toBeCloseTo(-1.5 - 3.75, 6);
    expect(breakdown.interest).toBeCloseTo(0.25, 6);
    expect(breakdown.totalGain).toBeCloseTo(142.1, 6);
    // Price gain of the holdings: 2950.40 value - 2804.00 cost.
    expect(breakdown.marketGain).toBeCloseTo(146.4, 6);
  });

  it("builds XIRR flows from deposits, withdrawals and the end value", () => {
    const flows = xirrFlows(cashFlows, 4092.1, "2025-03-31", "USD");
    expect(flows).toEqual([
      { date: "2025-01-15", amount: -2000 },
      { date: "2025-02-14", amount: -1000 },
      { date: "2025-03-14", amount: -1000 },
      { date: "2025-03-20", amount: 50 },
      { date: "2025-03-31", amount: 4092.1 },
    ]);
    expect(xirr(flows)).toBeGreaterThan(0);
  });

  it("rebuilds holdings and cash that match the statement", () => {
    const state = reconstructState(cashFlows, trades, "2025-03-31", "USD");
    expect(state.shares).toEqual({ SWRD: 40, GLDM: 10 });
    expect(state.cash).toBeCloseTo(1141.7, 6);
    expect(findShareMismatches(state.shares, { SWRD: 40, GLDM: 10 })).toEqual(
      [],
    );
  });
});

describe("findShareMismatches", () => {
  it("lists symbols whose counts differ", () => {
    expect(findShareMismatches({ SWRD: 40 }, { SWRD: 60, GLDM: 5 })).toEqual([
      "GLDM",
      "SWRD",
    ]);
  });
});

describe("timeWeightedReturn", () => {
  const prices = {
    SWRD: [
      { date: "2025-01-02", close: 100 },
      { date: "2025-02-01", close: 110 },
      { date: "2025-03-01", close: 121 },
    ],
  };

  it("chains sub-period returns so deposit timing does not matter", () => {
    const flows = [deposit("2025-01-01", 1000), deposit("2025-02-01", 1000)];
    const trades = [
      buy("2025-01-02", "SWRD", 10, 100),
      buy("2025-02-02", "SWRD", 9, 110),
    ];
    const endValue = 19 * 121 + 10; // shares at 121 + leftover cash

    const result = timeWeightedReturn(
      flows,
      trades,
      prices,
      endValue,
      "2025-03-01",
      "USD",
    );

    // Period 1: 1000 -> 1100 (+10%); period 2: 2100 -> 2309.
    expect(result?.cumulative).toBeCloseTo(1.1 * (2309 / 2100) - 1, 9);
    expect(result?.annualized).toBeNull();
  });

  it("returns null when a needed price is missing", () => {
    const flows = [deposit("2025-01-01", 1000), deposit("2025-02-01", 1000)];
    const trades = [buy("2025-01-02", "EIMI", 10, 100)];
    expect(
      timeWeightedReturn(flows, trades, prices, 2000, "2025-03-01", "USD"),
    ).toBeNull();
  });

  it("returns null without deposits", () => {
    expect(timeWeightedReturn([], [], prices, 0, "2025-03-01", "USD")).toBeNull();
  });
});
