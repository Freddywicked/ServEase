import { homeRouteFor } from '../context/auth_context';

const VERIFIED_PROVIDER = { verification_status: 'verified' };

describe('restoring the last selected role', () => {
  test('a verified provider who last used customer mode reopens as a customer', () => {
    expect(homeRouteFor({ active_mode: 'customer' }, VERIFIED_PROVIDER)).toBe('CustomerDashboard');
  });

  test('a verified provider who last used provider mode reopens as a provider', () => {
    expect(homeRouteFor({ active_mode: 'service_provider' }, VERIFIED_PROVIDER)).toBe('ServiceProviderDashboard');
  });

  test('provider mode never bypasses provider verification', () => {
    expect(homeRouteFor({ active_mode: 'service_provider' }, { verification_status: 'pending' }))
      .toBe('CustomerDashboard');
    expect(homeRouteFor({ active_mode: 'service_provider' }, null)).toBe('CustomerDashboard');
  });

  test('accounts without a saved mode use the customer dashboard', () => {
    expect(homeRouteFor({}, VERIFIED_PROVIDER)).toBe('CustomerDashboard');
    expect(homeRouteFor(null, null)).toBe('CustomerDashboard');
  });
});
