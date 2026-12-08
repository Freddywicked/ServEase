import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, AppState } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';
import { useAuth } from '../context/auth_context';
import { ROUTES } from '../navigation/routes';
import { useServiceRequestDraftStore } from '../store/ServiceRequestDraftStore';
import { getActiveRepair, getMyServiceRequests } from '../api/servicerequest_api';
import { formatTimeAgo, formatAiSuggestion } from '../utils/formatters';
import NotificationsModal from '../components/NotificationsModal';
import NotificationBell from '../components/NotificationBell';
import useNotificationBadge from '../hooks/useNotificationBadge';
import useApplicationNoticeVisibility from '../hooks/useApplicationNoticeVisibility';
import { useNotificationBannerStore } from '../utils/notificationBannerStore';
import { DashboardSection, DashboardItem, DashboardEmpty } from '../components/DashboardSection';

// Preview limit set to 5 items per container
const PREVIEW_LIMIT = 5;
const APPLICATION_STATUS_POLL_MS = 30000;
const APPLICATION_NOTIFICATION_TYPES = new Set(['application_approved', 'application_rejected']);
const APPLICATION_NOTICES = {
    pending: {
        title: 'Service Provider application pending',
        message: "Your application is under review. We'll notify you here when the admin makes a decision.",
        tone: 'pending',
    },
    verified: {
        title: 'Service Provider application approved',
        message: 'Congratulations! Your application has been approved. You can now switch to your Service Provider account.',
        tone: 'approved',
    },
    rejected: {
        title: 'Service Provider application declined',
        message: 'Your application was declined. Open your notifications to see the reason and review your application details.',
        tone: 'declined',
    },
};

// Formatter to match design: "Category | #SR-0000"
const formatRequestTitle = (item) => {
    if (!item) return '';
    const category = item.category || item.categoryName || 'Service Request';
    const id = item.id || item.requestId || '0000';
    return `${category} | #${id}`;
};

// Problem details come from the backend. Different endpoints / DB columns name the field differently,
// so check the known names (top-level first, then a nested request object). Nothing is hard-coded.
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

// Active Repair = a repair that is actually underway: the provider quoted, the customer approved AND
// paid. The backend only sends those, but a request that is still Pending (sent / quoted / unpaid)
// must never show here, so anything with a non-active status is dropped as a safety net too.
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
    const [notificationsVisible, setNotificationsVisible] = useState(false);
    const scrollRef = useRef(null);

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

    // A foreground push updates the status immediately. The focus handler and pending-status
    // poll cover system-tray opens and devices where Firebase is not configured.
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

    const handleNotificationsPress = () => {
        if (!notificationsVisible) {
            scrollRef.current?.scrollTo({ y: 0, animated: false });
            markNotificationsSeen();
        }
        setNotificationsVisible((visible) => !visible);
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

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView ref={scrollRef} contentContainerStyle={styles.scrollContent}>
                <View style={styles.headerRow}>
                    <View style={styles.headerTextWrap}>
                        <Text style={styles.welcomeText} numberOfLines={1} adjustsFontSizeToFit>
                            Welcome, {customerName}!
                        </Text>
                        <Text style={styles.subtitle}>What needs fixing today?</Text>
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
                        <Text style={[styles.applicationBannerTitle, styles[`${applicationNotice.tone}BannerTitle`]]}>
                            {applicationNotice.title}
                        </Text>
                        <Text style={styles.applicationBannerText}>{applicationNotice.message}</Text>
                    </View>
                )}

                <TouchableOpacity onPress={handleCreateServiceRequest} activeOpacity={0.85}>
                    <LinearGradient
                        colors={['#0255AF', '#04A5A5']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.createRequestButton}
                    >
                        <Text style={styles.createRequestText}>Create Service Request</Text>
                    </LinearGradient>
                </TouchableOpacity>

                <View style={styles.divider} />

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

            <NotificationsModal visible={notificationsVisible} onClose={() => setNotificationsVisible(false)} audience="customer" />
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: '#FFFFFF',
    },
    scrollContent: {
        paddingHorizontal: 29,
        paddingTop: 33,
        paddingBottom: 37,
    },
    headerRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 25,
    },
    headerTextWrap: {
        flex: 1,
        marginRight: 14,
    },
    welcomeText: {
        fontSize: 35,
        lineHeight: 42,
        fontWeight: '700',
        color: '#021E79',
    },
    subtitle: {
        fontSize: 15,
        lineHeight: 20,
        fontWeight: '700',
        color: '#000000',
        opacity: 0.7,
        marginTop: 9,
    },
    bellButton: {
        marginTop: 7,
        marginRight: 12,
    },
    applicationBanner: {
        borderWidth: 1,
        borderRadius: 12,
        padding: 16,
        marginBottom: 18,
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
    createRequestButton: {
        minHeight: 54,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: 'rgba(0, 0, 0, 0.3)',
        marginHorizontal: -1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    createRequestText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '700',
    },
    divider: {
        height: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.4)',
        marginTop: 26,
    },
    firstSection: {
        marginTop: 37,
    },
    nextSection: {
        marginTop: 12,
    },
});

export default CustomerDashboard;