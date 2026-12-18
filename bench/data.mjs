export const ROWS = ['region', 'country', 'city', 'store', 'seller'];
export const COLUMNS = ['year', 'quarter'];
export const VALUE = 'revenue';

/** 100,000 made-up sales, the same ones on every run: 5 row levels, 2 column levels. */
export function makeData(count = 100_000) {
  let seed = 7;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = (n) => Math.floor(random() * n);
  return Array.from({ length: count }, () => {
    const region = pick(4);
    const country = pick(4);
    const city = pick(5);
    return {
      region: `Region ${region}`,
      country: `Country ${region}${country}`,
      city: `City ${region}${country}${city}`,
      store: `Store ${region}${country}${city}${pick(4)}`,
      seller: `Seller ${pick(12)}`,
      year: 2023 + pick(3),
      quarter: `Q${1 + pick(4)}`,
      revenue: Math.round(random() * 100_000), // whole numbers, so that totals can be compared exactly
    };
  });
}
