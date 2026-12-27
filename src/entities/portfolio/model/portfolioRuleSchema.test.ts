import { describe, expect, it } from "vitest";
import { portfolioRuleInputSchema } from "./portfolioRuleSchema";

const validRule = {
  symbol: "SWRD",
  name: "iShares Core MSCI World UCITS ETF",
  targetWeight: 0.6,
  price: 52.2,
};

describe("portfolioRuleInputSchema", () => {
  it("accepts a valid rule", () => {
    expect(portfolioRuleInputSchema.parse(validRule)).toEqual(validRule);
  });

  it("turns a missing price into null", () => {
    const { price: _price, ...withoutPrice } = validRule;
    expect(portfolioRuleInputSchema.parse(withoutPrice).price).toBeNull();
  });

  it.each([
    ["weight above 100%", { targetWeight: 1.3 }],
    ["negative weight", { targetWeight: -0.1 }],
    ["weight as a string", { targetWeight: "0.6" }],
    ["lowercase symbol", { symbol: "swrd" }],
    ["empty name", { name: "" }],
    ["zero price", { price: 0 }],
  ])("rejects %s", (_label, override) => {
    const result = portfolioRuleInputSchema.safeParse({
      ...validRule,
      ...override,
    });
    expect(result.success).toBe(false);
  });
});
