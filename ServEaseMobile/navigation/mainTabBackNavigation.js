import { BackHandler } from 'react-native';

// Main tab destinations only. Detail screens deliberately stay out of this map so
// React Navigation can pop them back to the screen that opened them.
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

// Navbar switches are tab changes, not forward navigation through a stack of tabs.
// Keep Dashboard underneath the selected tab so ordinary Android back also works.
const createMainTabState = (tabRoute, dashboardRoute) => {
    const routes = tabRoute === dashboardRoute
        ? [{ name: dashboardRoute }]
        : [{ name: dashboardRoute }, { name: tabRoute }];
    return { index: routes.length - 1, routes };
};

/**
 * Runs inside React Navigation's beforeRemove lifecycle, after its hardware back
 * handler requests GO_BACK but before the previous stack screen can be restored.
 * Other action types must pass through, especially the RESET dispatched below.
 */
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
