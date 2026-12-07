/** Screen tests for Today, the shopping list and the cost rule. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { openStore, type Store } from '../../db/store';
import { memoryDb } from '../../db/testing/nodeDb';
import { ProductEditor } from '../ProductEditor';
import { ShoppingScreen } from '../ShoppingScreen';
import { TodayScreen } from '../TodayScreen';

jest.mock('expo-camera', () => ({ useCameraPermissions: () => [{ granted: true }, jest.fn()], CameraView: () => null }));
jest.mock('expo-audio', () => ({ useAudioPlayer: () => ({ seekTo: jest.fn(), play: jest.fn() }) }));
jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(), NotificationFeedbackType: {} }));

jest.setTimeout(30000);

let id = 0;
let store: Store;

beforeEach(async () => {
  store = await openStore(memoryDb(), { newId: () => `id${(id += 1)}`, now: () => 1000 });
});

const addEgg = () =>
  store.addProduct({
    name: 'Egg',
    category: 'Food',
    baseUnit: 'piece',
    lowStockQty: 5,
    units: [{ label: 'piece', baseQty: 1, priceCentavos: 900 }],
    opening: { qty: 2, paidCentavos: 1400 },
  });

test('Today shows a low item and opens the shopping list', async () => {
  await addEgg();
  const open = jest.fn();
  await render(<TodayScreen store={store} onShopping={open} />);
  expect(await screen.findByText('2 pieces in stock')).toBeTruthy();
  await fireEvent.press(screen.getByText('Shopping list'));
  expect(open).toHaveBeenCalled();
});

test('a suggested item can be checked off and taken back', async () => {
  await addEgg();
  await render(<ShoppingScreen store={store} />);
  await fireEvent.changeText(screen.getByLabelText('Budget'), '7');
  await fireEvent.press(screen.getByText('Suggest a list'));
  expect(await screen.findByText('To buy · ₱7.00')).toBeTruthy();
  expect(screen.getByText(/estimate/)).toBeTruthy();
  await fireEvent.press(screen.getByText('Bought'));
  await fireEvent.press(await screen.findByText('Not bought'));
  expect(await screen.findByText('To buy · ₱7.00')).toBeTruthy();
});

test('a new product is not saved without its cost', async () => {
  const done = jest.fn();
  await render(<ProductEditor store={store} onDone={done} />);
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Pen');
  await fireEvent.changeText(screen.getByLabelText('Price'), '12');
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText('Enter the cost: amount paid and for how many')).toBeTruthy();
  expect(done).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText('Total amount paid'), '100');
  await fireEvent.changeText(screen.getByLabelText('For how many pieces'), '10');
  await fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(done).toHaveBeenCalled());
  expect((await store.listProducts())[0]).toMatchObject({ hasCost: 1, stock: 0 });
});
