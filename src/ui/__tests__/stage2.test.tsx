/** Screen tests for GCash, services, lending and making. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { openStore, type Store } from '../../db/store';
import { memoryDb } from '../../db/testing/nodeDb';
import { SellScreen } from '../SellScreen';
import { ServicesScreen } from '../ServicesScreen';
import { StockInDrawer } from '../StockInDrawer';

jest.mock('expo-camera', () => ({ useCameraPermissions: () => [{ granted: true }, jest.fn()], CameraView: () => null }));
jest.mock('expo-audio', () => ({ useAudioPlayer: () => ({ seekTo: jest.fn(), play: jest.fn() }) }));
jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(), NotificationFeedbackType: {} }));

jest.setTimeout(30000);

let id = 0;
let store: Store;

beforeEach(async () => {
  store = await openStore(memoryDb(), { newId: () => `id${(id += 1)}`, now: () => 1000 });
});

const add = (name: string, extra: object = {}) =>
  store.addProduct({
    name,
    category: 'Food',
    baseUnit: 'piece',
    lowStockQty: 0,
    units: [{ label: 'piece', baseQty: 1, priceCentavos: 500, quickButton: true }],
    ...extra,
  });

test('a GCash sale is saved only after the money is confirmed', async () => {
  await add('Egg');
  const ask = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1].onPress?.());
  await render(<SellScreen store={store} focusKey={1} />);
  await fireEvent.press(await screen.findByText('Egg'));
  await fireEvent.press(await screen.findByText('Checkout (1)'));
  await fireEvent.press(screen.getByText('GCash'));
  await waitFor(async () => expect((await store.recentSales())[0]).toMatchObject({ via: 'gcash', totalCentavos: 500 }));
  expect(ask).toHaveBeenCalled();
  ask.mockRestore();
});

test('a cash-in is recorded with its fee', async () => {
  await render(<ServicesScreen store={store} />);
  await fireEvent.changeText(screen.getByLabelText('Amount'), '500');
  await fireEvent.changeText(screen.getByLabelText('Your fee'), '10');
  expect(screen.getByText('Customer gives you ₱510 cash. You send ₱500 by GCash.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText('Saved. You earned ₱10.')).toBeTruthy();
  expect((await store.dayReport()).feesCentavos).toBe(1000);
});

test('making asks what it is made from, then saves both sides', async () => {
  await add('Water', { opening: { qty: 10, paidCentavos: 20000 } });
  const ice = await add('Ice', { source: 'made' });
  const saved = jest.fn();
  await render(<StockInDrawer store={store} productId={ice} onSaved={saved} onClose={jest.fn()} />);
  await fireEvent.press(await screen.findByText('Water'));
  await fireEvent.changeText(screen.getByLabelText('Pieces made'), '25');
  await fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(saved).toHaveBeenCalled());
  expect((await store.listProducts()).map((p) => [p.name, p.stock])).toEqual([['Ice', 25], ['Water', 9]]);
});
