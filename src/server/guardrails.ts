import { CATALOGUE } from "./catalogue.js";

const ALLOWED_PRICES = new Set(CATALOGUE.map((product) => product.priceUsd));
const PRICE_PATTERN = /\$(\d+(?:\.\d{1,2})?)/g;

export interface GuardrailResult {
  text: string;
  rewritten: boolean;
  blockedPrices: number[];
}

export function enforceCataloguePrices(text: string): GuardrailResult {
  const blockedPrices: number[] = [];
  const rewritten = text.replace(PRICE_PATTERN, (match, raw: string) => {
    const price = Number(raw);
    if (ALLOWED_PRICES.has(price)) return match;
    blockedPrices.push(price);
    return "[catalogue price]";
  });

  if (blockedPrices.length === 0) {
    return { text, rewritten: false, blockedPrices };
  }

  return {
    text: `${rewritten} I can only quote prices from the current catalogue.`,
    rewritten: true,
    blockedPrices,
  };
}
