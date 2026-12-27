import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseCsvStatement } from "./parseCsvStatement";

const csv = readFileSync(
  fileURLToPath(
    new URL(
      "../../../shared/lib/__fixtures__/ib-activity-statement-en.csv",
      import.meta.url,
    ),
  ),
  "utf8",
);

describe("parseCsvStatement", () => {
  it("reads open positions and the NAV total", () => {
    const { portfolio } = parseCsvStatement(csv);
    expect(portfolio.totalValue).toBeCloseTo(4092.1, 2);
    expect(portfolio.positions).toEqual({ SWRD: 2080, GLDM: 870.4 });
    expect(portfolio.shares).toEqual({ SWRD: 40, GLDM: 10 });
    expect(portfolio.prices).toEqual({ SWRD: 52, GLDM: 87.04 });
  });

  it("fails on a file without open positions", () => {
    expect(() => parseCsvStatement("Statement,Header,Field Name\n")).toThrow();
  });
});
