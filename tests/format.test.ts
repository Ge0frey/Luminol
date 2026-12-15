import { describe, expect, it } from "vitest";
import { pct, price, usd } from "@/lib/format";

describe("numbers on screen", () => {
  it("writes tiny prices with a count of zeros instead of an exponent", () => {
    expect(price(1.75e-9)).toBe("$0.0₈175");
    expect(price(0.00009)).toBe("$0.0₄9");
    expect(price(0.000123)).toBe("$0.000123");
    expect(price(0.01234)).toBe("$0.0123");
    expect(price(1234.5)).toBe("$1,234.5");
    expect(price(null)).toBe("no price");
  });
  it("puts the minus sign before the dollar sign", () => {
    expect(usd(-641768)).toBe("-$641,768");
    expect(usd(-25.5)).toBe("-$25.50");
    expect(usd(18594.4)).toBe("$18,594");
    expect(usd(0)).toBe("$0");
  });
  it("keeps small shares readable", () => {
    expect(pct(35)).toBe("35%");
    expect(pct(0.0412)).toBe("0.041%");
    expect(pct(81.6)).toBe("81.6%");
  });
});
