import type { FieldDef } from '../src/react';

export interface Sale {
  orderId: number;
  region: string;
  country: string;
  city: string;
  store: string;
  seller: string;
  category: string;
  product: string;
  channel: string;
  segment: string;
  date: Date;
  units: number;
  revenue: number;
  profit: number;
}

const places: Record<string, Record<string, string[]>> = {
  Asia: {
    India: ['Mumbai', 'Pune', 'Nagpur', 'Bengaluru', 'Delhi'],
    Japan: ['Tokyo', 'Osaka', 'Sapporo'],
    Singapore: ['Singapore'],
    Vietnam: ['Hanoi', 'Da Nang'],
  },
  Europe: {
    Germany: ['Berlin', 'Hamburg', 'München'],
    France: ['Paris', 'Lyon', 'Lille'],
    Spain: ['Madrid', 'Sevilla'],
    Sweden: ['Stockholm', 'Malmö'],
  },
  Americas: {
    Brazil: ['São Paulo', 'Recife'],
    Canada: ['Toronto', 'Montréal', 'Vancouver'],
    'United States': ['Austin', 'Boston', 'Chicago', 'Seattle'],
  },
  Africa: {
    Egypt: ['Cairo', 'Alexandria'],
    Kenya: ['Nairobi', 'Mombasa'],
    'South Africa': ['Cape Town', 'Durban'],
  },
};
const products: Record<string, [string, number][]> = {
  Furniture: [['Desk', 420], ['Chair', 180], ['Bookcase', 260], ['Lamp', 60]],
  Kitchen: [['Kettle', 45], ['Pan set', 130], ['Knife block', 95], ['Toaster', 55]],
  Outdoor: [['Tent', 310], ['Backpack', 120], ['Stove', 85], ['Headlamp', 35]],
  Textiles: [['Rug', 240], ['Curtains', 110], ['Blanket', 70]],
};
const channels = ['Store', 'Web', 'Phone', 'Partner'];
const segments = ['Consumer', 'Business', 'Public sector'];
const surnames = ['Adeyemi', 'Bauer', 'Costa', 'Deshmukh', 'Eriksson', 'Fontaine', 'Gupta', 'Hassan'];

/** Made-up sales, the same ones on every run. */
export function makeSales(count: number): Sale[] {
  let seed = 7;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // Squaring favours the first items, so that groups differ in size.
  const pick = <T,>(list: readonly T[]) => list[Math.floor(random() ** 1.5 * list.length)];
  const regions = Object.keys(places);
  const categories = Object.keys(products);
  const start = Date.UTC(2023, 0, 1);

  return Array.from({ length: count }, (_, i) => {
    const region = pick(regions);
    const country = pick(Object.keys(places[region]));
    const city = pick(places[region][country]);
    const category = pick(categories);
    const [product, price] = pick(products[category]);
    const units = 1 + Math.floor(random() * 8);
    const revenue = Math.round(units * price * (0.7 + random() * 0.5) * 100) / 100;
    return {
      orderId: 100000 + i,
      region,
      country,
      city,
      store: `${city} ${1 + Math.floor(random() * 4)}`,
      seller: pick(surnames),
      category,
      product,
      channel: pick(channels),
      segment: pick(segments),
      date: new Date(start + Math.floor(random() * 1096) * 86_400_000),
      units,
      revenue,
      profit: Math.round(revenue * (random() * 0.6 - 0.15) * 100) / 100,
    };
  });
}

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const currency = { style: 'currency', currency: 'USD', maximumFractionDigits: 0 } as const;

export const salesFields: FieldDef<Sale>[] = [
  { id: 'region', label: 'Region' },
  { id: 'country', label: 'Country' },
  { id: 'city', label: 'City' },
  { id: 'store', label: 'Store' },
  { id: 'seller', label: 'Seller' },
  { id: 'category', label: 'Category' },
  { id: 'product', label: 'Product' },
  { id: 'channel', label: 'Channel' },
  { id: 'segment', label: 'Segment' },
  { id: 'year', label: 'Year', type: 'string', accessor: (sale) => String(sale.date.getUTCFullYear()) },
  { id: 'quarter', label: 'Quarter', accessor: (sale) => `Q${Math.floor(sale.date.getUTCMonth() / 3) + 1}` },
  { id: 'month', label: 'Month', accessor: (sale) => months[sale.date.getUTCMonth()], order: months },
  { id: 'date', label: 'Date', type: 'date' },
  { id: 'orderId', label: 'Order ID', defaultAggregator: 'countDistinct' },
  { id: 'units', label: 'Units' },
  { id: 'revenue', label: 'Revenue', format: currency },
  { id: 'profit', label: 'Profit', format: currency },
];
