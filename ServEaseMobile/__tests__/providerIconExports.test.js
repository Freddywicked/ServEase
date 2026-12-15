import * as icons from '../assets/icons';

// Provider screens must never receive an undefined component during render.
// Keep this list aligned with their imports from ../assets/icons.
const PROVIDER_ICON_EXPORTS = [
  'CalendarIcon',
  'CameraIcon',
  'ChevronLeftIcon',
  'ChevronRightIcon',
  'CircleCheckIcon',
  'InboxIcon',
  'InfoIcon',
  'MapPinIcon',
  'SearchIcon',
  'SendIcon',
  'SparklesIcon',
  'StarIcon',
  'WalletIcon',
  'WrenchIcon',
  'XIcon',
];

test.each(PROVIDER_ICON_EXPORTS)('%s is available to provider screens', (name) => {
  expect(icons[name]).toBeDefined();
});
