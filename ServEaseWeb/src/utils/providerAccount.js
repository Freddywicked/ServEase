export const hasProviderAccount = (provider) =>
  provider?.verification_status === 'verified';

export const homeRouteFor = (user, provider) => {
  if (user?.role === 'admin') return '/admin/dashboard';
  return user?.active_mode === 'service_provider' && hasProviderAccount(provider)
    ? '/serviceprovider/dashboard'
    : '/customer/dashboard';
};
