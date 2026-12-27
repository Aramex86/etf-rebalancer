import { describe, expect, it } from "vitest";
import { allocationRequestSchema, MAX_CONTRIBUTION } from "./etfSchemas";

describe("allocationRequestSchema", () => {
  it("accepts a positive contribution without a portfolio", () => {
    const result = allocationRequestSchema.safeParse({ contribution: 500 });
    expect(result.success).toBe(true);
  });

  it("accepts a client portfolio snapshot", () => {
    const result = allocationRequestSchema.safeParse({
      contribution: 500,
      portfolio: {
        totalValue: 1000,
        positions: { SWRD: 1000 },
        prices: { SWRD: 50 },
        shares: { SWRD: 20 },
      },
    });
    expect(result.success).toBe(true);
  });

  it.each([
    ["a string", "500"],
    ["zero", 0],
    ["a negative number", -100],
    ["NaN", Number.NaN],
    ["Infinity", Infinity],
    ["too large", MAX_CONTRIBUTION + 1],
    ["missing", undefined],
  ])("rejects a contribution that is %s", (_label, contribution) => {
    const result = allocationRequestSchema.safeParse({ contribution });
    expect(result.success).toBe(false);
  });

  it("rejects negative position values", () => {
    const result = allocationRequestSchema.safeParse({
      contribution: 500,
      portfolio: { totalValue: 1000, positions: { SWRD: -1 } },
    });
    expect(result.success).toBe(false);
  });
});
