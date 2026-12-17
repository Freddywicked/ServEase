import * as icons from '../assets/icons';

// Keep this aligned with both profile screens' imports. An omitted export makes
// the menu render an undefined component and crashes as soon as Profile opens.
const PROFILE_ICON_EXPORTS = [
  'ArrowLeftRightIcon',
  'BriefcaseBusinessIcon',
  'ChevronRightIcon',
  'ClockIcon',
  'LogOutIcon',
  'SparkleIcon',
  'TriangleAlertIcon',
  'UserPenIcon',
];

test.each(PROFILE_ICON_EXPORTS)('%s is available to profile screens', (name) => {
  expect(icons[name]).toBeDefined();
});
