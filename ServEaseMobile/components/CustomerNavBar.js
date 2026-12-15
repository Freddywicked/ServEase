import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, Keyboard, Platform, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useChatUnreadCount, useChatUnreadPolling } from '../utils/chatUnread';
import { useTrackBadges, useTrackBadgePolling } from '../utils/trackBadges';
import { createMainTabState } from '../navigation/mainTabBackNavigation';
import Svg, { Circle, Path } from 'react-native-svg';
import { HomeIcon, SearchIcon, WrenchIcon } from '../assets/icons/icons';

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

// Icons: the ones available in your icon files come from assets/icons; the rest are drawn inline.
const LIB = {
    house: HomeIcon,
    search: SearchIcon,
    wrench: WrenchIcon,
};

const ICONS = {
    'message-circle': (
        <>
            <Path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"/>
        </>
    ),
    'user-round': (
        <>
            <Circle cx="12" cy="8" r="5"/><Path d="M20 21a8 8 0 0 0-16 0"/>
        </>
    ),
};

const Icon = ({ name, size = 24, color = '#0A1F7A', strokeWidth = 2 }) => {
    const Lib = LIB[name];
    if (Lib) return <Lib width={size} height={size} color={color} strokeWidth={strokeWidth} />;
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
            {ICONS[name]}
        </Svg>
    );
};

const NAVY = COLORS.navy;

const TAB_ITEMS = [
    { key: 'CustomerDashboard', label: 'Home', icon: 'house' },
    { key: 'FindServiceProvider', label: 'Find', icon: 'search' },
    { key: 'Track', label: 'Track', icon: 'wrench' },
    { key: 'MessageCustomer', label: 'Chat', icon: 'message-circle' },
    { key: 'CustomerProfile', label: 'Profile', icon: 'user-round' },
];

const ACTIVE_TAB_BY_ROUTE = {
    CustomerNotifications: 'CustomerDashboard', // full Notifications screen opened from the bell; Home stays highlighted
    CustomerDashboard: 'CustomerDashboard',
    FindServiceProvider: 'FindServiceProvider',
    ProviderDetails: 'FindServiceProvider', // opened from Find, so Find stays highlighted
    Track: 'Track',
    MessageCustomer: 'MessageCustomer',
    CustomerProfile: 'CustomerProfile',
    History: 'CustomerDashboard', // History lives under Home
    HistoryDetails: 'CustomerDashboard', // opened from History
    CreateServiceRequest: 'CustomerDashboard',
    AIDiagnosis: 'CustomerDashboard',
    AIResult: 'CustomerDashboard',
    RecommendServiceProvider: 'CustomerDashboard',
    SubmitServiceRequest: 'CustomerDashboard',
    RequestDetails: 'Track',
    RepairDetails: 'Track', // expanded tracking opened from the View button on a Track card
    Payment: 'Track',
    Ratings: 'Track',
};


const CustomerNavBar = ({ navigationRef, routeName }) => {
    const insets = useSafeAreaInsets();
    const activeTab = ACTIVE_TAB_BY_ROUTE[routeName];

    useChatUnreadPolling(!!activeTab);
    const unreadChatCount = useChatUnreadCount();
    useTrackBadgePolling(!!activeTab, routeName);
    const { counts: trackCounts, markNavSeen } = useTrackBadges();
    const badgeCounts = { MessageCustomer: unreadChatCount, Track: trackCounts.nav };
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

    useEffect(() => {
        if (routeName === 'Track' && trackCounts.nav > 0) markNavSeen();
    }, [routeName, trackCounts.nav, markNavSeen]);

    if (!activeTab || keyboardVisible) return null;

    const handlePress = (tabKey) => {
        if (tabKey === 'Track') markNavSeen();
        if (tabKey === routeName || !navigationRef.isReady()) return;
        navigationRef.reset(createMainTabState(tabKey, 'CustomerDashboard'));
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
                            accessibilityLabel={badgeCount > 0 ? `${tab.label}, ${badgeCount} unread` : tab.label}
                            accessibilityState={{ selected: isActive }}
                        >
                            <View style={styles.iconSlot}>
                                <View style={[styles.iconWrap, isActive && styles.iconWrapActive]}>
                                    <Icon name={tab.icon} size={22} color={isActive ? '#FFFFFF' : COLORS.muted} />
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

export default CustomerNavBar;