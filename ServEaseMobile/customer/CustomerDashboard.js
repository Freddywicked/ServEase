import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, AppState } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';
import { useAuth } from '../context/auth_context';
import { ROUTES } from '../navigation/routes';
import { useServiceRequestDraftStore } from '../store/ServiceRequestDraftStore';
import { getActiveRepair, getMyServiceRequests } from '../api/servicerequest_api';
import { formatTimeAgo, formatAiSuggestion } from '../utils/formatters';
import NotificationBell from '../components/NotificationBell';
import useNotificationBadge from '../hooks/useNotificationBadge';
import useApplicationNoticeVisibility from '../hooks/useApplicationNoticeVisibility';
import { useNotificationBannerStore } from '../utils/notificationBannerStore';
import { DashboardSection, DashboardItem, DashboardEmpty } from '../components/DashboardSection';
import { PlusIcon, ChevronRightIcon, ClockIcon, CheckCircleIcon, CloseIcon } from '../assets/icons';

// Local palette (this screen is self-contained on purpose).
const C = {
    bg: '#F5F7FB',
    ink: '#0B1B4D',
    navy: '#0A1F7A',
    blue: '#0057B8',
    teal: '#00897B',
    muted: '#5B6475',
};

// Preview limit set to 5 items per container
const PREVIEW_LIMIT = 5;
const APPLICATION_STATUS_POLL_MS = 30000;
const APPLICATION_NOTIFICATION_TYPES = new Set(['application_approved', 'application_rejected']);
const APPLICATION_NOTICES = {
    pending: {
        title: 'Service Provider application pending',
        message: "Your application is under review. We'll notify you here when the admin makes a decision.",
        tone: 'pending',
        Icon: ClockIcon,
    },
    verified: {
        title: 'Service Provider application approved',
        message: 'Congratulations! Your application has been approved. You can now switch to your Service Provider account.',
        tone: 'approved',
        Icon: CheckCircleIcon,
    },
    rejected: {
        title: 'Service Provider application declined',
        message: 'Your application was declined. Open your notifications to see the reason and review your application details.',
        tone: 'declined',
        Icon: CloseIcon,
    },
};
const BANNER_ICON_COLORS = {
    pending: '#854D0E',
    approved: '#166534',
    declined: '#991B1B',
};

const formatRequestTitle = (item) => {
    if (!item) return '';
    const category = item.category || item.categoryName || 'Service Request';
    const id = item.id || item.requestId || '0000';
    return `${category} | #${id}`;
};

const PROBLEM_DETAIL_KEYS = [
    'problemDescription', 'problem_description', 'problemDetails', 'problem_details',
    'issueDescription', 'issue_description', 'description', 'details',
    'issue', 'problem', 'concern', 'summary', 'notes',
];
const NESTED_REQUEST_KEYS = ['serviceRequest', 'service_request', 'request'];

const readDetailText = (source) => {
    if (!source || typeof source !== 'object') return '';
    for (const key of PROBLEM_DETAIL_KEYS) {
        const value = source[key];
        if (typeof value === 'string' && value.trim()) return value.replace(/\s+/g, ' ').trim();
    }
    return '';
};

const getProblemDetails = (item) => {
    if (!item) return '';
    const direct = readDetailText(item);
    if (direct) return direct;
    for (const key of NESTED_REQUEST_KEYS) {
        const nested = readDetailText(item[key]);
        if (nested) return nested;
    }
    return item.aiDiagnosis ? String(formatAiSuggestion(item.aiDiagnosis) || '').trim() : '';
};

const ACTIVE_REPAIR_STATUSES = ['approved', 'in progress', 'in_progress', 'ongoing', 'active'];
const isActiveRepair = (item) => {
    const status = String(item?.status ?? item?.statusLabel ?? '').trim().toLowerCase();
    return !status || ACTIVE_REPAIR_STATUSES.includes(status);
};

const CustomerDashboard = ({ navigation }) => {
    const { user, provider, refreshUser } = useAuth();
    const resetDraft = useServiceRequestDraftStore((state) => state.resetDraft);
    const { count: notificationCount, markSeen: markNotificationsSeen } = useNotificationBadge({ audience: 'customer' });
    const receivedTick = useNotificationBannerStore((state) => state.receivedTick);
    const customerName = user?.name || 'Customer';
    const applicationStatus = provider?.verification_status ?? null;
    const applicationNotice = APPLICATION_NOTICES[applicationStatus];
    const showApplicationNotice = useApplicationNoticeVisibility(user?.user_id, applicationStatus);

    const [activeRepairs, setActiveRepairs] = useState([]);
    const [recentHistory, setRecentHistory] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);

    const loadDashboardData = useCallback(async () => {
        setLoadFailed(false);
        const [repairResult, historyResult] = await Promise.allSettled([
            getActiveRepair(),
            getMyServiceRequests(),
        ]);

        if (repairResult.status === 'fulfilled' && repairResult.value) {
            const activeData = Array.isArray(repairResult.value)
                ? repairResult.value
                : [repairResult.value];
            setActiveRepairs(activeData.filter(isActiveRepair).slice(0, PREVIEW_LIMIT));
        } else {
            setActiveRepairs([]);
        }

        if (historyResult.status === 'fulfilled' && historyResult.value) {
            setRecentHistory(historyResult.value.slice(0, PREVIEW_LIMIT));
        }

        if (repairResult.status === 'rejected' || historyResult.status === 'rejected') {
            setLoadFailed(true);
        }
        setIsLoading(false);
    }, []);

    const refreshApplicationStatus = useCallback(
        () => refreshUser().catch(() => {}),
        [refreshUser],
    );

    useFocusEffect(
        useCallback(() => {
            loadDashboardData();
            refreshApplicationStatus();
            const timer = applicationStatus === 'pending'
                ? setInterval(() => {
                    if (AppState.currentState === 'active') refreshApplicationStatus();
                }, APPLICATION_STATUS_POLL_MS)
                : null;
            return () => {
                if (timer) clearInterval(timer);
            };
        }, [loadDashboardData, refreshApplicationStatus, applicationStatus])
    );

    useEffect(() => {
        if (!receivedTick) return;
        const notificationType = useNotificationBannerStore.getState().current?.type;
        if (!notificationType || APPLICATION_NOTIFICATION_TYPES.has(notificationType)) {
            refreshApplicationStatus();
        }
    }, [receivedTick, refreshApplicationStatus]);

    const handleCreateServiceRequest = () => {
        resetDraft();
        navigation.navigate(ROUTES.CREATE_SERVICE_REQUEST);
    };

    // Opens the full Notifications screen (replaces the small dropdown).
    // newCount lets that screen highlight the notifications that were new when the bell was tapped.
    const handleNotificationsPress = () => {
        markNotificationsSeen();
        navigation.navigate('CustomerNotifications', { audience: 'customer', newCount: notificationCount });
    };

    const goToTrack = () => navigation.navigate(ROUTES.TRACK);
    const goToHistory = () => navigation.navigate('History');
    const goToHistoryDetails = (requestId) => navigation.navigate('HistoryDetails', { requestId });

    const activeItems = activeRepairs.map((item) => ({
        id: item.id || item.requestId,
        title: formatRequestTitle(item),
        summary: getProblemDetails(item) || 'No summary available.',
    }));

    const historyItems = recentHistory.map((item) => ({
        id: item.id,
        title: formatRequestTitle(item),
        summary: `${item.status} · ${formatTimeAgo(item.createdAt)}`,
    }));

    const emptyMessage = (fallback) => (loadFailed ? "Couldn't load. Tap to retry." : fallback);

    const NoticeIcon = applicationNotice?.Icon;

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                <View style={styles.headerRow}>
                    <View style={styles.headerTextWrap}>
                        <Text style={styles.subtitle}>What needs fixing today?</Text>
                        <Text style={styles.welcomeText} numberOfLines={1} adjustsFontSizeToFit>
                            Welcome, {customerName}!
                        </Text>
                    </View>
                    <NotificationBell
                        count={notificationCount}
                        onPress={handleNotificationsPress}
                        style={styles.bellButton}
                    />
                </View>

                {applicationNotice && showApplicationNotice && (
                    <View
                        style={[styles.applicationBanner, styles[`${applicationNotice.tone}Banner`]]}
                        accessibilityRole="alert"
                        accessibilityLiveRegion="polite"
                        accessibilityLabel={applicationNotice.title}
                    >
                        <View style={styles.applicationBannerIcon}>
                            <NoticeIcon width={20} height={20} color={BANNER_ICON_COLORS[applicationNotice.tone]} />
                        </View>
                        <View style={styles.applicationBannerBody}>
                            <Text style={[styles.applicationBannerTitle, styles[`${applicationNotice.tone}BannerTitle`]]}>
                                {applicationNotice.title}
                            </Text>
                            <Text style={styles.applicationBannerText}>{applicationNotice.message}</Text>
                        </View>
                    </View>
                )}

                <TouchableOpacity
                    onPress={handleCreateServiceRequest}
                    activeOpacity={0.85}
                    style={styles.heroShadow}
                    accessibilityRole="button"
                    accessibilityLabel="Create Service Request"
                >
                    <LinearGradient
                        colors={[C.blue, C.teal]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.hero}
                    >
                        <View style={styles.heroIconWrap}>
                            <PlusIcon width={24} height={24} color="#FFFFFF" />
                        </View>
                        <View style={styles.heroTextWrap}>
                            <Text style={styles.heroTitle}>Create Service Request</Text>
                            <Text style={styles.heroSub}>Takes about 2 minutes</Text>
                        </View>
                        <ChevronRightIcon width={22} height={22} color="#FFFFFF" />
                    </LinearGradient>
                </TouchableOpacity>

                {/* Active Repair Container (Displays up to 5 items) */}
                <DashboardSection title="Active Repair" onActionPress={goToTrack} style={styles.firstSection}>
                    {isLoading || activeItems.length === 0 ? (
                        <DashboardEmpty
                            loading={isLoading}
                            message={emptyMessage('No Active Repair')}
                            onPress={loadFailed ? loadDashboardData : undefined}
                        />
                    ) : (
                        activeItems.map((item, index) => (
                            <DashboardItem
                                key={item.id}
                                isFirst={index === 0}
                                title={item.title}
                                summary={item.summary}
                                onPress={goToTrack}
                            />
                        ))
                    )}
                </DashboardSection>

                {/* History Container (Displays up to 5 items) */}
                <DashboardSection title="History" onActionPress={goToHistory} style={styles.nextSection}>
                    {isLoading || historyItems.length === 0 ? (
                        <DashboardEmpty
                            loading={isLoading}
                            message={emptyMessage('No history yet')}
                            onPress={loadFailed ? loadDashboardData : undefined}
                        />
                    ) : (
                        historyItems.map((item, index) => (
                            <DashboardItem
                                key={item.id}
                                isFirst={index === 0}
                                title={item.title}
                                summary={item.summary}
                                onPress={() => goToHistoryDetails(item.id)}
                            />
                        ))
                    )}
                </DashboardSection>
            </ScrollView>

        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: C.bg,
    },
    scrollContent: {
        paddingHorizontal: 20,
        paddingTop: 28,
        paddingBottom: 37,
    },
    headerRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    headerTextWrap: {
        flex: 1,
        marginRight: 14,
    },
    subtitle: {
        fontSize: 14,
        lineHeight: 20,
        color: C.muted,
    },
    welcomeText: {
        fontSize: 26,
        lineHeight: 34,
        fontWeight: '700',
        color: C.navy,
        marginTop: 2,
        letterSpacing: -0.26,
    },
    bellButton: {
        marginLeft: 4,
    },
    applicationBanner: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        borderWidth: 1,
        borderRadius: 16,
        padding: 14,
        marginTop: 18,
    },
    applicationBannerIcon: {
        marginTop: 1,
        marginRight: 10,
    },
    applicationBannerBody: {
        flex: 1,
    },
    pendingBanner: {
        borderColor: '#F2C94C',
        backgroundColor: '#FFFBEB',
    },
    approvedBanner: {
        borderColor: '#86C5A0',
        backgroundColor: '#F0FDF4',
    },
    declinedBanner: {
        borderColor: '#E5A2A2',
        backgroundColor: '#FEF2F2',
    },
    applicationBannerTitle: {
        fontSize: 15,
        lineHeight: 20,
        fontWeight: '700',
        marginBottom: 4,
    },
    pendingBannerTitle: {
        color: '#854D0E',
    },
    approvedBannerTitle: {
        color: '#166534',
    },
    declinedBannerTitle: {
        color: '#991B1B',
    },
    applicationBannerText: {
        fontSize: 14,
        lineHeight: 20,
        color: '#484040',
    },
    heroShadow: {
        marginTop: 18,
        borderRadius: 22,
        backgroundColor: C.blue,
        shadowColor: C.blue,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.25,
        shadowRadius: 20,
        elevation: 6,
    },
    hero: {
        height: 92,
        borderRadius: 22,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 18,
    },
    heroIconWrap: {
        width: 46,
        height: 46,
        borderRadius: 23,
        backgroundColor: 'rgba(255, 255, 255, 0.22)',
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 14,
    },
    heroTextWrap: {
        flex: 1,
    },
    heroTitle: {
        fontSize: 18,
        lineHeight: 24,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    heroSub: {
        fontSize: 13,
        lineHeight: 18,
        color: '#FFFFFF',
    },
    firstSection: {
        marginTop: 20,
    },
    nextSection: {
        marginTop: 14,
    },
});

export default CustomerDashboard;