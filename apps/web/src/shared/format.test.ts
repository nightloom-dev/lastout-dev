import { expect, test } from 'vitest';
import { usd } from './format';

test.each([['5209999', '$5.20'], ['0', '$0.00'], ['9999', '$0.00'], ['-5200000', '-$5.20'], ['1234567890000', '$1,234,567.89']])(
  '%s is %s', (micro, text) => expect(usd(micro)).toBe(text));
