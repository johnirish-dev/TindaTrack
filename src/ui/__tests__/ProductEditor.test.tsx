/** Screen tests: type and tap as a person would, then check what was saved. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { openStore, type Store } from '../../db/store';
import { memoryDb } from '../../db/testing/nodeDb';
import { ProductEditor } from '../ProductEditor';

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

// The first screen to load is slow on this computer.
jest.setTimeout(30000);

let id = 0;
let store: Store;
const done = jest.fn();

beforeEach(async () => {
  done.mockClear();
  store = await openStore(memoryDb(), { newId: () => `id${(id += 1)}`, now: () => 1000 });
});

const type = (label: string, text: string) => fireEvent.changeText(screen.getByLabelText(label), text);

test('adds a product, using a profit button for the price', async () => {
  await render(<ProductEditor store={store} onDone={done} />);
  await type('Name', 'Noodles');
  await type('Total amount paid', '150');
  await type('For how many pieces', '12');
  await fireEvent.press(screen.getByText('+20% ₱15'));
  await type('Stock now (pieces)', '12');
  await fireEvent.press(screen.getByText('Show as a button on Benta'));
  await fireEvent.press(screen.getByText('Save'));

  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(await store.listProducts()).toMatchObject([{ name: 'Noodles', priceCentavos: 1500, stock: 12 }]);
  expect(await store.listSellUnits()).toMatchObject([{ quickButton: 1 }]);
});

test('warns below cost, and says what is missing without saving', async () => {
  await render(<ProductEditor store={store} onDone={done} />);
  await type('Total amount paid', '150');
  await type('For how many pieces', '12');
  await type('Price', '10');
  expect(screen.getByText('Below cost!')).toBeTruthy();
  await fireEvent.press(screen.getByText('Save'));

  expect(await screen.findByText('Enter a name')).toBeTruthy();
  expect(done).not.toHaveBeenCalled();
  expect(await store.listProducts()).toEqual([]);
});

test('changes the price of a saved product', async () => {
  const productId = await store.addProduct({
    name: 'Bigas',
    category: 'Tingi',
    baseUnit: 'gram',
    lowStockQty: 1000,
    units: [{ label: '1 kilo', baseQty: 1000, priceCentavos: 5500 }],
    opening: { qty: 5000, paidCentavos: 25000 },
  });
  await render(<ProductEditor store={store} productId={productId} onDone={done} />);

  expect(await screen.findByDisplayValue('Bigas')).toBeTruthy();
  expect(screen.getByText('Cost now')).toBeTruthy();
  expect(screen.getByText('₱50')).toBeTruthy();
  // The known cost is shown, not asked for again.
  expect(screen.queryByLabelText('Total amount paid')).toBeNull();
  // It already has stock history, so piece/kilo cannot be switched.
  expect(screen.queryByLabelText(/^How it is sold/)).toBeNull();
  await type('Price', '56');
  await fireEvent.press(screen.getByText('Save'));

  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(await store.listProducts()).toMatchObject([{ priceCentavos: 5600, stock: 5000 }]);
});

test('editing keeps every size and barcode, even after switching the way of selling', async () => {
  const productId = await store.addProduct({
    name: 'Noodles',
    category: 'Food',
    baseUnit: 'piece',
    lowStockQty: 0,
    units: [
      { label: 'piece', baseQty: 1, priceCentavos: 1500, barcodes: ['4006381333931'] },
      { label: 'box', baseQty: 12, priceCentavos: 17000, barcodes: ['9780306406157'] },
    ],
  });
  const before = await store.getProduct(productId);
  await render(<ProductEditor store={store} productId={productId} onDone={done} />);
  await screen.findByDisplayValue('Noodles');
  await fireEvent.press(screen.getByLabelText('How it is sold: By piece'));
  await fireEvent.press(screen.getByText('By weight (kilo and tingi)'));
  await fireEvent.press(screen.getByLabelText('How it is sold: By weight (kilo and tingi)'));
  await fireEvent.press(screen.getByText('By piece'));
  await fireEvent.press(screen.getByText('Save'));

  await waitFor(() => expect(done).toHaveBeenCalled());
  const after = await store.getProduct(productId);
  expect(after.units.map((u) => [u.id, u.priceCentavos, u.barcodes])).toEqual(
    before.units.map((u) => [u.id, u.priceCentavos, u.barcodes]),
  );
});

test('a new category can be typed, and is saved with the product', async () => {
  await render(<ProductEditor store={store} onDone={done} />);
  await type('Name', 'Ice candy');
  await fireEvent.press(screen.getByLabelText('Category: Choose'));
  await type('New category', 'Frozen');
  await fireEvent.press(screen.getByText('Add'));
  expect(screen.getByLabelText('Category: Frozen')).toBeTruthy();
  await type('Total amount paid', '30');
  await type('For how many pieces', '10');
  await type('Price', '5');
  await fireEvent.press(screen.getByText('Save'));

  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(await store.listProducts()).toMatchObject([{ name: 'Ice candy', category: 'Frozen' }]);
});

test('a barcode typed into the money box does not crash the screen', async () => {
  await render(<ProductEditor store={store} onDone={done} />);
  await type('Total amount paid', '4806502345678');
  await type('For how many pieces', '12');
  expect(screen.queryByText(/\+20%/)).toBeNull();
  await type('Total amount paid', '999999');
  await type('Pieces inside', '9999999');
  expect(screen.getByText('Sizes and prices')).toBeTruthy();
});

test('fills the barcode from the camera, after two matching reads', async () => {
  await render(<ProductEditor store={store} onDone={done} />);
  await fireEvent.press(screen.getByText('Scan barcode'));
  const read = { data: '4006381333931', type: 'ean13' };

  await act(async () => showToCamera(read));
  expect(screen.getByText('Close')).toBeTruthy();
  await act(async () => showToCamera(read));

  expect(screen.getByDisplayValue('4006381333931')).toBeTruthy();
  expect(screen.queryByText('Close')).toBeNull();
});

test('a candy gets "3 for ₱5" in a new group, then a second candy joins it', async () => {
  const first = await render(<ProductEditor store={store} onDone={done} />);
  await type('Name', 'Mint candy');
  await type('Total amount paid', '50');
  await type('For how many pieces', '50');
  await type('Price', '2');
  await fireEvent.press(screen.getByLabelText('Price group (these count together): None'));
  await fireEvent.press(screen.getByText('New group'));
  await type('Group name', 'Candy');
  await fireEvent.press(screen.getByText('+ So many for one price'));
  await type('How many pieces', '3');
  await type('Price for that many', '5');
  expect(screen.getByText('2 × 3 for ₱5 + 1 × ₱2')).toBeTruthy();
  await fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
  expect(await store.listPriceGroups()).toMatchObject([{ name: 'Candy', products: 1, deals: [[1, 200], [3, 500]] }]);
  await first.unmount();

  await render(<ProductEditor store={store} onDone={done} />);
  await type('Name', 'Fruit candy');
  await type('Total amount paid', '50');
  await type('For how many pieces', '50');
  await fireEvent.press(screen.getByLabelText('Price group (these count together): None'));
  await fireEvent.press(await screen.findByText('Candy'));
  expect(screen.getByDisplayValue('2')).toBeTruthy();
  expect(screen.getByDisplayValue('5')).toBeTruthy();
  expect(screen.getByText(/Shared by 1 product\./)).toBeTruthy();
  await fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(done).toHaveBeenCalledTimes(2));
  expect((await store.listPriceGroups())[0].products).toBe(2);
});

test('a half-filled deal is not saved, and removing the deals takes them away', async () => {
  const productId = await store.addProduct({
    name: 'Coke',
    category: 'Drinks',
    baseUnit: 'piece',
    lowStockQty: 0,
    units: [{ label: 'piece', baseQty: 1, priceCentavos: 2000 }],
    pricing: { name: '', deals: [[1, 2000], [6, 11000]] },
  });
  await render(<ProductEditor store={store} productId={productId} onDone={done} />);
  expect(await screen.findByDisplayValue('110')).toBeTruthy();
  await type('Price for that many', '');
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText(/For each deal/)).toBeTruthy();
  expect(done).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Remove deal'));
  await fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect((await store.getProduct(productId)).group).toBeNull();
  expect((await store.listSellUnits())[0].pool).toBeUndefined();
});

const candy = (name: string) => ({
  name,
  category: 'Candy',
  baseUnit: 'piece' as const,
  lowStockQty: 0,
  units: [{ label: 'piece', baseQty: 1, priceCentavos: 200 }],
  opening: { qty: 10, paidCentavos: 1800 },
  pricing: { name: 'Candy', deals: [[1, 200], [3, 500]] as [number, number][] },
});

test('warns when a deal is below cost', async () => {
  const productId = await store.addProduct(candy('Mint'));
  await render(<ProductEditor store={store} productId={productId} onDone={done} />);
  await screen.findByDisplayValue('5');
  // Each costs ₱1.80, so 3 for ₱5 loses money.
  expect(screen.getByText('Below cost!')).toBeTruthy();
  await type('Price for that many', '6');
  expect(screen.queryByText('Below cost!')).toBeNull();
});

test('choosing None takes the group and its deals away', async () => {
  const productId = await store.addProduct(candy('Mint'));
  await render(<ProductEditor store={store} productId={productId} onDone={done} />);
  await screen.findByDisplayValue('5');
  await fireEvent.press(screen.getByLabelText('Price group (these count together): Candy'));
  await fireEvent.press(screen.getByText('None'));
  expect(screen.queryByDisplayValue('5')).toBeNull();
  await fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect((await store.getProduct(productId)).group).toBeNull();
});

test('a new group with a name already used joins that group', async () => {
  await store.addProduct(candy('Mint'));
  await render(<ProductEditor store={store} onDone={done} />);
  await type('Name', 'Fruit');
  await type('Total amount paid', '10');
  await type('For how many pieces', '10');
  await type('Price', '2');
  await fireEvent.press(screen.getByLabelText('Price group (these count together): None'));
  await fireEvent.press(screen.getByText('New group'));
  await type('Group name', 'candy');
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText(/already a group called Candy/)).toBeTruthy();
  expect(done).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(await store.listPriceGroups()).toMatchObject([{ name: 'Candy', products: 2 }]);
});

test('another way of selling gets its own price and cost, and stops the count', async () => {
  await render(<ProductEditor store={store} onDone={done} />);
  await type('Name', 'Hotdog');
  await type('Total amount paid', '100');
  await type('For how many pieces', '20');
  await type('Price', '8');
  await fireEvent.press(screen.getByText('+ Sold another way'));
  await type('Sold by (such as kilo, tali, glass)', 'kilo');
  await type('Price for 1', '180');
  await type('Your cost for 1 (optional)', '200');
  expect(screen.getByText('Below cost!')).toBeTruthy();
  await type('Your cost for 1 (optional)', '150');
  await fireEvent.press(screen.getByText('Any amount (0.5, 3/4)'));
  expect(screen.queryByLabelText('Stock now (pieces)')).toBeNull();
  await fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect((await store.listProducts())[0]).toMatchObject({ tracking: 'check', priceCentavos: 800 });
  expect((await store.listSellUnits()).find((u) => u.way)).toMatchObject({ way: 'kilo', priceCentavos: 18000, anyAmount: true });
});
