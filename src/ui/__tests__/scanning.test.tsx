/** Screen tests for scanning from the product list and quick add. */
import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { openStore, type Store } from '../../db/store';
import { memoryDb } from '../../db/testing/nodeDb';
import { QuickAdd } from '../QuickAdd';
import { ScanToProduct } from '../ScanToProduct';

// There is no camera in a test: this stand-in lets the test "show" it a barcode.
let showToCamera: (read: { data: string; type: string }) => void;
let mockPermission = { granted: true, canAskAgain: true };
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [mockPermission, jest.fn()],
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
  mockPermission = { granted: true, canAskAgain: true };
  store = await openStore(memoryDb(), { newId: () => `id${(id += 1)}`, now: () => 1000 });
});

async function scan() {
  await fireEvent.press(screen.getByLabelText('Scan'));
  const read = { data: CODE, type: 'ean13' };
  await act(async () => showToCamera(read));
  await act(async () => showToCamera(read));
}

test('an unknown barcode is reported, then found once quick-added', async () => {
  const known = jest.fn();
  const unknown = jest.fn();
  await render(<ScanToProduct store={store} onKnown={known} onUnknown={unknown} />);
  await scan();
  await waitFor(() => expect(unknown).toHaveBeenCalledWith(CODE));
  expect(screen.queryByText('Close')).toBeNull();

  const done = jest.fn();
  await render(<QuickAdd store={store} barcode={CODE} onDone={done} />);
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Pen');
  await fireEvent.changeText(screen.getByLabelText('Price'), '12');
  await fireEvent.press(screen.getByText('Save'));
  await waitFor(() => expect(done).toHaveBeenCalled());

  await render(<ScanToProduct store={store} onKnown={known} onUnknown={unknown} />);
  await scan();
  const [product] = await store.listProducts();
  expect(done).toHaveBeenCalledWith(product.id);
  await waitFor(() => expect(known).toHaveBeenCalledWith(product.id));
});

test('quick add of loose goods asks for the kilo price', async () => {
  const done = jest.fn();
  await render(<QuickAdd store={store} barcode={CODE} onDone={done} />);
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Sugar');
  await fireEvent.press(screen.getByText('Loose (by kilo)'));
  await fireEvent.changeText(screen.getByLabelText('Price for 1 kilo'), '95');
  await fireEvent.changeText(screen.getByLabelText('Stock now (kilo, optional)'), '5');
  await fireEvent.press(screen.getByText('Save'));

  await waitFor(() => expect(done).toHaveBeenCalled());
  expect(await store.listProducts()).toMatchObject([{ baseUnit: 'gram', priceCentavos: 9500, unitLabel: '1 kilo', stock: 5000 }]);
});

test('a second barcode in view is ignored', async () => {
  const unknown = jest.fn();
  await render(<ScanToProduct store={store} onKnown={jest.fn()} onUnknown={unknown} />);
  await fireEvent.press(screen.getByLabelText('Scan'));
  const camera = showToCamera;
  await act(async () => {
    for (const data of [CODE, CODE, '9780306406157', '9780306406157']) camera({ data, type: 'ean13' });
  });
  await waitFor(() => expect(unknown).toHaveBeenCalled());
  expect(unknown).toHaveBeenCalledTimes(1);
});

test('after the camera is refused for good, it offers Settings', async () => {
  mockPermission = { granted: false, canAskAgain: false };
  await render(<ScanToProduct store={store} onKnown={jest.fn()} onUnknown={jest.fn()} />);
  await fireEvent.press(screen.getByLabelText('Scan'));
  expect(screen.getByText('Open settings')).toBeTruthy();
  expect(screen.queryByText('Allow camera')).toBeNull();
});
