/** Screen tests: paying, left money and undoing a sale from the Utang tab. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { CART, openStore, type Store } from '../../db/store';
import { memoryDb } from '../../db/testing/nodeDb';
import { UtangScreen } from '../UtangScreen';

jest.setTimeout(30000);

let id = 0;
let store: Store;
let productId: string;
let sukiId: string;

beforeEach(async () => {
  store = await openStore(memoryDb(), { newId: () => `id${(id += 1)}`, now: () => 1000 });
  productId = await store.addProduct({
    name: 'Egg',
    category: 'Food',
    baseUnit: 'piece',
    lowStockQty: 0,
    units: [{ label: 'piece', baseQty: 1, priceCentavos: 900 }],
    opening: { qty: 10, paidCentavos: 7000 },
  });
  sukiId = await store.addSuki('Demo Suki');
  await store.recordSale({
    payment: 'utang',
    sukiId,
    userName: 'Owner',
    lines: [{ productId, label: 'piece', count: 2, baseQty: 2, totalCentavos: 1800 }],
  });
});

const person = async () => (await store.listBalances())[0];

test('says what happens to the extra before saving a payment', async () => {
  await render(<UtangScreen store={store} />);
  await fireEvent.press(await screen.findByText('Demo Suki'));
  await fireEvent.press(await screen.findByText('Pay'));
  await fireEvent.changeText(screen.getByLabelText('Amount'), '20');
  expect(screen.getByText('₱2.00 will be kept as left money')).toBeTruthy();
  await fireEvent.press(screen.getByText('Save'));

  expect(await screen.findByText('Owes ₱0.00')).toBeTruthy();
  expect(await person()).toMatchObject({ owedCentavos: 0, leftCentavos: 200 });
});

test('undoing a sale returns the stock and leaves the Benta sale alone', async () => {
  await store.setSetting(CART, '[]');
  await render(<UtangScreen store={store} />);
  await fireEvent.press(await screen.findByText('Demo Suki'));
  await fireEvent.press(await screen.findByText('Undo'));
  await fireEvent.press(screen.getByText('Wrong item or amount'));

  expect(await screen.findByText('Undone: Wrong item or amount')).toBeTruthy();
  expect((await store.listProducts())[0].stock).toBe(10);
  expect((await person()).owedCentavos).toBe(0);
  expect(await store.getSetting(CART)).toBe('[]');
});

test('adding a name that is already listed opens it instead', async () => {
  await render(<UtangScreen store={store} />);
  await screen.findByText('Demo Suki');
  await fireEvent.press(screen.getByText('+ Add customer'));
  await fireEvent.changeText(screen.getByLabelText('Customer name'), 'demo suki');
  await fireEvent.press(screen.getByText('Save'));
  expect(await screen.findByText('Owes ₱18.00')).toBeTruthy();
  expect(await store.listBalances()).toHaveLength(1);
});
