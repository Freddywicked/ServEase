import { BackHandler } from 'react-native';

const DASHBOARD_BY_MAIN_TAB = {
    CustomerDashboard: 'CustomerDashboard',
    FindServiceProvider: 'CustomerDashboard',
    Track: 'CustomerDashboard',
    MessageCustomer: 'CustomerDashboard',
    CustomerProfile: 'CustomerDashboard',
    ServiceProviderDashboard: 'ServiceProviderDashboard',
    IncomingServiceRequest: 'ServiceProviderDashboard',
    Jobs: 'ServiceProviderDashboard',
    MessageServiceProvider: 'ServiceProviderDashboard',
    ServiceProviderProfile: 'ServiceProviderDashboard',
};

const createMainTabState = (tabRoute, dashboardRoute) => {
    const routes = tabRoute === dashboardRoute
        ? [{ name: dashboardRoute }]
        : [{ name: dashboardRoute }, { name: tabRoute }];
    return { index: routes.length - 1, routes };
};


const handleMainTabBeforeRemove = (navigationRef, routeName, event) => {
    if (event.data.action.type !== 'GO_BACK') return false;

    const dashboardRoute = DASHBOARD_BY_MAIN_TAB[routeName];
    if (!dashboardRoute) return false;

    event.preventDefault();
    if (routeName === dashboardRoute) {
        BackHandler.exitApp();
    } else {
        navigationRef.reset({ index: 0, routes: [{ name: dashboardRoute }] });
    }
    return true;
};

export { DASHBOARD_BY_MAIN_TAB, createMainTabState, handleMainTabBeforeRemove };
