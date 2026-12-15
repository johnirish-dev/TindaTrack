/** The temporary receipt screen: a photo is read, shown in rows and not kept. */
import { expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ReceiptTest } from '../ReceiptTest';

const mockDeleted: string[] = [];
jest.mock('expo-camera', () => ({
  useCameraPermissions: () => [{ granted: false }, jest.fn()],
  CameraView: () => null,
}));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: async () => ({ assets: [{ uri: 'file:///cache/r.jpg' }] }) }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn() }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  File: class {
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
    }
    delete() {
      mockDeleted.push(this.uri);
    }
    write() {}
  },
}));
jest.mock('expo-mlkit-ocr', () => ({
  recognizeText: async () => ({
    text: '',
    blocks: [{ lines: [{ text: 'TOTAL 202.00', boundingBox: { x: 0, y: 0, width: 90, height: 20 } }] }],
  }),
}));

jest.setTimeout(30000);

test('reads a chosen photo and deletes the copy', async () => {
  await render(<ReceiptTest />);
  await fireEvent.press(screen.getByText('Choose a photo'));
  expect(await screen.findByText('TOTAL 202.00')).toBeTruthy();
  expect(mockDeleted).toEqual(['file:///cache/r.jpg']);
});
