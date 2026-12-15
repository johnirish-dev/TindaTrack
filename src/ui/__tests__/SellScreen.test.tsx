/** Screen tests for building a sale. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { openStore, type Store } from '../../db/store';
import { memoryDb } from '../../db/testing/nodeDb';
import { SellScreen } from '../SellScreen';

// There is no camera in a test: this stand-in lets the test "show" it a barcode.
let showToCamera: (read: { data: string; type: string }) => void;
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [{ granted: true }, jest.fn()],
  CameraView: (props: { onBarcodeScanned: typeof showToCamera }) => {
    showToCamera = props.onBarcodeScanned;
    return null;
  },
}));
jest.mock('expo-audio', () => ({ useAudioPlayer: () => ({ seekTo: jest.fn(), play: jest.fn() }) }));
jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(), NotificationFeedbackType: {} }));

jest.setTimeout(30000);

const CODE = '4006381333931';
let id = 0;
let store: Store;

beforeEach(async () => {
  store = await openStore(memoryDb(), { newId: () => `id${(id += 1)}`, now: () => 1000 });
  await store.addProduct({
    name: 'Egg',
    category: 'Food',
    baseUnit: 'piece',
    lowStockQty: 0,
    units: [{ label: 'piece', baseQty: 1, priceCentavos: 900, quickButton: true, barcodes: [CODE] }],
  });
  await store.addProduct({
    name: 'Rice',
    category: 'Food',
    baseUnit: 'gram',
    lowStockQty: 0,
    units: [{ label: '1 kilo', baseQty: 1000, priceCentavos: 5500, quickButton: true }],
  });
});

async function open() {
  await render(<SellScreen store={store} focusKey={0} />);
  await screen.findByText('₱55 a kilo');
}

const checkout = () => fireEvent.press(screen.getByText(/^Checkout \(/));

async function scan(code = CODE, { stay = false } = {}) {
  await fireEvent.press(screen.getByText('Scan'));
  const read = { data: code, type: 'ean13' };
  await act(async () => showToCamera(read));
  await act(async () => showToCamera(read));
  // The camera stays open after a known item; close it unless asked not to.
  if (!stay && screen.queryByText('Done')) await fireEvent.press(screen.getByText('Done'));
}

test('a button adds one each tap, and the sale is still there after reopening', async () => {
  await open();
  await fireEvent.press(screen.getByText('Egg'));
  await fireEvent.press(screen.getByText('Egg'));
  expect(screen.getByLabelText('2 of Egg piece')).toBeTruthy();
  expect(screen.getByLabelText('Total ₱18')).toBeTruthy();

  await screen.unmount();
  await open();
  expect(screen.getByLabelText('Total ₱18')).toBeTruthy();
});

test('scanning adds once; the number is then typed', async () => {
  await open();
  await scan();
  await scan();
  expect(screen.getByLabelText('Total ₱9')).toBeTruthy();
  expect(screen.getByText(/already in the sale/)).toBeTruthy();

  await checkout();
  await fireEvent.changeText(screen.getByLabelText('How many Egg piece'), '12');
  expect(screen.getByLabelText('Total ₱108')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Remove one Egg piece'));
  expect(screen.getByLabelText('Total ₱99')).toBeTruthy();
});

test('loose goods can be sold by any weight or peso amount', async () => {
  await open();
  await fireEvent.press(screen.getByText('Rice'));
  await fireEvent.changeText(screen.getByLabelText('Other kilos'), '3/4');
  await fireEvent.press(screen.getByLabelText('Add Other kilos'));
  expect(screen.getByLabelText('Total ₱41')).toBeTruthy();

  await fireEvent.press(screen.getByText('Rice'));
  await fireEvent.press(screen.getByText('By pesos'));
  await fireEvent.changeText(screen.getByLabelText('Peso amount'), '20');
  await fireEvent.press(screen.getByLabelText('Add Peso amount'));
  expect(screen.getByLabelText('Total ₱61')).toBeTruthy();
});

test('a new barcode is quick-added and goes straight into the sale', async () => {
  await open();
  await scan('9780306406157');
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Pen');
  await fireEvent.changeText(screen.getByLabelText('Price'), '12');
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByLabelText('Total ₱12')).toBeTruthy();
});

test('a box barcode with no price asks before selling anything', async () => {
  await store.addProduct({
    name: 'Soap',
    category: 'Home',
    baseUnit: 'piece',
    lowStockQty: 0,
    units: [
      { label: 'piece', baseQty: 1, priceCentavos: 2000 },
      { label: 'box', baseQty: 12, isSale: false, barcodes: ['9780306406157'] },
    ],
  });
  await open();
  await scan('9780306406157');
  expect(screen.getByText(/no selling price/)).toBeTruthy();
  expect(screen.getByLabelText('Total ₱0')).toBeTruthy();
});

const stockOf = async (name: string) => (await store.listProducts()).find((p) => p.name === name)?.stock;

test('scan, Checkout, then Exact sells in three taps, and an undo puts the stock back', async () => {
  await open();
  await scan(CODE, { stay: true });
  expect(screen.getByText('Added Egg')).toBeTruthy();
  await fireEvent.press(screen.getByText('Checkout ₱9'));
  await fireEvent.press(screen.getByText('Exact cash'));
  expect(await screen.findByText('Change ₱0')).toBeTruthy();
  expect(screen.getByText(/Please count: Egg/)).toBeTruthy();
  expect(await stockOf('Egg')).toBe(-1);
  expect(await store.getSetting('cart')).toBe('[]');

  await fireEvent.press(screen.getByText('Undo this sale'));
  await fireEvent.press(screen.getByText('Customer cancelled'));
  expect(await screen.findByText(/The sale was undone/)).toBeTruthy();
  expect(await stockOf('Egg')).toBe(0);
  // The items are back, ready to be corrected.
  expect(screen.getByLabelText('Total ₱9')).toBeTruthy();
});

test('cash shows the change and saves the seller name', async () => {
  await store.setSetting('sellerName', 'Ana');
  await open();
  await scan();
  await checkout();
  await fireEvent.press(screen.getByText('Cash'));
  await fireEvent.changeText(screen.getByLabelText('Other amount'), '5');
  expect(screen.getByText('Not enough cash')).toBeTruthy();
  await fireEvent.press(screen.getByText('₱20'));

  expect(await screen.findByText('Change ₱11')).toBeTruthy();
  expect(await store.recentSales()).toMatchObject([{ totalCentavos: 900, userName: 'Ana', items: '1 × Egg (piece)' }]);
});

test('utang adds a new customer and asks before saving', async () => {
  await open();
  await scan();
  await checkout();
  await fireEvent.press(screen.getByText('Utang'));
  await fireEvent.changeText(screen.getByLabelText('Customer name'), 'Demo Suki');
  await fireEvent.press(screen.getByText('Add new customer "Demo Suki"'));
  // Nothing is stored until the yes.
  expect(await store.listSuki()).toEqual([]);
  expect(await screen.findByText("Put ₱9 on Demo Suki's utang?")).toBeTruthy();
  await fireEvent.press(screen.getByText('Yes, save as utang'));
  expect(await screen.findByText('Utang saved · ₱9')).toBeTruthy();
  expect(screen.queryByText(/Demo Suki/)).toBeNull();

  expect(await store.listSuki()).toMatchObject([{ name: 'Demo Suki', owedCentavos: 900 }]);

  // The list shows names only; the amount appears after picking one.
  await scan();
  await checkout();
  await fireEvent.press(screen.getByText('Utang'));
  await screen.findByText('Demo Suki');
  expect(screen.queryByText(/owes/i)).toBeNull();
  await fireEvent.press(screen.getByText('Demo Suki'));
  expect(screen.getByText('Owes ₱9 now, ₱18 after this.')).toBeTruthy();
});

test('pressing Exact twice at once saves one sale, and the next scan starts fresh', async () => {
  await open();
  await scan();
  await checkout();
  const exact = screen.getByText('Exact cash');
  await act(async () => {
    void fireEvent.press(exact);
    void fireEvent.press(exact);
  });
  expect(await screen.findByText('Change ₱0')).toBeTruthy();
  expect(await store.recentSales()).toHaveLength(1);
  expect(await stockOf('Egg')).toBe(-1);

  await scan();
  expect(screen.queryByText('Change ₱0')).toBeNull();
  expect(screen.getByLabelText('Total ₱9')).toBeTruthy();
});

test('mixed candies are priced together, under their category, in one box', async () => {
  const add = (name: string, pricing: { groupId?: string; name: string; deals: [number, number][] }) =>
    store.addProduct({
      name,
      category: 'Candy',
      baseUnit: 'piece',
      lowStockQty: 0,
      units: [{ label: 'piece', baseQty: 1, priceCentavos: 200, quickButton: true }],
      pricing,
    });
  const deals: [number, number][] = [
    [1, 200],
    [3, 500],
  ];
  await add('Mint', { name: 'Candy', deals });
  await add('Fruit', { groupId: (await store.listPriceGroups())[0].id, name: 'Candy', deals });
  await open();
  expect(screen.getAllByText('₱2 · 3 for ₱5')).toHaveLength(2);
  for (let i = 0; i < 4; i++) await fireEvent.press(screen.getByLabelText(i ? 'More Mint piece' : 'Add Mint'));
  for (let i = 0; i < 3; i++) await fireEvent.press(screen.getByLabelText(i ? 'More Fruit piece' : 'Add Fruit'));
  expect(screen.getByLabelText('Total ₱12')).toBeTruthy();
  await checkout();
  expect(screen.getByText('7 pieces')).toBeTruthy();
  expect(screen.getByText('2 × 3 for ₱5 + 1 × ₱2')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Remove one Fruit piece'));
  expect(screen.getByText('6 pieces')).toBeTruthy();
  expect(screen.getByText('2 × 3 for ₱5')).toBeTruthy();
  await fireEvent.press(screen.getByText('Exact cash'));
  expect(await screen.findByText(/Sale of ₱10 saved/)).toBeTruthy();
  const [sale] = await store.recentSales();
  const lines = await store.saleLines(sale.id);
  expect(lines.reduce((sum, line) => sum + line.totalCentavos, 0)).toBe(1000);
});

const DEALS: [number, number][] = [
  [1, 200],
  [3, 500],
];

test('a group candy with a pack size keeps its deal after choosing the size', async () => {
  await store.addProduct({
    name: 'Mint',
    category: 'Candy',
    baseUnit: 'piece',
    lowStockQty: 0,
    units: [
      { label: 'piece', baseQty: 1, priceCentavos: 200 },
      { label: 'pack', baseQty: 50, priceCentavos: 8000 },
    ],
    pricing: { name: 'Candy', deals: DEALS },
  });
  await open();
  await fireEvent.changeText(screen.getByPlaceholderText('Search'), 'Mint');
  await fireEvent.press(screen.getByText('Mint'));
  await fireEvent.press(screen.getByText('piece · ₱2'));
  await fireEvent.press(screen.getByLabelText('More Mint piece'));
  await fireEvent.press(screen.getByLabelText('More Mint piece'));
  expect(screen.getByLabelText('Total ₱5')).toBeTruthy();
});

test('a group spread over two categories has one box', async () => {
  const add = (name: string, category: string, groupId?: string) =>
    store.addProduct({
      name,
      category,
      baseUnit: 'piece',
      lowStockQty: 0,
      units: [{ label: 'piece', baseQty: 1, priceCentavos: 200, quickButton: true }],
      pricing: { groupId, name: 'Sweets', deals: DEALS },
    });
  await add('Mint', 'Candy');
  await add('Biscuit', 'Food', (await store.listPriceGroups())[0].id);
  await open();
  await fireEvent.press(screen.getByLabelText('Add Mint'));
  await fireEvent.press(screen.getByLabelText('Add Biscuit'));
  await checkout();
  expect(screen.getAllByText('Sweets, 2 pieces')).toHaveLength(1);
  expect(screen.getAllByLabelText('Remove one Biscuit piece')).toHaveLength(1);
});

test('sold by piece or by the kilo: the panel asks once, then + repeats the last choice', async () => {
  await store.addProduct({
    name: 'Hotdog',
    category: 'Food',
    baseUnit: 'piece',
    lowStockQty: 0,
    tracking: 'check',
    units: [
      { label: 'piece', baseQty: 1, priceCentavos: 800 },
      { label: 'kilo', baseQty: 1, priceCentavos: 18000, separate: true, anyAmount: true },
    ],
  });
  await open();
  expect(screen.getByText('₱8 · ₱180 a kilo')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Add Hotdog'));
  await fireEvent.press(screen.getByText('piece · ₱8'));
  await fireEvent.press(screen.getByText('Hotdog'));
  await fireEvent.press(screen.getByText('By kilo'));
  await fireEvent.changeText(screen.getByLabelText('How many kilo'), '1/2');
  await fireEvent.press(screen.getByLabelText('Add by kilo'));
  expect(screen.getByLabelText('Total ₱98')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('More Hotdog'));
  expect(screen.getByLabelText('Total ₱188')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Less Hotdog'));
  await fireEvent.press(screen.getByLabelText('Less Hotdog'));
  expect(screen.getByLabelText('Total ₱8')).toBeTruthy();
});
