import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acknowledgeApplicationNotice,
  applicationNoticeStorageKey,
} from '../src/hooks/useApplicationNoticeVisibility.js';

const createStorage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
};

test.beforeEach(() => {
  globalThis.localStorage = createStorage();
});

test('an approval notice appears once and stays hidden on later dashboard visits', () => {
  assert.equal(acknowledgeApplicationNotice('user-1', 'verified'), true);
  assert.equal(localStorage.getItem(applicationNoticeStorageKey('user-1', 'verified')), 'true');
  assert.equal(acknowledgeApplicationNotice('user-1', 'verified'), false);
});

test('pending remains visible and a new application can show its next decision', () => {
  assert.equal(acknowledgeApplicationNotice('user-1', 'verified'), true);
  assert.equal(acknowledgeApplicationNotice('user-1', 'verified'), false);
  assert.equal(acknowledgeApplicationNotice('user-1', 'pending'), true);
  assert.equal(acknowledgeApplicationNotice('user-1', 'pending'), true);
  assert.equal(acknowledgeApplicationNotice('user-1', 'verified'), true);
});

test('a rejection notice also appears only once', () => {
  assert.equal(acknowledgeApplicationNotice('user-1', 'rejected'), true);
  assert.equal(acknowledgeApplicationNotice('user-1', 'rejected'), false);
});

test('notices are acknowledged independently for each account', () => {
  assert.equal(acknowledgeApplicationNotice('user-1', 'verified'), true);
  assert.equal(acknowledgeApplicationNotice('user-2', 'verified'), true);
});

test('missing application data and unknown statuses do not show a notice', () => {
  assert.equal(acknowledgeApplicationNotice(null, 'verified'), false);
  assert.equal(acknowledgeApplicationNotice('user-1', null), false);
  assert.equal(acknowledgeApplicationNotice('user-1', 'unknown'), false);
});
