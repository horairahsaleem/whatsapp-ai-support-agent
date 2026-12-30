import type { Product } from "../shared/types.js";

export const PRODUCT_NAME = "Relay";
export const PRODUCT_TAGLINE = "WhatsApp support and lead qualification";

export const CATALOGUE: Product[] = [
  {
    sku: "ST-MUG-01",
    name: "Stoneware Mug",
    priceUsd: 28,
    stock: 14,
    summary: "A 300 ml stoneware mug with a matte glaze.",
    summaryUr: "300 ml stoneware mug, matte glaze ke saath.",
    imagePath: "/products/st-mug-01.svg",
    aliases: ["mug", "cup", "stoneware mug", "pyala"],
  },
  {
    sku: "ST-BWL-02",
    name: "Serving Bowl",
    priceUsd: 46,
    stock: 6,
    summary: "A wide serving bowl for fruit, bread, or a shared meal.",
    summaryUr: "Phal, roti ya shared meal ke liye wide serving bowl.",
    imagePath: "/products/st-bwl-02.svg",
    aliases: ["bowl", "serving bowl", "katora"],
  },
  {
    sku: "ST-VAS-03",
    name: "Bud Vase",
    priceUsd: 32,
    stock: 0,
    summary: "A narrow bud vase for one or two stems.",
    summaryUr: "Ek ya do phoolon ke liye narrow bud vase.",
    imagePath: "/products/st-vas-03.svg",
    aliases: ["vase", "bud vase", "guldan"],
  },
  {
    sku: "ST-PLT-04",
    name: "Dinner Plate",
    priceUsd: 24,
    stock: 22,
    summary: "A 27 cm dinner plate with a reinforced rim.",
    summaryUr: "27 cm dinner plate, reinforced rim ke saath.",
    imagePath: "/products/st-plt-04.svg",
    aliases: ["plate", "dinner plate", "thaali"],
  },
  {
    sku: "ST-PLN-05",
    name: "Planter",
    priceUsd: 38,
    stock: 9,
    summary: "A small planter with a drainage hole and saucer.",
    summaryUr: "Chhota planter, drainage hole aur saucer ke saath.",
    imagePath: "/products/st-pln-05.svg",
    aliases: ["planter", "plant pot", "gamla"],
  },
  {
    sku: "ST-GFT-06",
    name: "Table Gift Set",
    priceUsd: 84,
    stock: 4,
    summary: "Two stoneware mugs and two dinner plates, boxed.",
    summaryUr: "Do stoneware mugs aur do dinner plates, box mein.",
    imagePath: "/products/st-gft-06.svg",
    aliases: ["gift", "gift set", "table set", "tohfa"],
  },
];

export function findProduct(query: string): Product | undefined {
  const needle = query.trim().toLowerCase();
  if (!needle) return undefined;
  return CATALOGUE.find(
    (product) =>
      product.sku.toLowerCase() === needle ||
      product.name.toLowerCase() === needle ||
      product.aliases.some((alias) => needle.includes(alias) || alias.includes(needle)),
  );
}

export function searchCatalogue(query: string): Product[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return CATALOGUE;
  const matches = CATALOGUE.filter((product) => {
    const haystack = [product.sku, product.name, product.summary, ...product.aliases]
      .join(" ")
      .toLowerCase();
    return needle
      .split(/\s+/)
      .filter(Boolean)
      .some((token) => haystack.includes(token));
  });
  return matches.length > 0 ? matches : CATALOGUE;
}

export function getProduct(sku: string): Product | undefined {
  return CATALOGUE.find((product) => product.sku === sku);
}
