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
  await screen.findByText('Choose amount');
}

async function scan(code = CODE) {
  await fireEvent.press(screen.getByText('Scan'));
  const read = { data: code, type: 'ean13' };
  await act(async () => showToCamera(read));
  await act(async () => showToCamera(read));
}

test('a button adds one each tap, and the sale is still there after reopening', async () => {
  await open();
  await fireEvent.press(screen.getByText('Egg'));
  // The first "Egg" is now the sale line; the button is the last one.
  await fireEvent.press(screen.getAllByText('Egg').at(-1)!);
  expect(screen.getByText('Total ₱18.00')).toBeTruthy();

  await screen.unmount();
  await open();
  expect(screen.getByText('Total ₱18.00')).toBeTruthy();
});

test('scanning adds once; the number is then typed', async () => {
  await open();
  await scan();
  await scan();
  expect(screen.getByText('Total ₱9.00')).toBeTruthy();
  expect(screen.getByText(/already in the sale/)).toBeTruthy();

  await fireEvent.changeText(screen.getByLabelText('How many Egg piece'), '12');
  expect(screen.getByText('Total ₱108.00')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Less Egg piece'));
  expect(screen.getByText('Total ₱99.00')).toBeTruthy();
});

test('loose goods can be sold by any weight or peso amount', async () => {
  await open();
  await fireEvent.press(screen.getByText('Rice'));
  await fireEvent.changeText(screen.getByLabelText('Other kilos'), '3/4');
  await fireEvent.press(screen.getByLabelText('Add Other kilos'));
  expect(screen.getByText('0.75 kilo · ₱41.00')).toBeTruthy();

  await fireEvent.press(screen.getByText('Choose amount'));
  await fireEvent.changeText(screen.getByLabelText('Peso amount'), '20');
  await fireEvent.press(screen.getByLabelText('Add Peso amount'));
  expect(screen.getByText('Total ₱61.00')).toBeTruthy();
});

test('a new barcode is quick-added and goes straight into the sale', async () => {
  await open();
  await scan('9780306406157');
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Pen');
  await fireEvent.changeText(screen.getByLabelText('Price'), '12');
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText('Total ₱12.00')).toBeTruthy();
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
  expect(screen.getByText('Total ₱0.00')).toBeTruthy();
});
