import { BackHandler } from 'react-native';
import { handleMainTabBack } from '../navigation/mainTabBackNavigation';

describe('main tab Android back navigation', () => {
  let navigationRef;

  beforeEach(() => {
    navigationRef = {
      isReady: jest.fn(() => true),
      getCurrentRoute: jest.fn(),
      reset: jest.fn(),
    };
    jest.spyOn(BackHandler, 'exitApp').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test.each([
    ['FindServiceProvider'],
    ['Track'],
    ['MessageCustomer'],
    ['CustomerProfile'],
  ])('%s returns directly to the customer dashboard', (routeName) => {
    navigationRef.getCurrentRoute.mockReturnValue({ name: routeName });

    expect(handleMainTabBack(navigationRef)).toBe(true);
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
  ])('%s returns directly to the service provider dashboard', (routeName) => {
    navigationRef.getCurrentRoute.mockReturnValue({ name: routeName });

    expect(handleMainTabBack(navigationRef)).toBe(true);
    expect(navigationRef.reset).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'ServiceProviderDashboard' }],
    });
    expect(BackHandler.exitApp).not.toHaveBeenCalled();
  });

  test.each([
    ['CustomerDashboard'],
    ['ServiceProviderDashboard'],
  ])('%s exits on the next back press', (routeName) => {
    navigationRef.getCurrentRoute.mockReturnValue({ name: routeName });

    expect(handleMainTabBack(navigationRef)).toBe(true);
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
    navigationRef.getCurrentRoute.mockReturnValue({ name: routeName });

    expect(handleMainTabBack(navigationRef)).toBe(false);
    expect(navigationRef.reset).not.toHaveBeenCalled();
    expect(BackHandler.exitApp).not.toHaveBeenCalled();
  });

  test('does nothing until navigation is ready', () => {
    navigationRef.isReady.mockReturnValue(false);

    expect(handleMainTabBack(navigationRef)).toBe(false);
    expect(navigationRef.getCurrentRoute).not.toHaveBeenCalled();
    expect(navigationRef.reset).not.toHaveBeenCalled();
    expect(BackHandler.exitApp).not.toHaveBeenCalled();
  });
});
