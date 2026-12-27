import { describe, expect, it } from "vitest";
import {
  isSectionNamed,
  parseCsvLine,
  parseIbDate,
  parseLocalizedNumber,
} from "./ibCsv";

describe("parseCsvLine", () => {
  it("keeps commas inside quoted fields", () => {
    expect(parseCsvLine('Trades,Data,"2025-01-16, 10:01:12",20')).toEqual([
      "Trades",
      "Data",
      "2025-01-16, 10:01:12",
      "20",
    ]);
  });
});

describe("parseLocalizedNumber", () => {
  it.each([
    ["12 358,32", 12358.32],
    ["12,358.32", 12358.32],
    ["-1.25", -1.25],
    ["1,000", 1000],
  ])("parses %s", (input, expected) => {
    expect(parseLocalizedNumber(input)).toBeCloseTo(expected, 6);
  });

  it("returns null for empty values", () => {
    expect(parseLocalizedNumber("")).toBeNull();
    expect(parseLocalizedNumber("-")).toBeNull();
  });
});

describe("parseIbDate", () => {
  it.each([
    ["2025-01-15", "2025-01-15"],
    ["2025-01-15, 10:30:00", "2025-01-15"],
    ["20250115", "2025-01-15"],
    ["15.01.2025", "2025-01-15"],
  ])("normalizes %s", (input, expected) => {
    expect(parseIbDate(input)).toBe(expected);
  });

  it("returns null for unknown formats", () => {
    expect(parseIbDate("Jan 15")).toBeNull();
    expect(parseIbDate(undefined)).toBeNull();
  });
});

describe("isSectionNamed", () => {
  it("matches names regardless of case and punctuation", () => {
    expect(isSectionNamed("Deposits & Withdrawals", ["deposits withdrawals"])).toBe(true);
    expect(isSectionNamed("Trades", ["Dividends"])).toBe(false);
  });
});
