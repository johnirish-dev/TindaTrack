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
