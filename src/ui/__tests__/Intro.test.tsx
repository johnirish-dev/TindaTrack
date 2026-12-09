/** The first-run slides and the required owner name. */
import { expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { Intro } from '../Intro';

test('Next and Back move between slides, and Skip goes to the name', async () => {
  await render(<Intro onDone={jest.fn<(name: string) => void>()} />);
  expect(screen.getByText('Sell fast')).toBeTruthy();
  expect(screen.queryByText('Back')).toBeNull();
  await fireEvent.press(screen.getByText('Next'));
  expect(screen.getByText('Back')).toBeTruthy();
  await fireEvent.press(screen.getByText('Back'));
  expect(screen.queryByText('Back')).toBeNull();
  await fireEvent.press(screen.getByText('Skip'));
  expect(screen.getByText('Welcome')).toBeTruthy();
  expect(screen.queryByText('Skip')).toBeNull();
});

test('Start needs a name, and gives it back trimmed', async () => {
  const done = jest.fn<(name: string, shopKey?: string) => void>();
  await render(<Intro onDone={done} />);
  await fireEvent.press(screen.getByText('Skip'));
  await fireEvent.press(screen.getByText('Start'));
  expect(done).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Your name'), '   ');
  await fireEvent.press(screen.getByText('Start'));
  expect(done).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Your name'), '  Maria ');
  await fireEvent.press(screen.getByText('Start'));
  expect(done).toHaveBeenCalledWith('Maria', undefined);
});

test('a shop key can be added on the last slide, and is checked', async () => {
  const done = jest.fn<(name: string, shopKey?: string) => void>();
  await render(<Intro onDone={done} />);
  await fireEvent.press(screen.getByText('Skip'));
  await fireEvent.changeText(screen.getByLabelText('Your name'), 'Ana');
  await fireEvent.press(screen.getByText('Have a shop key? Join the shop'));
  await fireEvent.changeText(screen.getByLabelText('Shop key'), 'K7QMX-4TRPD-9WH2B-3NFVA');
  await fireEvent.press(screen.getByText('Join'));
  expect(screen.getByText('This key is not right. Check each letter and number.')).toBeTruthy();
  const { newShopKey } = require('../../logic/shopKey') as typeof import('../../logic/shopKey');
  const key = newShopKey((count) => Uint8Array.from({ length: count }, (_, i) => (i * 13 + 5) % 256));
  await fireEvent.changeText(screen.getByLabelText('Shop key'), key.toLowerCase());
  await fireEvent.press(screen.getByText('Join'));
  expect(screen.getByText('Shop key added. Change it')).toBeTruthy();
  await fireEvent.press(screen.getByText('Start'));
  expect(done).toHaveBeenCalledWith('Ana', key.replace(/-/g, ''));
});
