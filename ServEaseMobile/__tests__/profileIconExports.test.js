import * as icons from '../assets/icons';

test.each(['UserPenIcon', 'BriefcaseBusinessIcon'])('%s is available to profile screens', (name) => {
  expect(icons[name]).toBeDefined();
});
