// Provider status belongs to the account, not to the currently displayed role.
// Only an approved provider can switch to the provider dashboard.
export const hasProviderAccount = (provider) =>
  provider?.verification_status === 'verified';

// Every account can use customer mode. Restore provider mode only when the saved
// preference and provider verification both allow it; otherwise fall back safely.
export const homeRouteFor = (user, provider) => {
  if (user?.role === 'admin') return '/admin/dashboard';
  return user?.active_mode === 'service_provider' && hasProviderAccount(provider)
    ? '/serviceprovider/dashboard'
    : '/customer/dashboard';
};
