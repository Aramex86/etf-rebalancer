import { describe, expect, it } from "vitest";
import { isEmailAllowed, parseAllowedEmails } from "./authGate";

describe("parseAllowedEmails", () => {
  it("splits, trims, lowercases and drops empty entries", () => {
    expect(parseAllowedEmails(" A@x.com, ,b@Y.com ")).toEqual([
      "a@x.com",
      "b@y.com",
    ]);
  });

  it("returns an empty list when unset", () => {
    expect(parseAllowedEmails(undefined)).toEqual([]);
    expect(parseAllowedEmails("")).toEqual([]);
  });
});

describe("isEmailAllowed", () => {
  const allowed = ["owner@example.com"];

  it("allows a listed email, ignoring case", () => {
    expect(isEmailAllowed("Owner@Example.com", allowed)).toBe(true);
  });

  it("denies an unlisted email", () => {
    expect(isEmailAllowed("someone@example.com", allowed)).toBe(false);
  });

  it("denies everyone when the allow-list is empty", () => {
    expect(isEmailAllowed("owner@example.com", [])).toBe(false);
  });

  it("denies a missing email", () => {
    expect(isEmailAllowed(undefined, allowed)).toBe(false);
    expect(isEmailAllowed(null, allowed)).toBe(false);
  });
});
