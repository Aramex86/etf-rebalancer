import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseLedger } from "./parseLedger";

const csv = readFileSync(
  fileURLToPath(
    new URL(
      "../../../shared/lib/__fixtures__/ib-activity-statement-en.csv",
      import.meta.url,
    ),
  ),
  "utf8",
);

describe("parseLedger", () => {
  const { cashFlows, trades, warnings } = parseLedger(csv);

  it("reads deposits and withdrawals, skipping totals", () => {
    const external = cashFlows.filter(
      (f) => f.type === "deposit" || f.type === "withdrawal",
    );
    expect(external.map((f) => [f.date, f.type, f.amount])).toEqual([
      ["2025-01-15", "deposit", 2000],
      ["2025-02-14", "deposit", 1000],
      ["2025-03-14", "deposit", 1000],
      ["2025-03-20", "withdrawal", -50],
    ]);
  });

  it("reads dividends, withholding tax, fees and interest", () => {
    const byType = (type: string) =>
      cashFlows.filter((f) => f.type === type).map((f) => f.amount);
    expect(byType("dividend")).toEqual([1]);
    expect(byType("withholding_tax")).toEqual([-0.3]);
    expect(byType("fee")).toEqual([-1.5]);
    expect(byType("interest")).toEqual([0.25]);
    expect(cashFlows.find((f) => f.type === "dividend")?.symbol).toBe("GLDM");
  });

  it("reads executed orders only", () => {
    expect(trades.map((t) => [t.date, t.symbol, t.quantity, t.proceeds, t.commission])).toEqual([
      ["2025-01-16", "SWRD", 20, -1000, -1.25],
      ["2025-01-16", "GLDM", 10, -800, -1.25],
      ["2025-02-17", "SWRD", 20, -1004, -1.25],
    ]);
  });

  it("produces no warnings for a clean statement", () => {
    expect(warnings).toEqual([]);
  });

  it("gives the same keys on re-parse and distinct keys to equal rows", () => {
    expect(parseLedger(csv).cashFlows.map((f) => f.sourceKey)).toEqual(
      cashFlows.map((f) => f.sourceKey),
    );

    const doubled = [
      "Deposits & Withdrawals,Header,Currency,Settle Date,Description,Amount",
      "Deposits & Withdrawals,Data,USD,2025-01-15,Electronic Fund Transfer,500",
      "Deposits & Withdrawals,Data,USD,2025-01-15,Electronic Fund Transfer,500",
    ].join("\n");
    const keys = parseLedger(doubled).cashFlows.map((f) => f.sourceKey);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
  });

  it("returns empty lists when sections are missing", () => {
    expect(parseLedger("Statement,Header,Field Name\n")).toEqual({
      cashFlows: [],
      trades: [],
      warnings: [],
    });
  });
});
