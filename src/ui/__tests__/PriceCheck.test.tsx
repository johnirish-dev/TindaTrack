/** Screen test: checking a price must never change stock or make a sale. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, render, screen } from '@testing-library/react-native';

import { openStore, type Store } from '../../db/store';
import { memoryDb } from '../../db/testing/nodeDb';
import { PriceCheck } from '../PriceCheck';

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

beforeEach(async () => {
  store = await openStore(memoryDb(), { newId: () => `id${(id += 1)}`, now: () => 1000 });
  await store.addProduct({
    name: 'Egg',
    category: 'Food',
    baseUnit: 'piece',
    lowStockQty: 0,
    units: [
      { label: 'piece', baseQty: 1, priceCentavos: 900, barcodes: ['4006381333931'] },
      { label: 'tray', baseQty: 30, priceCentavos: 25000 },
    ],
    opening: { qty: 24, paidCentavos: 20000 },
  });
});

async function scan(data: string) {
  const read = { data, type: 'ean13' };
  await act(async () => showToCamera(read));
  await act(async () => showToCamera(read));
}

test('shows the price and stock of a scanned item, and sells nothing', async () => {
  await render(<PriceCheck store={store} onClose={jest.fn()} />);
  await scan('4006381333931');

  expect(await screen.findByText('piece ₱9.00 · tray ₱250.00')).toBeTruthy();
  expect(screen.getByText('24 pieces left')).toBeTruthy();
  expect(await store.recentSales()).toEqual([]);
  expect((await store.listProducts())[0].stock).toBe(24);
});

test('says when a barcode is not in the list', async () => {
  await render(<PriceCheck store={store} onClose={jest.fn()} />);
  await scan('9780306406157');
  expect(await screen.findByText('Not in the list: 9780306406157')).toBeTruthy();
});
