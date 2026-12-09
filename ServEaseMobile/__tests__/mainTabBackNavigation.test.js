import { BackHandler } from 'react-native';
import {
  createMainTabState,
  handleMainTabBeforeRemove,
} from '../navigation/mainTabBackNavigation';

describe('main tab stack back navigation', () => {
  let navigationRef;
  let event;

  beforeEach(() => {
    navigationRef = { reset: jest.fn() };
    event = {
      data: { action: { type: 'GO_BACK' } },
      preventDefault: jest.fn(),
    };
    jest.spyOn(BackHandler, 'exitApp').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const goBack = (routeName) => handleMainTabBeforeRemove(navigationRef, routeName, event);

  test('customer tab switches keep only Dashboard and the selected tab', () => {
    expect(createMainTabState('Track', 'CustomerDashboard')).toEqual({
      index: 1,
      routes: [{ name: 'CustomerDashboard' }, { name: 'Track' }],
    });
    expect(createMainTabState('CustomerDashboard', 'CustomerDashboard')).toEqual({
      index: 0,
      routes: [{ name: 'CustomerDashboard' }],
    });
  });

  test('provider tab switches keep only Dashboard and the selected tab', () => {
    expect(createMainTabState('Jobs', 'ServiceProviderDashboard')).toEqual({
      index: 1,
      routes: [{ name: 'ServiceProviderDashboard' }, { name: 'Jobs' }],
    });
    expect(createMainTabState('ServiceProviderDashboard', 'ServiceProviderDashboard')).toEqual({
      index: 0,
      routes: [{ name: 'ServiceProviderDashboard' }],
    });
  });

  test.each([
    ['FindServiceProvider'],
    ['Track'],
    ['MessageCustomer'],
    ['CustomerProfile'],
  ])('%s cannot pop to an older tab and resets to the customer dashboard', (routeName) => {
    expect(goBack(routeName)).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(navigationRef.reset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'CustomerDashboard' }],
    });
    expect(BackHandler.exitApp).not.toHaveBeenCalled();
  });

  test.each([
    ['IncomingServiceRequest'],
    ['Jobs'],
    ['MessageServiceProvider'],
    ['ServiceProviderProfile'],
  ])('%s cannot pop to an older tab and resets to the provider dashboard', (routeName) => {
    expect(goBack(routeName)).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(navigationRef.reset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'ServiceProviderDashboard' }],
    });
    expect(BackHandler.exitApp).not.toHaveBeenCalled();
  });

  test.each([
    ['CustomerDashboard'],
    ['ServiceProviderDashboard'],
  ])('%s never pops back into another screen and exits instead', (routeName) => {
    expect(goBack(routeName)).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(BackHandler.exitApp).toHaveBeenCalledTimes(1);
    expect(navigationRef.reset).not.toHaveBeenCalled();
  });

  test.each([
    // Customer content and detail screens.
    ['CreateServiceRequest'],
    ['AIDiagnosis'],
    ['AIResult'],
    ['ProviderDetails'],
    ['Payment'],
    ['ReceiptView'],
    ['Ratings'],
    ['RequestDetails'],
    ['RepairDetails'],
    ['SubmitServiceRequest'],
    ['RecommendServiceProvider'],
    ['ConversationCustomer'],
    ['History'],
    ['HistoryDetails'],
    ['CustomerEditProfile'],
    ['ReportProblemCustomer'],
    ['ReportSystemErrorCustomer'],
    ['ReportUserCustomer'],
    // Service-provider content and detail screens.
    ['JobUpdateStatus'],
    ['JobAdditionalParts'],
    ['ViewServiceRequest'],
    ['ConversationServiceProvider'],
    ['Earnings'],
    ['ServiceProviderHistory'],
    ['ProviderHistoryDetails'],
    ['ProviderReviews'],
    ['ServiceProviderEditProfile'],
    ['ReportProblemServiceProvider'],
    ['ReportSystemErrorServiceProvider'],
    ['ReportUserServiceProvider'],
  ])('%s keeps its normal parent-screen stack back behavior', (routeName) => {
    expect(goBack(routeName)).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(navigationRef.reset).not.toHaveBeenCalled();
    expect(BackHandler.exitApp).not.toHaveBeenCalled();
  });

  test.each(['RESET', 'NAVIGATE', 'PUSH', 'REPLACE'])(
    '%s is not mistaken for Android back on a main tab',
    (actionType) => {
      event.data.action.type = actionType;

      expect(goBack('CustomerProfile')).toBe(false);
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(navigationRef.reset).not.toHaveBeenCalled();
      expect(BackHandler.exitApp).not.toHaveBeenCalled();
    }
  );
});
