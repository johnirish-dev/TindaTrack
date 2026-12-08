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
