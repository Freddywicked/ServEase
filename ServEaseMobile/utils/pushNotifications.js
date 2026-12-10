import { Alert, AppState, Platform, PermissionsAndroid } from 'react-native';
import { getToken as getAuthToken, registerDeviceToken, unregisterDeviceToken } from '../api/client';
import { useNotificationBannerStore } from './notificationBannerStore';
import { normalizeRemoteMessage, openNotification } from './notificationActions';
import { refreshProviderBadgeCounts } from './providerTabBadges';

let messaging = null;
let messagingModuleError = null;
try {
    const messagingModule = require('@react-native-firebase/messaging');
    messaging = messagingModule.getMessaging || messagingModule.default;
} catch (error) {
    messaging = null;
    messagingModuleError = error;
}

const messagingUnavailableReason = () => {
    if (Platform.OS !== 'android') return 'Firebase Messaging is currently configured for Android only.';
    if (!messaging) {
        return `The Firebase Messaging module could not load: ${messagingModuleError?.message || 'unknown module error'}`;
    }
    try {
        messaging();
        return null;
    } catch (error) {
        return `Firebase Messaging initialization failed: ${error.message || String(error)}`;
    }
};

const isAvailable = () => !messagingUnavailableReason();
let pushSessionId = 0;
let tokenOperationQueue = Promise.resolve();
const enqueueTokenOperation = (operation) => {
    const result = tokenOperationQueue.then(operation, operation);
    tokenOperationQueue = result.catch(() => {});
    return result;
};

const askPermission = async () => {
    if (Platform.OS === 'android' && Platform.Version >= 33) {
        const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
        return result === PermissionsAndroid.RESULTS.GRANTED;
    }
    return true;
};

let releaseDiagnosticShown = false;
const showReleaseDiagnostic = (title, message) => {
    if (__DEV__ || releaseDiagnosticShown) return;
    releaseDiagnosticShown = true;
    Alert.alert(title, message);
};

const getFcmToken = async () => {
    try {
        return await messaging().getToken();
    } catch (error) {
        console.warn('[push] could not get FCM token:', error.message);
        showReleaseDiagnostic(
            'Notification setup failed',
            `Firebase could not create a device token.\n\n${error.message}`
        );
        return null;
    }
};

const registerFcmToken = async (token, audience) => {
    try {
        await registerDeviceToken(token, Platform.OS, audience);
        if (__DEV__) console.log('[push] device token registered');
    } catch (error) {
        console.warn('[push] device registration failed:', error.message);
        showReleaseDiagnostic(
            'Notification registration failed',
            `Firebase created a token, but the ServEase server could not register it.\n\n${error.message}`
        );
    }
};

export const setupPushNotifications = async (audience = 'customer') => {
    const sessionAudience = audience === 'provider' ? 'provider' : 'customer';
    const unavailableReason = messagingUnavailableReason();
    if (unavailableReason) {
        console.warn(`[push] ${unavailableReason}`);
        showReleaseDiagnostic('Notification setup failed', unavailableReason);
        return undefined;
    }

    const sessionId = ++pushSessionId;
    const isCurrentSession = () => sessionId === pushSessionId;

    try {
        const granted = await askPermission();
        if (!isCurrentSession()) return undefined;
        if (!granted) {
            console.warn('[push] system notification permission is denied; foreground banners remain enabled');
        }

        const syncDeviceToken = () => enqueueTokenOperation(async () => {
            if (!isCurrentSession()) return;
            const token = await getFcmToken();
            if (!isCurrentSession()) return;
            if (token) await registerFcmToken(token, sessionAudience);
            else {
                showReleaseDiagnostic(
                    'Notification setup failed',
                    'Firebase returned an empty device token.'
                );
            }
        });

        const unsubscribeRefresh = messaging().onTokenRefresh((newToken) => {
            enqueueTokenOperation(async () => {
                if (isCurrentSession()) await registerFcmToken(newToken, sessionAudience);
            });
        });
        const unsubscribeMessages = messaging().onMessage((remoteMessage) => {
            if (!isCurrentSession()) return;
            const notification = normalizeRemoteMessage(remoteMessage);
            if (notification.audience && notification.audience !== sessionAudience) return;
            useNotificationBannerStore.getState().showNotification(notification);
            if (['new_request', 'quotation_accepted'].includes(notification.type)) {
                refreshProviderBadgeCounts();
            }
        });

        // Retry after a backend outage, and after returning from Android Settings.
        const appStateSubscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') return syncDeviceToken();
            return undefined;
        });
        const activityTimer = setInterval(() => {
            if (AppState.currentState === 'active') syncDeviceToken();
        }, 12 * 60 * 60 * 1000);
        const cleanup = () => {
            clearInterval(activityTimer);
            appStateSubscription.remove();
            unsubscribeRefresh();
            unsubscribeMessages();
        };

        await syncDeviceToken();
        if (!isCurrentSession()) {
            cleanup();
            return undefined;
        }
        return cleanup;
    } catch (error) {
        console.warn('[push] setup failed:', error.message);
        showReleaseDiagnostic('Notification setup failed', error.message);
        return undefined;
    }
};

export const registerNotificationOpenHandlers = (navigationRef) => {
    if (!isAvailable()) return undefined;

    const unsubscribe = messaging().onNotificationOpenedApp((remoteMessage) => {
        openNotification(navigationRef, normalizeRemoteMessage(remoteMessage));
    });

    messaging()
        .getInitialNotification()
        .then((remoteMessage) => {
            if (remoteMessage) openNotification(navigationRef, normalizeRemoteMessage(remoteMessage));
        })
        .catch(() => {});

    return unsubscribe;
};

export const teardownPushNotifications = async () => {
    pushSessionId += 1;
    useNotificationBannerStore.getState().dismissNotification();

    return enqueueTokenOperation(async () => {
        if (!isAvailable()) return;

        let fcmToken = null;
        try {
            fcmToken = await messaging().getToken();
        } catch (error) {
            console.warn('[push] could not read token during teardown:', error.message);
        }
        const authToken = await getAuthToken().catch(() => null);
        if (fcmToken && authToken) {
            await unregisterDeviceToken(fcmToken).catch(() => {});
        }
        await messaging().deleteToken().catch(() => {});
    });
};