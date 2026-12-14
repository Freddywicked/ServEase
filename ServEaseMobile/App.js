import React, { useEffect, useState } from 'react';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { handleMainTabBeforeRemove } from './navigation/mainTabBackNavigation';
import { AuthProvider, homeRouteFor, useAuth } from './context/auth_context';
import CustomerNavBar from './components/CustomerNavBar';
import ServiceProviderNavBar from './components/ServiceProviderNavBar';
import NotificationBanner from './components/NotificationBanner';
import { flushPendingNotification } from './utils/notificationActions';
import { registerNotificationOpenHandlers } from './utils/pushNotifications';
import SplashScreen from './screens/SplashScreen';
import SignupScreen from './screens/SignupScreen';
import SendOTP from './screens/SendOTP';
import OTPVerification from './screens/OTPVerification';
import LoginScreen from './screens/LoginScreen';
import Notifications from './screens/Notifications';
import CompleteProfileScreen from './screens/CompleteProfileScreen';
import GoogleOTPVerification from './screens/GoogleOTPVerification';
import ForgotPassword from './screens/ForgotPassword';
import OTPForgotPassword from './screens/OTPForgotPassword';
import NewPassword from './screens/NewPassword';
import ServiceProviderServiceCategory from './serviceprovider/ServiceProviderServiceCategory';
import ServiceProviderVerificationRequirements from './serviceprovider/ServiceProviderVerificationRequirements';
import CustomerDashboard from './customer/CustomerDashboard';
import CreateServiceRequest from './customer/CreateServiceRequest';
import AIDiagnosis from './customer/AIDiagnosis';
import AIResult from './customer/AIResult';
import RecommendServiceProvider from './customer/RecommendServiceProvider';
import SubmitServiceRequest from './customer/SubmitServiceRequest';
import FindServiceProvider from './customer/FindServiceProvider';
import ProviderDetails from './customer/ProviderDetails';
import Track from './customer/Track';
import Payment from './customer/Payment';
import Ratings from './customer/Ratings';
import RequestDetails from './customer/RequestDetails';
import RepairDetails from './customer/RepairDetails';
import MessageCustomer from './customer/MessageCustomer';
import ConversationCustomer from './customer/ConversationCustomer';
import History from './customer/History';
import HistoryDetails from './customer/HistoryDetails';
import CustomerProfile from './customer/CustomerProfile';
import CustomerEditProfile from './customer/CustomerEditProfile';
import ReportProblemCustomer from './customer/ReportProblemCustomer';
import ReportSystemErrorCustomer from './customer/ReportSystemErrorCustomer';
import ReportUserCustomer from './customer/ReportUserCustomer';
import ServiceProviderDashboard from './serviceprovider/ServiceProviderDashboard';
import IncomingServiceRequest from './serviceprovider/IncomingServiceRequest';
import Jobs from './serviceprovider/Jobs';
import JobUpdateStatus from './serviceprovider/JobUpdateStatus';
import JobAdditionalParts from './serviceprovider/JobAdditionalParts';
import ViewServiceRequest from './serviceprovider/ViewServiceRequest';
import MessageServiceProvider from './serviceprovider/MessageServiceProvider';
import ConversationServiceProvider from './serviceprovider/ConversationServiceProvider';
import Earnings from './serviceprovider/Earnings';
import ServiceProviderHistory from './serviceprovider/ServiceProviderHistory';
import ProviderHistoryDetails from './serviceprovider/ProviderHistoryDetails';
import ServiceProviderProfile from './serviceprovider/ServiceProviderProfile';
import ProviderReviews from './serviceprovider/ProviderReviews';
import ServiceProviderEditProfile from './serviceprovider/ServiceProviderEditProfile';
import ReportProblemServiceProvider from './serviceprovider/ReportProblemServiceProvider';
import ReportSystemErrorServiceProvider from './serviceprovider/ReportSystemErrorServiceProvider';
import ReportUserServiceProvider from './serviceprovider/ReportUserServiceProvider';

const Stack = createNativeStackNavigator();
// Lets the navbar (rendered outside the stack) navigate and know the focused screen.
const navigationRef = createNavigationContainerRef();

// Enforce tab back behavior inside the stack itself, rather than racing its
// hardware BackHandler listener. Non-GO_BACK actions and detail screens pass through.
const mainTabScreenListeners = ({ route }) => ({
  beforeRemove: (event) => handleMainTabBeforeRemove(navigationRef, route.name, event),
});

// Keep navigation and authentication consistent in both directions: valid
// sessions never sit on LoginScreen, and expired sessions never remain on a
// protected dashboard after /auth/me or another authenticated request returns 401.
const LOGIN_ONLY_ROUTES = new Set(['SplashScreen', 'LoginScreen']);
const PUBLIC_ROUTES = new Set([
  'SplashScreen', 'SignupScreen', 'SendOTP', 'OTPVerification', 'LoginScreen',
  'ForgotPassword', 'OTPForgotPassword', 'NewPassword',
]);
const SessionRouteGuard = ({ routeName }) => {
  const { user, provider, restoring } = useAuth();
  useEffect(() => {
    if (restoring || !navigationRef.isReady()) return;
    // Auth state and navigation state update separately. Consult the navigator itself
    // so a stale routeName cannot override a newer explicit destination such as
    // CompleteProfile immediately after Google sign-in.
    const currentRouteName = navigationRef.getCurrentRoute()?.name ?? routeName;
    if (!currentRouteName) return;
    if (user && LOGIN_ONLY_ROUTES.has(currentRouteName)) {
      navigationRef.reset({ index: 0, routes: [{ name: homeRouteFor(user, provider) }] });
    } else if (!user && !PUBLIC_ROUTES.has(currentRouteName)) {
      navigationRef.reset({ index: 0, routes: [{ name: 'LoginScreen' }] });
    }
  }, [user, provider, restoring, routeName]);
  return null;
};

// Deep links into the app. 'payment-return' is where the backend's PayMongo return
// page (servease://payment-return?status=...&tab=...) sends the customer after
// checkout — it opens the Track screen (query params arrive as route params, and
// `tab` pre-selects the tab: a completed final payment lands on Done).
const linking = {
  prefixes: ['servease://'],
  config: {
    screens: {
      Track: 'payment-return',
    },
  },
};

const App = () => {
  const [routeName, setRouteName] = useState();
  const syncRoute = () => {
    setRouteName(navigationRef.getCurrentRoute()?.name);
    // A notification tapped while the app was closed waits here until the user is past
    // the splash/login screens, then opens its destination.
    flushPendingNotification(navigationRef);
  };

  // Taps on system-tray notifications (app in background or opened from quit state).
  useEffect(() => registerNotificationOpenHandlers(navigationRef), []);

  return (
    <SafeAreaProvider>
    {}
    <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
    <AuthProvider>
    <NavigationContainer ref={navigationRef} linking={linking} onReady={syncRoute} onStateChange={syncRoute}>
    <SessionRouteGuard routeName={routeName} />
    <View style={{ flex: 1 }}>
    <View style={{ flex: 1 }}>
      <Stack.Navigator screenOptions={{ headerShown: false }} screenListeners={mainTabScreenListeners}>
        <Stack.Screen name="SplashScreen" component={SplashScreen}/>
        <Stack.Screen name="SignupScreen" component={SignupScreen}/>
        <Stack.Screen name="SendOTP" component={SendOTP}/>
        <Stack.Screen name="OTPVerification" component={OTPVerification}/>
        <Stack.Screen name="LoginScreen" component={LoginScreen}/>
        {/* First-time Google sign-ins land here to add + verify their phone number */}
        <Stack.Screen name="CompleteProfile" component={CompleteProfileScreen}/>
        {/* Second step of the Google flow: enter the SMS code sent to the number added above */}
        <Stack.Screen name="GoogleOTPVerification" component={GoogleOTPVerification}/>
        <Stack.Screen name="ForgotPassword" component={ForgotPassword}/>
        <Stack.Screen name="OTPForgotPassword" component={OTPForgotPassword}/>
        <Stack.Screen name="NewPassword" component={NewPassword}/>
        <Stack.Screen name="ServiceProviderServiceCategory" component={ServiceProviderServiceCategory}/>
        <Stack.Screen name="ServiceProviderVerificationRequirements" component={ServiceProviderVerificationRequirements}/>
        <Stack.Screen name="CustomerDashboard" component={CustomerDashboard}/>
        <Stack.Screen name="CreateServiceRequest" component={CreateServiceRequest}/>
        <Stack.Screen name="AIDiagnosis" component={AIDiagnosis}/>
        <Stack.Screen name="AIResult" component={AIResult}/>
        <Stack.Screen name="FindServiceProvider" component={FindServiceProvider}/>
        <Stack.Screen name="ProviderDetails" component={ProviderDetails}/>
        <Stack.Screen name="Track" component={Track}/>
        <Stack.Screen name="Payment" component={Payment}/>
        {/* Receipt of the final payment, opened from History Details (customer + provider); no navbar */}
        <Stack.Screen name="ReceiptView" component={Payment}/>
        <Stack.Screen name="Ratings" component={Ratings}/>
        <Stack.Screen name="RequestDetails" component={RequestDetails}/>
        <Stack.Screen name="RepairDetails" component={RepairDetails}/>
        <Stack.Screen name="SubmitServiceRequest" component={SubmitServiceRequest}/>
        <Stack.Screen name="RecommendServiceProvider" component={RecommendServiceProvider}/>
        <Stack.Screen name="MessageCustomer" component={MessageCustomer}/>
        <Stack.Screen name="ConversationCustomer" component={ConversationCustomer}/>
        <Stack.Screen name="History" component={History}/>
        <Stack.Screen name="HistoryDetails" component={HistoryDetails}/>
        <Stack.Screen name="CustomerProfile" component={CustomerProfile}/>
        <Stack.Screen name="CustomerEditProfile" component={CustomerEditProfile}/>
        {/* Full Notifications screen (replaces the old bell dropdown); one component, one route per role */}
        <Stack.Screen name="CustomerNotifications" component={Notifications} initialParams={{ audience: 'customer' }}/>
        <Stack.Screen name="ReportProblemCustomer" component={ReportProblemCustomer}/>
        <Stack.Screen name="ReportSystemErrorCustomer" component={ReportSystemErrorCustomer}/>
        <Stack.Screen name="ReportUserCustomer" component={ReportUserCustomer}/>
        <Stack.Screen name="ServiceProviderDashboard" component={ServiceProviderDashboard}/>
        <Stack.Screen name="IncomingServiceRequest" component={IncomingServiceRequest}/>
        <Stack.Screen name="Jobs" component={Jobs}/>
        <Stack.Screen name="JobUpdateStatus" component={JobUpdateStatus}/>
        <Stack.Screen name="JobAdditionalParts" component={JobAdditionalParts}/>
        <Stack.Screen name="ViewServiceRequest" component={ViewServiceRequest}/>
        <Stack.Screen name="MessageServiceProvider" component={MessageServiceProvider}/>
        <Stack.Screen name="ConversationServiceProvider" component={ConversationServiceProvider}/>
        <Stack.Screen name="Earnings" component={Earnings}/>
        <Stack.Screen name="ServiceProviderHistory" component={ServiceProviderHistory}/>
        <Stack.Screen name="ProviderHistoryDetails" component={ProviderHistoryDetails}/>
        <Stack.Screen name="ServiceProviderProfile" component={ServiceProviderProfile}/>
        <Stack.Screen name="ProviderReviews" component={ProviderReviews}/>
        <Stack.Screen name="ServiceProviderEditProfile" component={ServiceProviderEditProfile}/>
        <Stack.Screen name="ServiceProviderNotifications" component={Notifications} initialParams={{ audience: 'provider' }}/>
        <Stack.Screen name="ReportProblemServiceProvider" component={ReportProblemServiceProvider}/>
        <Stack.Screen name="ReportSystemErrorServiceProvider" component={ReportSystemErrorServiceProvider}/>
        <Stack.Screen name="ReportUserServiceProvider" component={ReportUserServiceProvider}/>
      </Stack.Navigator>
    </View>
    {/* Outside the stack, so it stays put while screens animate */}
    <CustomerNavBar navigationRef={navigationRef} routeName={routeName} />
    {/* Each bar only renders on its own screens (returns null elsewhere), so both can sit here. */}
    <ServiceProviderNavBar navigationRef={navigationRef} routeName={routeName} />
    {/* In-app banner for pushes received while the app is open; floats above the stack and navbars */}
    <NotificationBanner navigationRef={navigationRef} />
    </View>
    </NavigationContainer>
    </AuthProvider>
    </SafeAreaProvider>
  );
};

export { navigationRef, SessionRouteGuard };
export default App;