import test from 'node:test';
import assert from 'node:assert/strict';
import { hasProviderAccount } from '../src/utils/providerAccount.js';

test('a verified provider keeps the Switch Account option on customer screens', () => {
  assert.equal(hasProviderAccount({ verification_status: 'verified' }), true);
});

test('customer-only and unapproved provider accounts cannot switch to provider screens', () => {
  assert.equal(hasProviderAccount(null), false);
  assert.equal(hasProviderAccount(undefined), false);
  assert.equal(hasProviderAccount({ verification_status: 'pending' }), false);
  assert.equal(hasProviderAccount({ verification_status: 'rejected' }), false);
});
