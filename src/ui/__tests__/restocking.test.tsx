/** Screen tests: buying and counting change stock only when saved. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { openStore, type Store } from '../../db/store';
import { memoryDb } from '../../db/testing/nodeDb';
import { BuyScreen } from '../BuyScreen';
import { CountDrawer } from '../CountDrawer';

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

let id = 0;
let store: Store;
let productId: string;

beforeEach(async () => {
  store = await openStore(memoryDb(), { newId: () => `id${(id += 1)}`, now: () => 1000 });
  productId = await store.addProduct({
    name: 'Egg',
    category: 'Food',
    baseUnit: 'piece',
    lowStockQty: 0,
    units: [{ label: 'tray', baseQty: 30, priceCentavos: 25000, isPurchase: true, barcodes: ['4006381333931'] }],
    opening: { qty: 6, paidCentavos: 4200 },
  });
});

async function scan(data: string) {
  const read = { data, type: 'ean13' };
  await act(async () => showToCamera(read));
  await act(async () => showToCamera(read));
}

const stock = async () => (await store.listProducts())[0].stock;

async function start() {
  const view = await render(<BuyScreen store={store} onDone={jest.fn()} />);
  await fireEvent.changeText(await screen.findByLabelText('Budget'), '1000');
  await fireEvent.press(screen.getByText('Show what to buy'));
  return view;
}

async function scanEgg() {
  await fireEvent.press(await screen.findByText('Scan'));
  await scan('4006381333931');
}

test('a scanned pack is saved only on Finish, and a low price is pointed out', async () => {
  await start();
  await scanEgg();
  await fireEvent.press(await screen.findByLabelText('More packs'));
  await fireEvent.changeText(screen.getByLabelText('Total paid'), '500');
  expect(screen.getByText('You get 60 pieces')).toBeTruthy();
  await fireEvent.press(screen.getByText('Confirm'));
  expect(await screen.findByText('60 pieces · paid ₱500')).toBeTruthy();
  expect(screen.getByText('Left ₱500')).toBeTruthy();
  expect(await stock()).toBe(6);

  await fireEvent.press(screen.getByText('Finish'));
  expect(await screen.findByText('Added to your stock · ₱500')).toBeTruthy();
  expect(await stock()).toBe(66);
  // A tray now costs about ₱246 and sells at ₱250.
  expect(await screen.findByText('These prices now leave under 10% profit')).toBeTruthy();
  expect((await store.getProduct(productId)).units[0].priceCentavos).toBe(25000);
});

test('a smaller pack than usual is saved as bought', async () => {
  await start();
  await scanEgg();
  await fireEvent.changeText(await screen.findByLabelText('Pieces in each pack'), '10');
  await fireEvent.changeText(screen.getByLabelText('Total paid'), '90');
  await fireEvent.press(screen.getByText('Confirm'));
  await fireEvent.press(await screen.findByText('Finish'));
  expect(await screen.findByText(/Added to your stock/)).toBeTruthy();
  expect(await stock()).toBe(16);
  expect((await store.outlook())[0].usualQty).toBe(30);
});

test('a picked item is still there after leaving', async () => {
  const first = await start();
  await fireEvent.press(await screen.findByText('Add other item'));
  await fireEvent.press(await screen.findByText('Egg'));
  await fireEvent.changeText(await screen.findByLabelText('Total paid'), '200');
  await fireEvent.press(screen.getByText('Confirm'));
  await first.unmount();

  await render(<BuyScreen store={store} onDone={jest.fn()} />);
  expect(await screen.findByText('30 pieces · paid ₱200')).toBeTruthy();
  expect(await stock()).toBe(6);
});

test('a count saves what was seen, zero included', async () => {
  const saved = jest.fn();
  await render(
    <CountDrawer
      store={store}
      product={{ id: productId, name: 'Egg', baseUnit: 'piece', stock: 6 }}
      onSaved={saved}
      onClose={jest.fn()}
    />,
  );
  await fireEvent.changeText(screen.getByLabelText('How many pieces do you see?'), '0');
  await fireEvent.press(screen.getByText('Save count'));
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(await stock()).toBe(0);
});

test('changing the budget keeps what was bought and spends only what is left', async () => {
  await store.addProduct({
    name: 'Soap',
    category: 'Home',
    baseUnit: 'piece',
    lowStockQty: 5,
    units: [{ label: 'piece', baseQty: 1, priceCentavos: 2000 }],
    cost: { paidCentavos: 10000, forQty: 1 },
  });
  await start();
  await scanEgg();
  await fireEvent.changeText(await screen.findByLabelText('Total paid'), '950');
  await fireEvent.press(screen.getByText('Confirm'));
  await fireEvent.press(await screen.findByText('Change'));
  await fireEvent.press(screen.getByText('Show what to buy'));
  expect(await screen.findByText('30 pieces · paid ₱950')).toBeTruthy();
  // Only ₱50 is left, so the ₱100 soap does not fit.
  expect(screen.queryByText('Soap')).toBeNull();
});

test('new products without a barcode can be added one after another', async () => {
  await start();
  for (const name of ['Candy', 'Gum']) {
    await fireEvent.press(await screen.findByText('Add other item'));
    await fireEvent.press(await screen.findByText('New product'));
    await fireEvent.changeText(await screen.findByLabelText('Name'), name);
    await fireEvent.changeText(screen.getByLabelText('Price'), '2');
    await fireEvent.press(screen.getByText('Save'));
    await fireEvent.changeText(await screen.findByLabelText('Pieces in each pack'), '50');
    await fireEvent.changeText(screen.getByLabelText('Total paid'), '60');
    await fireEvent.press(screen.getByText('Confirm'));
  }
  await fireEvent.press(await screen.findByText('Finish'));
  expect(await screen.findByText('Added to your stock · ₱120')).toBeTruthy();
  expect((await store.listProducts()).map((p) => p.stock).sort((a, b) => a - b)).toEqual([6, 50, 50]);
});

test('"Always this size" makes the changed size the usual one', async () => {
  await start();
  await scanEgg();
  await fireEvent.changeText(await screen.findByLabelText('Pieces in each pack'), '10');
  await fireEvent.press(screen.getByText('Always this size'));
  await fireEvent.changeText(screen.getByLabelText('Total paid'), '90');
  await fireEvent.press(screen.getByText('Confirm'));
  await fireEvent.press(await screen.findByText('Finish'));
  expect(await screen.findByText(/Added to your stock/)).toBeTruthy();
  expect((await store.outlook())[0].usualQty).toBe(10);
});

test('what the family marked is bought from its own list, with or without the amount', async () => {
  const rice = await store.addProduct({
    name: 'Rice',
    category: 'Food',
    baseUnit: 'gram',
    lowStockQty: 0,
    tracking: 'check',
    units: [{ label: '1 kilo', baseQty: 1000, priceCentavos: 5500 }],
  });
  await store.markStock(rice, 'low');
  await start();
  expect(await screen.findByText('Marked by the family')).toBeTruthy();
  await fireEvent.press(screen.getByText('Rice'));
  await fireEvent.changeText(screen.getByLabelText('Total paid, if you know it'), '440');
  await fireEvent.changeText(screen.getByLabelText('How much did you buy'), '10');
  await fireEvent.press(screen.getByText('Bought'));
  expect(screen.getByText('Bought · paid ₱440')).toBeTruthy();
  expect(screen.getByText('Spent ₱440')).toBeTruthy();
  await fireEvent.press(screen.getByText('Finish'));
  expect(await screen.findByText('Added to your stock · ₱440')).toBeTruthy();
  const product = await store.getProduct(rice);
  expect(product.mark).toBe('ok');
  expect(product.inventory.unitCentavos / product.inventory.unitQty).toBe(4.4);
});

test('the stock panel records what the family took', async () => {
  const saved = jest.fn();
  const product = (await store.listProducts())[0];
  await render(<CountDrawer store={store} product={product} onSaved={saved} onClose={jest.fn()} />);
  await fireEvent.press(screen.getByLabelText('More'));
  await fireEvent.press(screen.getByText('Save what we took'));
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect(await stock()).toBe(4);
});

test('a checked item is only marked, with no number to type', async () => {
  await store.updateProduct(productId, {
    name: 'Egg',
    category: 'Food',
    baseUnit: 'piece',
    lowStockQty: 0,
    tracking: 'check',
    units: [{ label: 'piece', baseQty: 1, priceCentavos: 900 }],
  });
  const saved = jest.fn();
  const product = (await store.listProducts())[0];
  await render(<CountDrawer store={store} product={product} onSaved={saved} onClose={jest.fn()} />);
  expect(screen.queryByLabelText('How many pieces do you see?')).toBeNull();
  await fireEvent.press(screen.getByText('Out'));
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect((await store.listProducts())[0].mark).toBe('out');
});

const greens = (name: string, extra: object = {}) =>
  store.addProduct({
    name,
    category: 'Vegetables',
    baseUnit: 'piece',
    lowStockQty: 0,
    tracking: 'check',
    units: [{ label: 'tali', baseQty: 1, priceCentavos: 1000 }],
    ...extra,
  });

test('grown items are never listed to buy, and a buy without the amount only takes the mark away', async () => {
  const grown = await greens('Kangkong', { source: 'grown' });
  const bought = await greens('Pechay');
  await store.markStock(grown, 'low');
  await store.markStock(bought, 'out');
  await start();
  await screen.findByText('Pechay');
  expect(screen.queryByText('Kangkong')).toBeNull();
  await fireEvent.press(screen.getByText('Pechay'));
  await fireEvent.changeText(screen.getByLabelText('Total paid, if you know it'), '50');
  await fireEvent.press(screen.getByText('Bought'));
  await fireEvent.press(screen.getByText('Finish'));
  expect(await screen.findByText('Bought · ₱50')).toBeTruthy();
  expect((await store.listProducts()).find((p) => p.id === bought)!.mark).toBe('ok');
  expect(await store.recentRestocks()).toEqual([]);
});
