import test from 'node:test';
import assert from 'node:assert/strict';
import { textChange } from '../public/shared/typing.js';

test('typing, deleting and autocorrect', () => {
  assert.deepEqual(textChange('hel', 'hell'), { del: 0, add: 'l' });
  assert.deepEqual(textChange('hello', 'hel'), { del: 2, add: '' });
  assert.deepEqual(textChange('i saw teh', 'i saw the '), { del: 2, add: 'he ' });
  assert.deepEqual(textChange('abcd', 'abXcd'), { del: 2, add: 'Xcd' });
  assert.deepEqual(textChange('same', 'same'), { del: 0, add: '' });
});

test('other languages and emoji', () => {
  assert.deepEqual(textChange('שלו', 'שלום'), { del: 0, add: 'ם' });
  assert.deepEqual(textChange('ok 👍🏽', 'ok '), { del: 1, add: '' });
  assert.deepEqual(textChange('❤️', '❤️👨‍👩‍👧'), { del: 0, add: '👨‍👩‍👧' });
});
