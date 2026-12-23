import { describe, it, expect } from "vitest";
import { formatMoney, formatSignedMoney } from "./money";

describe("formatMoney", () => {
  it("shows cents and thousands separators", () => {
    expect(formatMoney(1350)).toBe("€1,350.00");
    expect(formatMoney(15.8333)).toBe("€15.83");
    expect(formatMoney(-12)).toBe("-€12.00");
  });

  it("never shows a negative zero", () => {
    expect(formatMoney(-0)).toBe("€0.00");
    expect(formatMoney(-0.001)).toBe("€0.00");
  });
});

describe("formatSignedMoney", () => {
  it("marks both directions, and leaves zero unsigned", () => {
    expect(formatSignedMoney(20)).toBe("+€20.00");
    expect(formatSignedMoney(-20)).toBe("-€20.00");
    expect(formatSignedMoney(0.001)).toBe("€0.00");
  });
});
