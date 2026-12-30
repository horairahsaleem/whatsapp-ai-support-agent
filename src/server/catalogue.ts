import type { Product } from "../shared/types.js";

export const SHOP_NAME = "Cedar & Clay";

export const CATALOGUE: Product[] = [
  {
    sku: "CC-MUG-01",
    name: "Cedar Mug",
    priceUsd: 28,
    stock: 14,
    summary: "A 300 ml stoneware mug with a cedar-ash glaze.",
    summaryUr: "300 ml stoneware mug, cedar-ash glaze ke saath.",
    imagePath: "/products/cc-mug-01.svg",
    aliases: ["mug", "cup", "cedar mug", "pyala"],
  },
  {
    sku: "CC-BWL-02",
    name: "Clay Serving Bowl",
    priceUsd: 46,
    stock: 6,
    summary: "A wide serving bowl for fruit, bread, or a shared meal.",
    summaryUr: "Phal, roti ya shared meal ke liye wide serving bowl.",
    imagePath: "/products/cc-bwl-02.svg",
    aliases: ["bowl", "serving bowl", "clay bowl", "katora"],
  },
  {
    sku: "CC-VAS-03",
    name: "Wick Bud Vase",
    priceUsd: 32,
    stock: 0,
    summary: "A narrow bud vase for one or two stems.",
    summaryUr: "Ek ya do phoolon ke liye narrow bud vase.",
    imagePath: "/products/cc-vas-03.svg",
    aliases: ["vase", "bud vase", "wick vase", "guldan"],
  },
  {
    sku: "CC-PLT-04",
    name: "Hearth Dinner Plate",
    priceUsd: 24,
    stock: 22,
    summary: "A 27 cm dinner plate with a warm rim.",
    summaryUr: "27 cm dinner plate, garam rang ke rim ke saath.",
    imagePath: "/products/cc-plt-04.svg",
    aliases: ["plate", "dinner plate", "hearth plate", "thaali"],
  },
  {
    sku: "CC-PLN-05",
    name: "Loom Planter",
    priceUsd: 38,
    stock: 9,
    summary: "A small planter with a drainage hole and saucer.",
    summaryUr: "Chhota planter, drainage hole aur saucer ke saath.",
    imagePath: "/products/cc-pln-05.svg",
    aliases: ["planter", "plant pot", "loom planter", "gamla"],
  },
  {
    sku: "CC-GFT-06",
    name: "Hearth Gift Set",
    priceUsd: 84,
    stock: 4,
    summary: "Two Cedar Mugs and two Hearth Dinner Plates, boxed.",
    summaryUr: "Do Cedar Mugs aur do Hearth Dinner Plates, box mein.",
    imagePath: "/products/cc-gft-06.svg",
    aliases: ["gift", "gift set", "hearth set", "tohfa"],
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
