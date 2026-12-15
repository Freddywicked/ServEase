import * as icons from '../assets/icons';

// Customer screens must never receive an undefined component during render.
// Keep this list aligned with CustomerDashboard's imports from ../assets/icons.
const CUSTOMER_DASHBOARD_ICON_EXPORTS = [
  'CheckCircleIcon',
  'ChevronRightIcon',
  'ClockIcon',
  'CloseIcon',
  'PlusIcon',
];

test.each(CUSTOMER_DASHBOARD_ICON_EXPORTS)('%s is available to the customer dashboard', (name) => {
  expect(icons[name]).toBeDefined();
});
