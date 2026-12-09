/** Screen tests for Reports and the cost rule. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { openStore, type Store } from '../../db/store';
import { memoryDb } from '../../db/testing/nodeDb';
import { ProductEditor } from '../ProductEditor';
import { ReportsScreen } from '../ReportsScreen';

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

test('Reports changes range and lists what is running out', async () => {
  await addEgg();
  await render(<ReportsScreen store={store} />);
  expect(await screen.findByText('Last 7 days')).toBeTruthy();
  await fireEvent.press(screen.getByText('Today'));
  expect(await screen.findByText('Through the day')).toBeTruthy();
  await fireEvent.press(screen.getByText('Running out (1)'));
  expect(await screen.findByText('2 pieces in stock')).toBeTruthy();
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

test('the graph can be stepped, and a past month or a whole year can be chosen', async () => {
  const live = await openStore(memoryDb(), { newId: () => `id${(id += 1)}`, now: () => Date.now() });
  const before = new Date().getUTCFullYear() - 1;
  await render(<ReportsScreen store={live} />);
  expect(await screen.findByText('Last 7 days')).toBeTruthy();
  // The last point is marked first; the arrows move the mark.
  expect(screen.getByText('Sales ₱0 · Profit ₱0')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Later'));
  await fireEvent.press(screen.getByLabelText('Earlier'));

  await fireEvent.press(screen.getByLabelText('Past months and years'));
  await fireEvent.press(await screen.findByLabelText('Earlier year'));
  await fireEvent.press(screen.getByText('Mar'));
  expect((await screen.findAllByText(`March ${before}`)).length).toBe(2);
  await fireEvent.press(screen.getByLabelText(`Past months and years: March ${before}`));
  await fireEvent.press(await screen.findByText(`Whole year ${before}`));
  expect((await screen.findAllByText(`Year ${before}`)).length).toBe(2);
  await fireEvent.press(screen.getByText('30 days'));
  expect(await screen.findByText('Last 30 days')).toBeTruthy();
  expect(screen.queryByText('Utang')).toBeNull();
});
