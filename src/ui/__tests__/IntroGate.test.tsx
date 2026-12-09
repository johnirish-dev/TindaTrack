/** The intro shows once, only on a phone with no owner name. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { openStore, type Store } from '../../db/store';
import { memoryDb } from '../../db/testing/nodeDb';
import { IntroGate } from '../IntroGate';
import { SELLER } from '../SellScreen';

let mockCurrent: { store: Store; isDemo: boolean; revision: number };
jest.mock('../../db/StoreProvider', () => ({ useStore: () => mockCurrent }));

jest.mock('expo-camera', () => ({ useCameraPermissions: () => [{ granted: true }, jest.fn()], CameraView: () => null }));
jest.mock('expo-audio', () => ({ useAudioPlayer: () => ({ seekTo: jest.fn(), play: jest.fn() }) }));
jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(), NotificationFeedbackType: {} }));

jest.setTimeout(30000);
let id = 0;

beforeEach(async () => {
  mockCurrent = { store: await openStore(memoryDb(), { newId: () => `g${(id += 1)}`, now: () => 1000 }), isDemo: false, revision: 1 };
});

const app = () => (
  <IntroGate>
    <Text>The app</Text>
  </IntroGate>
);

test('a new phone sees the intro, and the name is saved on Start', async () => {
  await render(app());
  await fireEvent.press(await screen.findByText('Skip'));
  await fireEvent.changeText(screen.getByLabelText('Your name'), 'Maria');
  await fireEvent.press(screen.getByText('Start'));
  expect(await screen.findByText('The app')).toBeTruthy();
  expect(await mockCurrent.store.getSetting(SELLER)).toBe('Maria');
  expect(await mockCurrent.store.getSetting('introDone')).toBe('yes');
});

test('a phone that already has a name, or demo data, goes straight in', async () => {
  await mockCurrent.store.setSetting(SELLER, 'Old name');
  await render(app());
  expect(await screen.findByText('The app')).toBeTruthy();
});

test('demo data skips the intro', async () => {
  mockCurrent.isDemo = true;
  await render(app());
  expect(await screen.findByText('The app')).toBeTruthy();
});
