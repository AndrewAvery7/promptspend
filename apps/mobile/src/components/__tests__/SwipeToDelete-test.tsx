import { fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';

import { restingPlace, SwipeToDelete } from '../SwipeToDelete';

jest.mock('@/theme/useMobileTheme', () => {
  const { createMobileTheme } = jest.requireActual('@/theme/tokens');
  return { useMobileTheme: () => ({ theme: createMobileTheme(false, 'cobalt', 'cool') }) };
});

test('a short drag goes back, a long one or a flick opens, and the way back closes', () => {
  expect(restingPlace(0, -30, 0)).toBe(0);
  expect(restingPlace(0, -60, 0)).toBe(-88);
  expect(restingPlace(0, -20, -1)).toBe(-88);
  expect(restingPlace(-88, 60, 0)).toBe(0);
  expect(restingPlace(-88, 10, 1)).toBe(0);
});

test('Delete cannot be pressed or heard until the row has been swiped', async () => {
  const onDelete = jest.fn();
  const view = await render(
    <SwipeToDelete label="Delete Support bot" onDelete={onDelete}>
      <Text>Support bot</Text>
    </SwipeToDelete>,
  );
  expect(view.queryByRole('button', { name: 'Delete Support bot' })).toBeNull();
  await fireEvent.press(view.getByText('Delete', { includeHiddenElements: true }));
  expect(onDelete).not.toHaveBeenCalled();
});
