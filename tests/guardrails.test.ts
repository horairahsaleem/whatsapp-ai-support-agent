import { describe, expect, it } from "vitest";
import { enforceCataloguePrices } from "../src/server/guardrails.js";

describe("catalogue price guardrail", () => {
  it("leaves catalogue prices unchanged", () => {
    const result = enforceCataloguePrices("Stoneware Mug is $28 and the gift set is $84.");
    expect(result.rewritten).toBe(false);
    expect(result.text).toContain("$28");
    expect(result.text).toContain("$84");
  });

  it("rewrites prices that are not in the catalogue", () => {
    const result = enforceCataloguePrices("I can do the mug for $19 today.");
    expect(result.rewritten).toBe(true);
    expect(result.blockedPrices).toEqual([19]);
    expect(result.text).not.toContain("$19");
    expect(result.text).toMatch(/catalogue/i);
  });
});
