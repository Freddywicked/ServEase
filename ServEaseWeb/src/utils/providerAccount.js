// Provider status belongs to the account, not to the currently displayed role.
// Only an approved provider can switch to the provider dashboard.
export const hasProviderAccount = (provider) =>
  provider?.verification_status === 'verified';
