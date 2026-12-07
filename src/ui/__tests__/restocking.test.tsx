/** Screen tests: restocking and counting change stock only when saved. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { openStore, type Store } from '../../db/store';
import { memoryDb } from '../../db/testing/nodeDb';
import { CountScreen } from '../CountScreen';
import { RestockScreen } from '../RestockScreen';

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

test('a scanned pack is saved with the total paid, and a low price is pointed out', async () => {
  await render(<RestockScreen store={store} onDone={jest.fn()} />);
  await fireEvent.press(await screen.findByText('Scan'));
  await scan('4006381333931');

  await fireEvent.changeText(await screen.findByLabelText('Packs of Egg'), '2');
  await fireEvent.changeText(screen.getByLabelText('Total paid for Egg'), '500');
  expect(await stock()).toBe(6);

  await fireEvent.press(screen.getByText('Save restock'));
  expect(await screen.findByText('Restock saved · ₱500.00')).toBeTruthy();
  expect(await stock()).toBe(66);
  // A tray now costs about ₱246 and sells at ₱250.
  expect(await screen.findByText('These prices now leave under 10% profit')).toBeTruthy();
  expect((await store.getProduct(productId)).units[0].priceCentavos).toBe(25000);
  expect(screen.queryByText('Below cost')).toBeNull();

  await fireEvent.changeText(screen.getByLabelText('Own price for Egg (tray)'), '275');
  await fireEvent.press(screen.getByText('Use my price'));
  expect(await screen.findByText('Price changed to ₱275.00')).toBeTruthy();
  expect((await store.getProduct(productId)).units[0].priceCentavos).toBe(27500);
});

test('says when the price is now below cost', async () => {
  await render(<RestockScreen store={store} onDone={jest.fn()} />);
  await fireEvent.press(await screen.findByText('Scan'));
  await scan('4006381333931');
  await fireEvent.changeText(await screen.findByLabelText('Total paid for Egg'), '400');
  await fireEvent.press(screen.getByText('Save restock'));
  expect(await screen.findByText('Below cost')).toBeTruthy();
});

test('counts one scanned item after another with the camera open', async () => {
  await store.addProduct({
    name: 'Soap',
    category: 'Home',
    baseUnit: 'piece',
    lowStockQty: 0,
    units: [{ label: 'piece', baseQty: 1, priceCentavos: 2000, barcodes: ['9780306406157'] }],
  });
  await render(<CountScreen store={store} onDone={jest.fn()} />);
  await fireEvent.press(screen.getByText('Scan'));
  await scan('4006381333931');
  await fireEvent.changeText(await screen.findByLabelText('Count for Egg'), '5');
  await scan('9780306406157');
  await fireEvent.changeText(await screen.findByLabelText('Count for Soap'), '3');
  await fireEvent.press(screen.getByText('Save counts'));
  expect(await screen.findByText('Saved 2 counts.')).toBeTruthy();
});

test('an unfinished list is still there after leaving', async () => {
  const first = await render(<RestockScreen store={store} onDone={jest.fn()} />);
  await fireEvent.changeText(await screen.findByPlaceholderText('Search by name'), 'egg');
  await fireEvent.press(await screen.findByText('Egg'));
  // A tapped name asks which pack, and offers to add another.
  expect(await screen.findByText('Add this pack')).toBeTruthy();
  await fireEvent.press(screen.getByText('tray · 30 pieces'));
  expect(await screen.findByLabelText('Packs of Egg')).toBeTruthy();
  await first.unmount();

  await render(<RestockScreen store={store} onDone={jest.fn()} />);
  expect(await screen.findByLabelText('Packs of Egg')).toBeTruthy();
  expect(await stock()).toBe(6);
});

test('a count shows the difference and saves what was counted', async () => {
  await render(<CountScreen store={store} onDone={jest.fn()} />);
  await fireEvent.changeText(screen.getByPlaceholderText('Search by name'), 'egg');
  await fireEvent.press(await screen.findByText('Egg'));
  await fireEvent.changeText(await screen.findByLabelText('Counted Egg'), '4');
  expect(screen.getByText('-2 pieces compared with the app')).toBeTruthy();

  await fireEvent.press(screen.getByText('Save counts'));
  expect(await screen.findByText('Saved 1 count.')).toBeTruthy();
  expect(await stock()).toBe(4);
});
