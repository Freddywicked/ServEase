import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View, Text, TouchableOpacity, ScrollView, ActivityIndicator, RefreshControl, StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getNotifications } from '../api/servicerequest_api';
import { formatTimeAgo } from '../utils/formatters';
import { useNotificationBannerStore } from '../utils/notificationBannerStore';
import { openNotification } from '../utils/notificationActions';
import Svg, { Path } from 'react-native-svg';
import { CheckCircleIcon, ChevronLeftIcon, CloseIcon } from '../assets/icons/icons';


// Local design values (self-contained on purpose: no shared file).
const COLORS = {
    bg: '#F5F7FB',
    surface: '#FFFFFF',
    navy: '#0A1F7A',
    blue: '#0057B8',
    ink: '#0B1B4D',
    muted: '#5B6475',
    border: '#E6EAF2',
};

// Icons: the ones available in your icon files come from assets/icons; the rest are drawn inline.
const LIB = {
    'chevron-left': ChevronLeftIcon,
    'circle-check': CheckCircleIcon,
    x: CloseIcon,
};

const ICONS = {
    bell: (
        <>
            <Path d="M10.268 21a2 2 0 0 0 3.464 0"/><Path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>
        </>
    ),
    'file-text': (
        <>
            <Path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><Path d="M14 2v5a1 1 0 0 0 1 1h5"/><Path d="M10 9H8"/><Path d="M16 13H8"/><Path d="M16 17H8"/>
        </>
    ),
    'arrow-left-right': (
        <>
            <Path d="M8 3 4 7l4 4"/><Path d="M4 7h16"/><Path d="m16 21 4-4-4-4"/><Path d="M20 17H4"/>
        </>
    ),
    'currency-peso': (
        <>
            <Path d="M8 19v-14h3.5a4.5 4.5 0 1 1 0 9h-3.5" /><Path d="M18 8h-12" /><Path d="M18 11h-12" />
        </>
    ),
    'message-circle': (
        <>
            <Path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"/>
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

const NOTIFICATION_LIMIT = 50;

// Icon tile per kind of notification (colors from the improved design).
const TONES = {
    default: { bg: '#EAF1FB', fg: '#0057B8', icon: 'bell' },
    quotation: { bg: '#EAF1FB', fg: '#0057B8', icon: 'file-text' },
    negotiation: { bg: '#FFF1D6', fg: '#8A5300', icon: 'arrow-left-right' },
    payment: { bg: '#E3F6EA', fg: '#176B3A', icon: 'currency-peso' },
    message: { bg: '#EAF1FB', fg: '#0057B8', icon: 'message-circle' },
    success: { bg: '#E3F6EA', fg: '#176B3A', icon: 'circle-check' },
    declined: { bg: '#FDECEA', fg: '#B3261E', icon: 'x' },
};


const getKind = (item) => {
    const type = String(item.type || '').toLowerCase();
    const text = `${item.title || ''} ${item.message || ''}`.toLowerCase();
    const key = type && type !== 'general' ? type : `${type} ${text}`;
    if (/reject|declin/.test(key)) return 'declined';
    if (/negotiat|suggested amount/.test(key)) return 'negotiation';
    if (/message|chat/.test(type)) return 'message';
    if (/accept|approv|complet|verified/.test(key)) return 'success';
    if (/pay|receipt|payout/.test(key)) return 'payment';
    if (/quot/.test(key)) return 'quotation';
    return 'default';
};

// Small blue action line under a notification, like "Review quotation ›" in the design.
// Keys are the notification types handled in utils/notificationActions.js.
const ACTION_LABELS = {
    new_request: 'View request',
    quotation_received: 'Review quotation',
    new_message: 'Open chat',
    payment_received: 'View earnings',
    payment_request: 'Pay now or later',
    payment_negotiation: 'Check your messages',
    negotiation_accepted: 'View quotation',
    negotiation_rejected: 'View quotation',
    quotation_accepted: 'View job',
    request_accepted: 'Track request',
    request_declined: 'View details',
    schedule_proposal: 'Review schedule',
    progress_update: 'View progress',
    job_completed: 'View details',
    application_approved: 'Open dashboard',
    application_rejected: 'Review application',
};

// Same split the old dropdown used: title + message, or first sentence as the heading.
const splitNotification = (item) => {
    if (item.title) return { heading: item.title, detail: item.message || '' };
    const message = item.message || '';
    const match = message.match(/^(.+?[.!?])\s+(.+)$/);
    return match ? { heading: match[1], detail: match[2] } : { heading: message, detail: '' };
};

const isToday = (value) => {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return false;
    const now = new Date();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
};

const Notifications = ({ navigation, route }) => {
    const audience = route?.params?.audience;
    // The dashboard passes the badge count it just cleared, so the newest N rows stand out as "new".
    const [newCount, setNewCount] = useState(Number(route?.params?.newCount) || 0);
    const [readIds, setReadIds] = useState(() => new Set());
    const [notifications, setNotifications] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const receivedTick = useNotificationBannerStore((state) => state.receivedTick);

    const load = useCallback(async ({ refreshing = false } = {}) => {
        if (refreshing) setIsRefreshing(true);
        else setIsLoading(true);
        setLoadFailed(false);
        try {
            setNotifications(await getNotifications({ limit: NOTIFICATION_LIMIT, audience }));
        } catch (error) {
            setLoadFailed(true);
        } finally {
            setIsLoading(false);
            setIsRefreshing(false);
        }
    }, [audience]);

    // Load on open, and reload when a new notification arrives while the screen is open.
    useEffect(() => {
        load();
    }, [load, receivedTick]);

    // notificationActions.openNotification expects the app's navigation ref; this screen only has its own
    // navigation prop, so wrap it (same methods, and the real route name for provider/customer detection).
    const navRef = useMemo(() => ({
        isReady: () => true,
        getCurrentRoute: () => ({ name: route?.name }),
        navigate: (name, params) => navigation.navigate(name, params),
    }), [navigation, route?.name]);

    const handleOpen = (item) => {
        setReadIds((prev) => new Set(prev).add(item.id));
        openNotification(navRef, {
            id: item.id,
            type: item.type,
            requestId: item.requestId ?? item.requestRef ?? item.serviceRequestId ?? null,
            title: item.title,
            message: item.message,
            createdAt: item.createdAt,
        });
    };

    const groups = useMemo(() => {
        const rows = notifications.map((item, index) => ({ item, isNew: index < newCount && !readIds.has(item.id) }));
        const today = rows.filter((r) => isToday(r.item.createdAt));
        const earlier = rows.filter((r) => !isToday(r.item.createdAt));
        return [
            { label: 'Today', rows: today },
            { label: 'Earlier', rows: earlier },
        ].filter((g) => g.rows.length > 0);
    }, [notifications, newCount, readIds]);

    const shownNew = notifications.filter((item, index) => index < newCount && !readIds.has(item.id)).length;

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.backButton}
                    onPress={() => navigation.goBack()}
                    accessibilityRole="button"
                    accessibilityLabel="Go back"
                >
                    <Icon name="chevron-left" size={22} color="#0A1F7A" />
                </TouchableOpacity>
                <Text style={styles.title} accessibilityRole="header">Notifications</Text>
                {shownNew > 0 ? (
                    <TouchableOpacity
                        style={styles.markRead}
                        onPress={() => setNewCount(0)}
                        accessibilityRole="button"
                        accessibilityLabel="Mark all as read"
                    >
                        <Text style={styles.markReadText}>Mark all read</Text>
                    </TouchableOpacity>
                ) : null}
            </View>

            <ScrollView
                contentContainerStyle={styles.content}
                showsVerticalScrollIndicator={false}
                refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => load({ refreshing: true })} tintColor={COLORS.blue} />}
            >
                {shownNew > 0 ? (
                    <View style={styles.newChip}>
                        <Text style={styles.newChipText}>{shownNew} new</Text>
                    </View>
                ) : null}

                {isLoading ? (
                    <ActivityIndicator color={COLORS.blue} style={styles.stateWrap} />
                ) : loadFailed ? (
                    <TouchableOpacity style={styles.stateWrap} onPress={() => load()} accessibilityRole="button">
                        <Text style={[styles.stateText, styles.retryText]}>Couldn't load. Tap to retry.</Text>
                    </TouchableOpacity>
                ) : notifications.length === 0 ? (
                    <View style={styles.stateWrap}>
                        <Text style={styles.stateText}>No notifications yet</Text>
                    </View>
                ) : (
                    groups.map((group) => (
                        <View key={group.label}>
                            <Text style={styles.groupLabel}>{group.label}</Text>
                            {group.rows.map(({ item, isNew }) => {
                                const kind = getKind(item);
                                const tone = TONES[kind];
                                const { heading, detail } = splitNotification(item);
                                return (
                                    <TouchableOpacity
                                        key={item.id}
                                        style={[styles.card, isNew && styles.cardNew]}
                                        activeOpacity={0.8}
                                        onPress={() => handleOpen(item)}
                                        accessibilityRole="button"
                                        accessibilityLabel={`${heading}. ${detail}`}
                                        accessibilityHint={ACTION_LABELS[item.type] ? `${ACTION_LABELS[item.type]}` : 'Opens the notification'}
                                    >
                                        <View style={[styles.iconTile, { backgroundColor: tone.bg }]}>
                                            <Icon name={tone.icon} size={22} color={tone.fg} />
                                        </View>
                                        <View style={styles.cardBody}>
                                            <Text style={[styles.heading, isNew ? styles.headingNew : null]}>{heading}</Text>
                                            {detail ? <Text style={styles.detail}>{detail}</Text> : null}
                                            <Text style={styles.time}>{formatTimeAgo(item.createdAt)}</Text>
                                            {ACTION_LABELS[item.type] ? (
                                                <Text style={styles.action}>{ACTION_LABELS[item.type]} ›</Text>
                                            ) : null}
                                        </View>
                                        {isNew ? <View style={styles.dot} accessibilityLabel="New" /> : null}
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    ))
                )}
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: COLORS.bg },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingTop: 12,
    },
    backButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: COLORS.surface,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        alignItems: 'center',
        justifyContent: 'center',
    },
    title: { flex: 1, marginLeft: 12, fontSize: 26, lineHeight: 32, fontWeight: '700', color: COLORS.navy },
    markRead: { minHeight: 44, justifyContent: 'center', paddingLeft: 8 },
    markReadText: { fontSize: 13, fontWeight: '600', color: COLORS.blue },

    content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 140 }, // clears the floating navbar
    newChip: {
        alignSelf: 'flex-start',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 999,
        backgroundColor: '#E6EFFD',
    },
    newChipText: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: '#1A4FA3' },
    groupLabel: {
        marginTop: 18,
        marginBottom: 8,
        fontSize: 12,
        lineHeight: 16,
        fontWeight: '600',
        letterSpacing: 1,
        textTransform: 'uppercase',
        color: '#4A5368',
    },

    card: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        padding: 14,
        marginBottom: 10,
        backgroundColor: COLORS.surface,
        borderWidth: 1,
        borderColor: COLORS.border,
        borderRadius: 18,
    },
    cardNew: { backgroundColor: '#F3F8FF', borderColor: '#CFE0F7' },
    iconTile: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    iconImage: { width: 22, height: 22, resizeMode: 'contain' },
    iconGlyph: { fontSize: 20, lineHeight: 24, fontWeight: '700' },
    cardBody: { flex: 1, marginLeft: 12 },
    heading: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: COLORS.ink },
    headingNew: { fontWeight: '700' },
    detail: { fontSize: 13, lineHeight: 18, color: COLORS.muted, marginTop: 2 },
    time: { fontSize: 12, lineHeight: 16, color: COLORS.muted, marginTop: 6 },
    action: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: COLORS.blue, marginTop: 6 },
    dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.blue, marginLeft: 8, marginTop: 6 },

    stateWrap: { paddingVertical: 40, alignItems: 'center', minHeight: 44, justifyContent: 'center' },
    stateText: { fontSize: 14, color: COLORS.muted, textAlign: 'center' },
    retryText: { color: COLORS.blue, fontWeight: '600' },
});

export default Notifications;