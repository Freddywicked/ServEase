import React, { useEffect, useState } from 'react';
import { View, Image, Text, TouchableOpacity, Keyboard, Platform, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useChatUnreadCount, useChatUnreadPolling } from '../utils/chatUnread';
import {
    useProviderBadgeCounts,
    useProviderBadgePolling,
    markProviderTabSeen,
    setProviderViewingTab,
} from '../utils/providerTabBadges';
import { createMainTabState } from '../navigation/mainTabBackNavigation';

// Local design values (self-contained on purpose: no shared file).
const COLORS = {
    bg: '#F5F7FB',
    danger: '#D32F2F',
    muted: '#5B6475',
    navy: '#0A1F7A',
    surface: '#FFFFFF',
};
const SHADOW_FLOAT = {
    shadowColor: '#0A1F7A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 10,
};

const NAVY = COLORS.navy;


const REQUEST_ICON_SIZE = { width: 24, height: 23 };

const TAB_ITEMS = [
    { key: 'ServiceProviderDashboard', label: 'Home', activeIcon: require('../assets/icon_home_white.png'), inactiveIcon: require('../assets/icon_home_colored.png') },
    { key: 'IncomingServiceRequest', label: 'Requests', activeIcon: require('../assets/icon_request_white.png'), inactiveIcon: require('../assets/icon_request_colored.png'), iconStyle: REQUEST_ICON_SIZE },
    { key: 'Jobs', label: 'Jobs', activeIcon: require('../assets/icon_tools_white.png'), inactiveIcon: require('../assets/icon_tools_colored.png') },
    { key: 'MessageServiceProvider', label: 'Chat', activeIcon: require('../assets/icon_chatbubble_white.png'), inactiveIcon: require('../assets/icon_chatbubble_colored.png') },
    { key: 'ServiceProviderProfile', label: 'Profile', activeIcon: require('../assets/icon_profile_white.png'), inactiveIcon: require('../assets/icon_profile_colored.png') },
];

const ACTIVE_TAB_BY_ROUTE = {
    ServiceProviderNotifications: 'ServiceProviderDashboard', // full Notifications screen opened from the bell; Home stays highlighted
    ServiceProviderDashboard: 'ServiceProviderDashboard',
    IncomingServiceRequest: 'IncomingServiceRequest',
    ViewServiceRequest: 'IncomingServiceRequest', // opened from Requests
    Jobs: 'Jobs',
    MessageServiceProvider: 'MessageServiceProvider',
    ServiceProviderProfile: 'ServiceProviderProfile',
    ProviderReviews: 'ServiceProviderProfile',
    Earnings: 'ServiceProviderDashboard', // Earnings lives under Home
    ServiceProviderHistory: 'ServiceProviderDashboard', // History lives under Home
    ProviderHistoryDetails: 'ServiceProviderDashboard', // opened from History
    JobUpdateStatus: 'Jobs', // opened from Jobs
    JobAdditionalParts: 'Jobs', // opened from Jobs
};

const SEEN_KEY_BY_TAB = {
    IncomingServiceRequest: 'requests',
    Jobs: 'jobs',
};

const SEEN_KEY_BY_ROUTE = {
    IncomingServiceRequest: 'requests',
    Jobs: 'jobs',
};

const ServiceProviderNavBar = ({ navigationRef, routeName }) => {
    const insets = useSafeAreaInsets();
    const activeTab = ACTIVE_TAB_BY_ROUTE[routeName];

    useChatUnreadPolling(!!activeTab);
    const unreadChatCount = useChatUnreadCount();

    useProviderBadgePolling(!!activeTab);
    const { requests: newRequestCount, jobs: newJobCount } = useProviderBadgeCounts();

    useEffect(() => {
        setProviderViewingTab(SEEN_KEY_BY_ROUTE[routeName] || null);
    }, [routeName]);

    const badgeCounts = {
        IncomingServiceRequest: newRequestCount,
        Jobs: newJobCount,
        MessageServiceProvider: unreadChatCount,
    };
    const badgeWord = { MessageServiceProvider: 'unread' }; // everything else reads "new"

    const [keyboardVisible, setKeyboardVisible] = useState(false);
    useEffect(() => {
        const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
        const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
        const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
        const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
        return () => {
            showSub.remove();
            hideSub.remove();
        };
    }, []);

    if (!activeTab || keyboardVisible) return null;

    const handlePress = (tabKey) => {
        const seenKey = SEEN_KEY_BY_TAB[tabKey];
        if (seenKey) markProviderTabSeen(seenKey);
        if (tabKey === routeName || !navigationRef.isReady()) return;
        navigationRef.reset(createMainTabState(tabKey, 'ServiceProviderDashboard'));
    };

    return (
        <View style={[styles.wrapper, { paddingBottom: Math.max(insets.bottom, 8) }]}>
            <View style={styles.bar}>
                {TAB_ITEMS.map((tab) => {
                    const isActive = tab.key === activeTab;
                    const badgeCount = badgeCounts[tab.key] || 0;
                    return (
                        <TouchableOpacity
                            key={tab.key}
                            style={styles.tabItem}
                            onPress={() => handlePress(tab.key)}
                            accessibilityRole="button"
                            accessibilityLabel={badgeCount > 0 ? `${tab.label}, ${badgeCount} ${badgeWord[tab.key] || 'new'}` : tab.label}
                            accessibilityState={{ selected: isActive }}
                        >
                            <View style={styles.iconSlot}>
                                <View style={[styles.iconWrap, isActive && styles.iconWrapActive]}>
                                    <Image source={tab.inactiveIcon} style={[styles.icon, tab.iconStyle, isActive ? styles.iconActive : styles.iconInactive]} />
                                </View>
                                {badgeCount > 0 && (
                                    <View style={styles.badge}>
                                        <Text style={styles.badgeText}>{badgeCount > 99 ? '99+' : badgeCount}</Text>
                                    </View>
                                )}
                            </View>
                            <Text style={[styles.label, isActive && styles.labelActive]}>{tab.label}</Text>
                        </TouchableOpacity>
                    );
                })}
            </View>
        </View>
    );
};

const styles = StyleSheet.create({
    // Floating bar, same as the improved design: 72px tall, 28px radius, soft shadow.
    wrapper: {
        paddingHorizontal: 16,
        paddingTop: 4,
        backgroundColor: COLORS.bg,
    },
    bar: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 72,
        backgroundColor: COLORS.surface,
        borderRadius: 28,
        paddingHorizontal: 8,
        ...SHADOW_FLOAT,
    },
    tabItem: {
        flex: 1,
        minWidth: 60,
        minHeight: 56,
        alignItems: 'center',
        justifyContent: 'center',
    },
    // Active tab = navy pill (46 x 30) behind a white icon.
    iconWrap: {
        width: 46,
        height: 30,
        borderRadius: 15,
        overflow: 'hidden', // clips the fill to the pill
        alignItems: 'center',
        justifyContent: 'center',
    },
    iconWrapActive: {
        backgroundColor: NAVY,
    },
    icon: {
        width: 22,
        height: 22,
        resizeMode: 'contain',
    },
    // The same glyph is tinted: white on the navy pill, muted grey when inactive
    // (instead of a separate *_white.png, which can carry its own square background).
    iconActive: {
        tintColor: '#FFFFFF',
    },
    iconInactive: {
        tintColor: COLORS.muted,
    },
    // Red unread badge, sits on the top-right of the icon pill (outside the clipped pill).
    iconSlot: {
        width: 46,
        height: 30,
    },
    badge: {
        position: 'absolute',
        top: -6,
        right: -4,
        minWidth: 18,
        height: 18,
        borderRadius: 9,
        paddingHorizontal: 4,
        backgroundColor: COLORS.danger,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
        borderColor: '#FFFFFF',
        zIndex: 2,
    },
    badgeText: {
        fontSize: 11,
        lineHeight: 14,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    label: {
        fontFamily: 'Poppins-Regular', // Figma font; assets/fonts/Poppins-Regular.ttf (falls back to the system font if missing)
        fontSize: 12,
        lineHeight: 16,
        color: COLORS.muted,
        marginTop: 3,
    },
    labelActive: {
        color: NAVY,
        fontWeight: '700',
    },
});

export default ServiceProviderNavBar;