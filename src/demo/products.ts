/**
 * Made-up products for trying the app. Prices are rough estimates, not real
 * price lists. Money is in centavos; loose goods are counted in grams.
 */
import type { NewProduct, NewUnit } from '../db/store';

export type DemoProduct = {
  product: Omit<NewProduct, 'opening'>;
  /** What one purchase pack holds and costs. */
  packLabel: string;
  packQty: number;
  packCost: number;
  /** About how many sales of it happen in a day. */
  salesPerDay: number;
};

type Extra = { quick?: boolean };

/** Sold by the piece, bought by the pack. */
function piece(
  name: string,
  category: string,
  price: number,
  packLabel: string,
  packQty: number,
  packCost: number,
  salesPerDay: number,
  { quick = false }: Extra = {},
): DemoProduct {
  return {
    product: {
      name,
      category,
      baseUnit: 'piece',
      lowStockQty: Math.ceil(salesPerDay * 2),
      units: [
        { label: 'piraso', baseQty: 1, priceCentavos: price, quickButton: quick },
        { label: packLabel, baseQty: packQty, isSale: false, isPurchase: true },
      ],
    },
    packLabel,
    packQty,
    packCost,
    salesPerDay,
  };
}

function loose(name: string, sizes: NewUnit[], packLabel: string, packQty: number, packCost: number, salesPerDay: number): DemoProduct {
  return {
    product: {
      name,
      category: 'Tingi',
      baseUnit: 'gram',
      lowStockQty: 1000,
      units: [
        ...sizes.map((size) => ({ ...size, quickButton: true })),
        { label: packLabel, baseQty: packQty, isSale: false, isPurchase: true },
      ],
    },
    packLabel,
    packQty,
    packCost,
    salesPerDay,
  };
}

const size = (label: string, baseQty: number, priceCentavos: number) => ({ label, baseQty, priceCentavos });

export const DEMO_PRODUCTS: DemoProduct[] = [
  loose('Bigas', [size('1/4 kilo', 250, 1500), size('1/2 kilo', 500, 2800), size('1 kilo', 1000, 5500)], 'sako 25 kilo', 25000, 120000, 12),
  loose('Asukal', [size('1/4 kilo', 250, 2500), size('1 kilo', 1000, 9500)], '5 kilo', 5000, 40000, 5),
  loose('Mantika', [size('5 pesos', 30, 500), size('10 pesos', 50, 1000), size('1/4 kilo', 240, 3500), size('1 kilo', 1000, 13500)], '5 kilo', 5000, 52500, 9),
  piece('Itlog', 'Pagkain', 900, 'tray 30', 30, 22500, 14, { quick: true }),
  piece('Yelo', 'Inumin', 500, '20 piraso', 20, 6000, 8, { quick: true }),
  piece('Pandesal', 'Pagkain', 300, '50 piraso', 50, 10000, 10, { quick: true }),
  piece('Yosi (stick)', 'Sigarilyo', 900, 'kaha 20', 20, 14000, 12, { quick: true }),
  piece('Lucky Me Pancit Canton', 'Pagkain', 1600, 'box 12', 12, 15600, 7),
  piece('Lucky Me Beef Noodles', 'Pagkain', 1200, 'box 12', 12, 11400, 4),
  piece('Sardinas', 'De lata', 2800, '6 lata', 6, 14400, 3),
  piece('Corned beef', 'De lata', 4200, '6 lata', 6, 21600, 1),
  piece('Meat loaf', 'De lata', 3200, '6 lata', 6, 16200, 1),
  piece('Kape 3-in-1', 'Inumin', 1000, 'pack 30', 30, 22500, 9),
  piece('Gatas sachet', 'Inumin', 1400, 'pack 12', 12, 13800, 3),
  piece('Choco drink sachet', 'Inumin', 1100, 'pack 12', 12, 10800, 2),
  piece('Softdrinks maliit', 'Inumin', 1800, 'case 24', 24, 33600, 8),
  piece('Softdrinks 1.5L', 'Inumin', 7500, 'case 12', 12, 75000, 2),
  piece('Tubig 500ml', 'Inumin', 1500, '24 bote', 24, 21600, 3),
  piece('Juice powder', 'Inumin', 1300, 'pack 12', 12, 12600, 2),
  piece('Toyo sachet', 'Panimpla', 800, 'pack 24', 24, 14400, 3),
  piece('Suka sachet', 'Panimpla', 700, 'pack 24', 24, 12000, 2),
  piece('Asin pack', 'Panimpla', 500, '20 pack', 20, 7000, 2),
  piece('Seasoning sachet', 'Panimpla', 200, 'pack 50', 50, 7000, 8),
  piece('Shampoo sachet', 'Panligo', 800, 'dosena 12', 12, 7800, 4),
  piece('Sabon panligo', 'Panligo', 2200, '6 piraso', 6, 11400, 1),
  piece('Toothpaste sachet', 'Panligo', 1200, 'dosena 12', 12, 11400, 1),
  piece('Detergent powder sachet', 'Panlaba', 900, 'dosena 12', 12, 8400, 5),
  piece('Fabric conditioner sachet', 'Panlaba', 800, 'dosena 12', 12, 7200, 3),
  piece('Biskwit', 'Meryenda', 800, 'pack 10', 10, 6500, 6),
  piece('Chichirya', 'Meryenda', 1000, '20 piraso', 20, 15600, 5),
  piece('Kendi', 'Meryenda', 100, '50 piraso', 50, 3500, 15),
];
