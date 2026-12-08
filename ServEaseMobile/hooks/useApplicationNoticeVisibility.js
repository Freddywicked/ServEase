import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_PREFIX = '@servease/applicationNoticeSeen';
const FINAL_STATUSES = new Set(['verified', 'rejected']);

export const applicationNoticeStorageKey = (userId, status) =>
    `${STORAGE_PREFIX}:${userId}:${status}`;

// Pending remains visible throughout review. A final decision is shown once, then
// acknowledged locally so role switches, dashboard revisits and app restarts do not
// show it again. Starting another application resets both final-decision acknowledgements.
const useApplicationNoticeVisibility = (userId, status) => {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        let active = true;
        setVisible(false);

        if (!userId || !status) {
            return () => { active = false; };
        }

        if (status === 'pending') {
            setVisible(true);
            Promise.all([
                AsyncStorage.removeItem(applicationNoticeStorageKey(userId, 'verified')),
                AsyncStorage.removeItem(applicationNoticeStorageKey(userId, 'rejected')),
            ]).catch(() => {});
            return () => { active = false; };
        }

        if (!FINAL_STATUSES.has(status)) {
            return () => { active = false; };
        }

        const storageKey = applicationNoticeStorageKey(userId, status);
        const showOnce = async () => {
            try {
                const seen = await AsyncStorage.getItem(storageKey);
                if (seen === 'true') return;
                if (active) setVisible(true);
                await AsyncStorage.setItem(storageKey, 'true');
            } catch (error) {
                // Storage failure must not hide an important application decision.
                if (active) setVisible(true);
            }
        };
        showOnce();

        return () => { active = false; };
    }, [userId, status]);

    return visible;
};

export default useApplicationNoticeVisibility;
