import { BackHandler } from 'react-native';

// Main tab destinations only. Detail screens deliberately stay out of this map so
// React Navigation can pop them back to the tab that opened them.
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

/**
 * Handles Android back only at main tab boundaries.
 * Returning false lets React Navigation (or a screen-specific handler) handle back.
 */
const handleMainTabBack = (navigationRef) => {
    if (!navigationRef.isReady()) return false;

    const routeName = navigationRef.getCurrentRoute()?.name;
    const dashboardRoute = DASHBOARD_BY_MAIN_TAB[routeName];
    if (!dashboardRoute) return false;

    if (routeName === dashboardRoute) {
        BackHandler.exitApp();
    } else {
        // Drop the accumulated tab history: Main tab -> Dashboard -> Exit.
        navigationRef.reset({ index: 0, routes: [{ name: dashboardRoute }] });
    }
    return true;
};

export { DASHBOARD_BY_MAIN_TAB, handleMainTabBack };
