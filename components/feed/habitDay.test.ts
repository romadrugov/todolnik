import { expect, it } from 'vitest';
import { formatAmount, shortAmount } from './habitDay';

it('fits big numbers into a small circle and never rounds an open goal up to a reached one', () => {
  expect([0, 7.25, 999, 1000, 8342, 9999, 10000, 12345, 123456, 1500000].map(shortAmount))
    .toEqual(['0', '7.25', '999', '1k', '8.3k', '9.9k', '10k', '12.3k', '123k', '1.5m']);
  expect([3, 2.456, 8342, 10000].map(formatAmount)).toEqual(['3', '2.46', '8,342', '10,000']);
});
