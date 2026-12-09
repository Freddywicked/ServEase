import test from 'node:test';
import assert from 'node:assert/strict';
import { hasProviderAccount, homeRouteFor } from '../src/utils/providerAccount.js';

const VERIFIED_PROVIDER = { verification_status: 'verified' };

test('a verified provider keeps the Switch Account option on customer screens', () => {
  assert.equal(hasProviderAccount(VERIFIED_PROVIDER), true);
});

test('customer-only and unapproved provider accounts cannot switch to provider screens', () => {
  assert.equal(hasProviderAccount(null), false);
  assert.equal(hasProviderAccount(undefined), false);
  assert.equal(hasProviderAccount({ verification_status: 'pending' }), false);
  assert.equal(hasProviderAccount({ verification_status: 'rejected' }), false);
});

test('a verified provider who last used customer mode logs in as a customer', () => {
  assert.equal(
    homeRouteFor({ active_mode: 'customer' }, VERIFIED_PROVIDER),
    '/customer/dashboard'
  );
});

test('a verified provider who last used provider mode logs in as a provider', () => {
  assert.equal(
    homeRouteFor({ active_mode: 'service_provider' }, VERIFIED_PROVIDER),
    '/serviceprovider/dashboard'
  );
});

test('saved provider mode never bypasses provider verification', () => {
  const user = { active_mode: 'service_provider' };
  assert.equal(homeRouteFor(user, { verification_status: 'pending' }), '/customer/dashboard');
  assert.equal(homeRouteFor(user, null), '/customer/dashboard');
});

test('accounts without a saved mode and admins use their respective safe defaults', () => {
  assert.equal(homeRouteFor({}, VERIFIED_PROVIDER), '/customer/dashboard');
  assert.equal(homeRouteFor(null, null), '/customer/dashboard');
  assert.equal(
    homeRouteFor({ role: 'admin', active_mode: 'service_provider' }, VERIFIED_PROVIDER),
    '/admin/dashboard'
  );
});
