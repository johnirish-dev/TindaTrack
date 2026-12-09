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
  const done = jest.fn<(name: string) => void>();
  await render(<Intro onDone={done} />);
  await fireEvent.press(screen.getByText('Skip'));
  await fireEvent.press(screen.getByText('Start'));
  expect(done).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Your name'), '   ');
  await fireEvent.press(screen.getByText('Start'));
  expect(done).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Your name'), '  Maria ');
  await fireEvent.press(screen.getByText('Start'));
  expect(done).toHaveBeenCalledWith('Maria');
});
