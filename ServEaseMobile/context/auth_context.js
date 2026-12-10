import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { getToken, me, logout, setOnUnauthorized } from '../api/client';
import { setupPushNotifications, teardownPushNotifications } from '../utils/pushNotifications';
import { signOutGoogle } from '../utils/googleSignIn';

export const VERIFIED_STATUS = 'verified';

export const homeRouteFor = (user, provider) =>
    user?.active_mode === 'service_provider' && provider?.verification_status === VERIFIED_STATUS
        ? 'ServiceProviderDashboard'
        : 'CustomerDashboard';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [provider, setProvider] = useState(null); // { verification_status } | null
    const [restoring, setRestoring] = useState(true); // true while the saved token is being checked

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const token = await getToken();
                if (!token) {
                    await teardownPushNotifications();
                    return;
                }
                const data = await me();
                if (active) {
                    setUser(data.user);
                    setProvider(data.provider);
                }
            } catch (err) {
                await teardownPushNotifications();
            } finally {
                if (active) setRestoring(false);
            }
        })();
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        setOnUnauthorized(() => {
            setUser(null);
            setProvider(null);
            teardownPushNotifications();
        });
        return () => setOnUnauthorized(null);
    }, []);

    useEffect(() => {
        if (!user) return undefined;
        let cleanup;
        let cancelled = false;
        const notificationAudience = user.active_mode === 'service_provider' ? 'provider' : 'customer';
        setupPushNotifications(notificationAudience).then((fn) => {
            if (cancelled) fn?.();
            else cleanup = fn;
        });
        return () => {
            cancelled = true;
            cleanup?.();
        };
    }, [user]);

    // Re-fetch user + provider status (e.g. after submitting a provider application).
    const refreshUser = useCallback(async () => {
        const data = await me();
        setUser(data.user);
        setProvider(data.provider);
        return data;
    }, []);

    useEffect(() => {
        if (!user) return undefined;
        let lastResumeCheck = 0;
        const renewSession = () => refreshUser().catch(() => {});
        const subscription = AppState.addEventListener('change', (state) => {
            if (state !== 'active' || Date.now() - lastResumeCheck < 60000) return;
            lastResumeCheck = Date.now();
            renewSession();
        });
        const renewalTimer = setInterval(() => {
            if (AppState.currentState === 'active') renewSession();
        }, 12 * 60 * 60 * 1000);
        return () => {
            clearInterval(renewalTimer);
            subscription.remove();
        };
    }, [user, refreshUser]);

    const signOut = useCallback(async () => {
        await signOutGoogle();
        try {
            await teardownPushNotifications();
        } finally {
            await logout();
            setUser(null);
            setProvider(null);
        }
    }, []);

    const value = useMemo(
        () => ({
            user,
            setUser,
            provider,
            setProvider,
            restoring,
            isAuthenticated: !!user,
            refreshUser,
            signOut,
        }),
        [user, provider, restoring, refreshUser, signOut]
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
    return ctx;
};