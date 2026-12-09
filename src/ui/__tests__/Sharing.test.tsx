/** More tab: making, showing, joining with and leaving a shop key. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { openStore, type Store } from '../../db/store';
import { memoryDb } from '../../db/testing/nodeDb';
import { newShopKey } from '../../logic/shopKey';
import { Sharing } from '../Sharing';

jest.setTimeout(30000);
jest.mock('expo-crypto', () => ({
  getRandomBytes: (count: number) => Uint8Array.from({ length: count }, (_, i) => (i * 29 + 7) % 256),
}));

let id = 0;
let store: Store;
beforeEach(async () => {
  store = await openStore(memoryDb(), { newId: () => `s${(id += 1)}`, now: () => 1000 });
});

test('a new key is made, shown, and the phone becomes connected', async () => {
  await render(<Sharing store={store} onReceived={() => {}} />);
  expect(await screen.findByText('This phone is not connected to a shop.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Make a shop key'));
  expect(await screen.findByText('Shop key')).toBeTruthy();
  const key = (await store.shop.key())!;
  expect(key).toHaveLength(20);
  expect(screen.getByText(`${key.slice(0, 5)}-${key.slice(5, 10)}-${key.slice(10, 15)}-${key.slice(15)}`)).toBeTruthy();
  await fireEvent.press(screen.getByText('Done'));
  expect(await screen.findByText('Show the shop key')).toBeTruthy();
});

test('a new phone joins with a typed key; a mistyped one is refused', async () => {
  const key = newShopKey((count) => Uint8Array.from({ length: count }, (_, i) => (i * 7 + 3) % 256));
  await render(<Sharing store={store} onReceived={() => {}} />);
  await fireEvent.press(await screen.findByText('Join with a key'));
  await fireEvent.changeText(screen.getByLabelText('Shop key'), 'AAAAA-AAAAA-AAAAA-AAAAA');
  await fireEvent.press(screen.getByText('Join'));
  expect(screen.getByText('This key is not right. Check each letter and number.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Shop key'), key);
  await fireEvent.press(screen.getByText('Join'));
  expect(await screen.findByText('Show the shop key')).toBeTruthy();
  expect(await store.shop.key()).toBe(key.replace(/-/g, ''));
});

test('a phone that already has records cannot join', async () => {
  await store.addSuki('Own customer');
  const key = newShopKey((count) => Uint8Array.from({ length: count }, (_, i) => (i * 7 + 3) % 256));
  await render(<Sharing store={store} onReceived={() => {}} />);
  await fireEvent.press(await screen.findByText('Join with a key'));
  await fireEvent.changeText(screen.getByLabelText('Shop key'), key);
  await fireEvent.press(screen.getByText('Join'));
  expect(await screen.findByText(/already has its own records/)).toBeTruthy();
  expect(await store.shop.key()).toBeFalsy();
});

test('stopping sharing keeps the records', async () => {
  const { Alert } = require('react-native') as typeof import('react-native');
  jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
  await store.addSuki('Own customer');
  await store.shop.connect('ABCDEFGHJKMNPQRSTVWX');
  await render(<Sharing store={store} onReceived={() => {}} />);
  await fireEvent.press(await screen.findByText('Stop sharing'));
  expect(await screen.findByText('Make a shop key')).toBeTruthy();
  expect(await store.shop.key()).toBeFalsy();
  expect((await store.listBalances()).length).toBe(1);
});
