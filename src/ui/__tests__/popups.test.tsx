import { expect, test } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { act } from 'react';

import { confirm, ConfirmHost } from '../confirm';
import { Select } from '../Select';

test('the question is answered by its own buttons', async () => {
  await render(<ConfirmHost />);

  let answer: Promise<boolean>;
  await act(async () => {
    answer = confirm('Clear all?', 'The items will be removed.', 'Clear', true);
  });
  await fireEvent.press(screen.getByText('Cancel'));
  await expect(answer!).resolves.toBe(false);
  await waitFor(() => expect(screen.queryByText('Clear all?')).toBeNull());

  await act(async () => {
    answer = confirm('Clear all?', 'The items will be removed.', 'Clear', true);
  });
  await fireEvent.press(screen.getByText('Clear'));
  await expect(answer!).resolves.toBe(true);
});

test('a dropdown opens its choices and picks one', async () => {
  const picked: string[] = [];
  await render(
    <Select
      label="What is it?"
      value="in"
      options={[
        { value: 'in', label: 'Cash-in' },
        { value: 'load', label: 'Load' },
      ]}
      onChange={(value) => picked.push(value)}
    />,
  );

  expect(screen.queryByText('Load')).toBeNull();
  await fireEvent.press(screen.getByLabelText('What is it?: Cash-in'));
  await fireEvent.press(screen.getByText('Load'));
  expect(picked).toEqual(['load']);
  expect(screen.queryByText('Load')).toBeNull();
});
