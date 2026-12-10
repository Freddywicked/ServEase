import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { getUnreadNotificationCount, markNotificationsSeen } from '../api/servicerequest_api';
import { useNotificationBannerStore } from '../utils/notificationBannerStore';

const POLL_INTERVAL_MS = 10000;
const useNotificationBadge = ({ audience } = {}) => {
    const [count, setCount] = useState(0);
    const ticketRef = useRef(0);
    const pausedRef = useRef(false);

    const refresh = useCallback(async () => {
        if (pausedRef.current) return;
        const ticket = ++ticketRef.current;
        try {
            const next = await getUnreadNotificationCount({ audience });
            if (ticket === ticketRef.current && !pausedRef.current) setCount(next);
        } catch (error) {
        }
    }, [audience]);

    const markSeen = useCallback(async () => {
        ticketRef.current += 1;
        pausedRef.current = true;
        setCount(0);
        try {
            await markNotificationsSeen({ audience });
        } catch (error) {
        } finally {
            pausedRef.current = false;
            refresh();
        }
    }, [audience, refresh]);

    const receivedTick = useNotificationBannerStore((state) => state.receivedTick);
    useEffect(() => {
        if (receivedTick > 0) refresh();
    }, [receivedTick, refresh]);

    useFocusEffect(
        useCallback(() => {
            refresh();
            const timer = setInterval(() => {
                if (AppState.currentState === 'active') refresh();
            }, POLL_INTERVAL_MS);
            const subscription = AppState.addEventListener('change', (state) => {
                if (state === 'active') refresh();
            });
            return () => {
                clearInterval(timer);
                subscription.remove();
            };
        }, [refresh]),
    );

    return { count, markSeen, refresh };
};

export default useNotificationBadge;