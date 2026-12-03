import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, TouchableOpacity, ScrollView, ActivityIndicator, StyleSheet, Modal, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';
import { useAuth, VERIFIED_STATUS } from '../context/auth_context';
import { getProviderProfile, getProviderUnavailableSlots, setProviderSlotAvailability } from '../api/client';
import { ROUTES } from '../navigation/routes';
import { getCategories, getProviderDashboard } from '../api/servicerequest_api';
import { getProviderEarnings } from '../api/providerWork_api';
import { formatPeso } from '../utils/provider_formatters';
import NotificationsModal from '../components/NotificationsModal';
import NotificationBell from '../components/NotificationBell';
import useNotificationBadge from '../hooks/useNotificationBadge';
import { DashboardSection, DashboardEmpty } from '../components/DashboardSection';
import { formatAiSuggestion, formatTimeAgo } from '../utils/formatters';
import { getProviderHistory } from '../api/history_api';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const FIRST_HOUR = 9;
const LAST_HOUR = 16;
const TIME_SLOTS = Array.from({ length: LAST_HOUR - FIRST_HOUR + 1 }, (_, index) => {
    const hour = FIRST_HOUR + index;
    const suffix = hour >= 12 ? 'PM' : 'AM';
    const display = hour % 12 === 0 ? 12 : hour % 12;
    return { value: `${String(hour).padStart(2, '0')}:00`, label: `${display}:00 ${suffix}` };
});

const toDateKey = (date) => {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
};

const buildMonthCells = (year, month) => {
    const leading = new Date(year, month, 1).getDay();
    const total = new Date(year, month + 1, 0).getDate();
    const cells = Array(leading).fill(null);
    for (let day = 1; day <= total; day += 1) {
        cells.push(new Date(year, month, day));
    }
    return cells;
};

// Updated: Previews up to 5 items per section dynamically
const PREVIEW_LIMIT = 5;

const STAT_CARDS = [
    { label: 'Active jobs', keys: ['activeJobs', 'active_jobs', 'active'] },
    { label: 'This month', keys: ['thisMonth', 'this_month', 'jobsThisMonth', 'completedThisMonth'] },
    { label: 'Rating', keys: ['rating', 'averageRating', 'average_rating', 'avgRating'], decimals: 1 },
];

const readStat = (stats, keys) => {
    for (const key of keys) {
        if (stats?.[key] !== undefined && stats[key] !== null) return stats[key];
    }
    return null;
};

const formatStat = (value, decimals) => {
    if (value === null || !Number.isFinite(Number(value))) return '–';
    return decimals ? Number(value).toFixed(decimals) : String(Number(value));
};

// Standardized Title Helper: "Customer Name | #SR-XXXX"
const rowTitle = (item) => {
    const customer = item.customerName || item.customer_name || item.name || 'Service Request';
    const reqNum = item.requestNumber || item.requestId || item.id || '0000';
    return `${customer} | #${reqNum}`;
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

// Problem details only - the status is shown separately on the right side of the row.
const rowSummary = (item) => {
    if (!item) return '';
    const direct = readDetailText(item);
    if (direct) return direct;
    for (const key of NESTED_REQUEST_KEYS) {
        const nested = readDetailText(item[key]);
        if (nested) return nested;
    }
    return item.aiDiagnosis ? String(formatAiSuggestion(item.aiDiagnosis) || '').trim() : '';
};

// "in_progress" -> "In Progress" (value itself comes from the backend)
const rowStatus = (item) => {
    const raw = item?.statusLabel || item?.status || item?.request?.status || '';
    return String(raw)
        .replace(/[_-]+/g, ' ')
        .trim()
        .replace(/\w\S*/g, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
};

// Row used by the Pending Request / Active Repair containers:
// title (left) + optional status (right) on top, single-line problem details below.
const RequestRow = ({ isFirst, title, summary, status, onPress }) => (
    <TouchableOpacity
        activeOpacity={0.8}
        onPress={onPress}
        style={[styles.requestRow, isFirst ? styles.requestRowFirst : styles.requestRowNext]}
    >
        <View style={styles.requestRowHeader}>
            <Text style={styles.requestRowTitle} numberOfLines={1}>{title}</Text>
            {!!status && <Text style={styles.requestRowStatus} numberOfLines={1}>{status}</Text>}
        </View>
        <Text style={styles.requestRowSummary} numberOfLines={1} ellipsizeMode="tail">{summary}</Text>
    </TouchableOpacity>
);

const ServiceProviderDashboard = ({ navigation }) => {
    const { user, provider, refreshUser } = useAuth();
    const isVerified = provider?.verification_status === VERIFIED_STATUS;
    const { count: notificationCount, markSeen: markNotificationsSeen } = useNotificationBadge({ audience: 'provider' });

    const [profile, setProfile] = useState(null);
    const [categoryOptions, setCategoryOptions] = useState([]);
    const [stats, setStats] = useState(null);
    const [activeRepairs, setActiveRepairs] = useState([]); // Array to handle up to 5 active jobs
    const [notifications, setNotifications] = useState([]);
    const [pendingRequests, setPendingRequests] = useState([]);
    const [recentHistory, setRecentHistory] = useState([]);
    const [loadFailed, setLoadFailed] = useState(false);

    const [calendarVisible, setCalendarVisible] = useState(false);
    const [viewMonth, setViewMonth] = useState(() => {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), 1);
    });
    const [unavailableSlots, setUnavailableSlots] = useState([]);
    const [selectedDate, setSelectedDate] = useState(null);
    const [selectedTime, setSelectedTime] = useState(null);
    const [savingDate, setSavingDate] = useState(false);

    const [notificationsVisible, setNotificationsVisible] = useState(false);
    const [earningsSummary, setEarningsSummary] = useState(null);

    const categoryNames = categoryOptions
        .flatMap((option) => option.specializationNames ?? [option.label])
        .map((name) => name.toLowerCase());
    const providerName = user?.name || 'Provider';
    const categories = (profile?.specializations || []).filter((item) => categoryNames.includes(String(item).toLowerCase()));
    const providerTitle = categories[0] ? `${categories[0]} Provider` : 'Service Provider';

    const loadProfile = useCallback(async () => {
        try {
            const data = await getProviderProfile();
            setProfile(data?.provider ?? null);
        } catch (error) {}
    }, []);

    const loadCategories = useCallback(async () => {
        try {
            setCategoryOptions(await getCategories());
        } catch (error) {}
    }, []);

    const loadDashboard = useCallback(async () => {
        try {
            const data = await getProviderDashboard();
            setStats(data.stats ?? null);
            
            // Flexibly extract active repair data (array or single object from API response)
            if (data.activeRepair) {
                const repairs = Array.isArray(data.activeRepair) ? data.activeRepair : [data.activeRepair];
                setActiveRepairs(repairs.slice(0, PREVIEW_LIMIT));
            } else if (data.activeRepairs) {
                setActiveRepairs(data.activeRepairs.slice(0, PREVIEW_LIMIT));
            } else {
                setActiveRepairs([]);
            }

            setNotifications(data.notifications ?? []);
            setPendingRequests((data.pendingRequests ?? []).slice(0, PREVIEW_LIMIT));
            setLoadFailed(false);
        } catch (error) {
            if (error.status === 403) {
                setStats(null);
                setActiveRepairs([]);
                setNotifications([]);
                setPendingRequests([]);
                setLoadFailed(false);
            } else {
                setLoadFailed(true);
            }
        }
    }, []);

    useEffect(() => {
        loadProfile();
        loadCategories();
    }, [loadProfile, loadCategories]);

    useFocusEffect(
        useCallback(() => {
            loadDashboard();
        }, [loadDashboard]),
    );

    const loadEarningsSummary = useCallback(async () => {
        try {
            const data = await getProviderEarnings();
            setEarningsSummary(data?.summary ?? null);
        } catch (error) {}
    }, []);

    useFocusEffect(
        useCallback(() => {
            loadEarningsSummary();
        }, [loadEarningsSummary]),
    );

    // History container: latest repairs/transactions (up to PREVIEW_LIMIT), same idea as CustomerDashboard.
    const loadHistory = useCallback(async () => {
        try {
            const data = await getProviderHistory();
            setRecentHistory((Array.isArray(data) ? data : []).slice(0, PREVIEW_LIMIT));
        } catch (error) {
            setRecentHistory([]);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            loadHistory();
        }, [loadHistory]),
    );

    useEffect(() => {
        const unsubscribe = navigation.addListener('focus', async () => {
            try {
                await refreshUser();
            } catch (error) {}
            loadProfile();
        });
        return unsubscribe;
    }, [navigation, refreshUser, loadProfile]);

    const loadUnavailableSlots = useCallback(async () => {
        try {
            const data = await getProviderUnavailableSlots();
            setUnavailableSlots(data?.slots ?? []);
        } catch (error) {}
    }, []);

    const handleManageCalendar = () => {
        setSelectedDate(null);
        setSelectedTime(null);
        setCalendarVisible(true);
        loadUnavailableSlots();
    };

    const handleCloseCalendar = () => {
        setCalendarVisible(false);
        setSelectedDate(null);
        setSelectedTime(null);
    };

    const handleChangeMonth = (offset) => {
        setViewMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
        setSelectedDate(null);
        setSelectedTime(null);
    };

    const handleSetAvailability = async (makeAvailable) => {
        if (!selectedDate || !selectedTime || savingDate) return;
        const slotKey = `${selectedDate}T${selectedTime}`;
        setSavingDate(true);
        try {
            await setProviderSlotAvailability(selectedDate, selectedTime, makeAvailable);
            setUnavailableSlots((current) => (
                makeAvailable
                    ? current.filter((key) => key !== slotKey)
                    : [...current.filter((key) => key !== slotKey), slotKey]
            ));
        } catch (error) {
            Alert.alert('Unable to update calendar', 'Please check your connection and try again.');
        } finally {
            setSavingDate(false);
        }
    };

    const handleNotificationsPress = () => {
        if (!notificationsVisible) markNotificationsSeen();
        setNotificationsVisible((visible) => !visible);
    };

    const handleActiveRepairPress = () => {
        navigation.navigate('Jobs');
    };

    const handleHistoryPress = () => {
        navigation.navigate('ServiceProviderHistory');
    };

    const handleHistoryItemPress = (requestId) => {
        navigation.navigate('ProviderHistoryDetails', { requestId });
    };

    const handleEarningsPress = () => {
        navigation.navigate('Earnings');
    };

    const handlePendingRequestPress = () => {
        navigation.navigate(ROUTES.INCOMING_SERVICE_REQUEST);
    };

    // Format pending items dynamically with title and summary
    const pendingItems = pendingRequests.map((item) => ({
        id: item.id || item.requestId,
        title: rowTitle(item),
        summary: rowSummary(item) || 'No details provided.',
    }));

    // Format active repairs dynamically with title and summary
    const activeItems = activeRepairs.map((item) => ({
        id: item.id || item.requestId || 'active-repair',
        title: rowTitle(item),
        summary: rowSummary(item) || 'No details provided.',
        status: rowStatus(item),
    }));

    // History rows: "Customer | #SR-0000" + "Status · time ago"
    const historyItems = recentHistory.map((item) => ({
        id: item.id || item.requestId,
        title: rowTitle(item),
        summary: [rowStatus(item), item.createdAt ? formatTimeAgo(item.createdAt) : ''].filter(Boolean).join(' · ') || 'No details provided.',
    }));

    const todayKey = toDateKey(new Date());
    const monthCells = buildMonthCells(viewMonth.getFullYear(), viewMonth.getMonth());
    const selectedSlotKey = selectedDate && selectedTime ? `${selectedDate}T${selectedTime}` : null;
    const selectedIsUnavailable = selectedSlotKey ? unavailableSlots.includes(selectedSlotKey) : false;
    const selectedTimeLabel = TIME_SLOTS.find((slot) => slot.value === selectedTime)?.label;

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView contentContainerStyle={styles.scrollContent}>
                <View style={styles.headerRow}>
                    <View style={styles.headerTextWrap}>
                        <Text style={styles.welcomeText} numberOfLines={1} adjustsFontSizeToFit>
                            Welcome, {providerName}!
                        </Text>
                        <Text style={styles.subtitle}>{providerTitle}</Text>
                    </View>
                    <NotificationBell
                        count={notificationCount}
                        onPress={handleNotificationsPress}
                        style={styles.bellButton}
                    />
                </View>

                {!isVerified && (
                    <View style={styles.pendingBanner}>
                        <Text style={styles.pendingBannerText}>
                            {provider?.verification_status === 'rejected'
                                ? 'Your Service Provider application was not approved.'
                                : 'Your Service Provider application is under review. Your details will appear here once the admin approves it.'}
                        </Text>
                    </View>
                )}

                {loadFailed && (
                    <TouchableOpacity style={styles.pendingBanner} onPress={loadDashboard}>
                        <Text style={styles.pendingBannerText}>Couldn't load your dashboard. Tap to retry.</Text>
                    </TouchableOpacity>
                )}

                <View style={styles.statsRow}>
                    {STAT_CARDS.map((card, index) => (
                        <View
                            key={card.label}
                            style={[styles.statCard, index < STAT_CARDS.length - 1 && styles.statCardSpacing]}
                        >
                            <Text style={styles.statValue}>{formatStat(readStat(stats, card.keys), card.decimals)}</Text>
                            <Text style={styles.statLabel}>{card.label}</Text>
                        </View>
                    ))}
                </View>

                <TouchableOpacity onPress={handleManageCalendar} activeOpacity={0.85}>
                    <LinearGradient
                        colors={['#0255AF', '#04A5A5']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.calendarButton}
                    >
                        <Text style={styles.calendarButtonText}>Manage your Calendar</Text>
                    </LinearGradient>
                </TouchableOpacity>

                <View style={styles.divider} />

                {/* Pending Request Section (Up to 5 items) */}
                <DashboardSection title="Pending Request" onActionPress={handlePendingRequestPress} style={styles.firstSection}>
                    {pendingItems.length > 0 ? (
                        pendingItems.map((item, index) => (
                            <RequestRow
                                key={item.id}
                                isFirst={index === 0}
                                title={item.title}
                                summary={item.summary}
                                onPress={handlePendingRequestPress}
                            />
                        ))
                    ) : (
                        <DashboardEmpty message="No Pending Requests" />
                    )}
                </DashboardSection>

                {/* Active Repair Section (Up to 5 items) */}
                <DashboardSection title="Active Repair" onActionPress={handleActiveRepairPress} style={styles.nextSection}>
                    {activeItems.length > 0 ? (
                        activeItems.map((item, index) => (
                            <RequestRow
                                key={item.id}
                                isFirst={index === 0}
                                title={item.title}
                                summary={item.summary}
                                status={item.status}
                                onPress={handleActiveRepairPress}
                            />
                        ))
                    ) : (
                        <DashboardEmpty message="No Active Repair" />
                    )}
                </DashboardSection>

                {/* History Section (Up to 5 items) */}
                <DashboardSection title="History" onActionPress={handleHistoryPress} style={styles.nextSection}>
                    {historyItems.length > 0 ? (
                        historyItems.map((item, index) => (
                            <RequestRow
                                key={item.id}
                                isFirst={index === 0}
                                title={item.title}
                                summary={item.summary}
                                onPress={() => handleHistoryItemPress(item.id)}
                            />
                        ))
                    ) : (
                        <DashboardEmpty message="No history yet" />
                    )}
                </DashboardSection>

                {/* Earnings Section */}
                <DashboardSection
                    title="Earnings"
                    onActionPress={handleEarningsPress}
                    style={[styles.nextSection, styles.earningsSection]}
                >
                    <View style={styles.earningsRow}>
                        <View style={styles.earningsItem}>
                            <Text style={styles.earningsAmount}>{formatPeso(earningsSummary?.thisWeek)}</Text>
                            <Text style={styles.earningsLabel}>This week</Text>
                        </View>
                        <View style={styles.earningsItem}>
                            <Text style={styles.earningsAmount}>{formatPeso(earningsSummary?.pendingPayment)}</Text>
                            <Text style={styles.earningsLabel}>Pending Payment</Text>
                        </View>
                    </View>
                </DashboardSection>
            </ScrollView>

            <Modal
                visible={calendarVisible}
                transparent
                animationType="fade"
                onRequestClose={handleCloseCalendar}
            >
                <View style={styles.modalBackdrop}>
                    <View style={styles.modalCard}>
                        <ScrollView showsVerticalScrollIndicator={false}>
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>Manage your Calendar</Text>
                            <TouchableOpacity onPress={handleCloseCalendar}>
                                <Text style={styles.modalClose}>✕</Text>
                            </TouchableOpacity>
                        </View>

                        <View style={styles.monthRow}>
                            <TouchableOpacity onPress={() => handleChangeMonth(-1)} style={styles.monthArrow}>
                                <Text style={styles.monthArrowText}>‹</Text>
                            </TouchableOpacity>
                            <Text style={styles.monthLabel}>
                                {MONTH_NAMES[viewMonth.getMonth()]} {viewMonth.getFullYear()}
                            </Text>
                            <TouchableOpacity onPress={() => handleChangeMonth(1)} style={styles.monthArrow}>
                                <Text style={styles.monthArrowText}>›</Text>
                            </TouchableOpacity>
                        </View>

                        <View style={styles.weekRow}>
                            {WEEKDAY_LABELS.map((label) => (
                                <Text key={label} style={styles.weekLabel}>{label}</Text>
                            ))}
                        </View>

                        <View style={styles.daysGrid}>
                            {monthCells.map((date, index) => {
                                if (!date) {
                                    return <View key={`empty-${index}`} style={styles.dayCell} />;
                                }
                                const key = toDateKey(date);
                                const isPast = key < todayKey;
                                const blockedCount = TIME_SLOTS.filter((slot) => unavailableSlots.includes(`${key}T${slot.value}`)).length;
                                const isUnavailable = blockedCount >= TIME_SLOTS.length;
                                const isPartial = blockedCount > 0 && !isUnavailable;
                                const isSelected = key === selectedDate;
                                return (
                                    <TouchableOpacity
                                        key={key}
                                        style={styles.dayCell}
                                        disabled={isPast}
                                        onPress={() => { setSelectedDate(key); setSelectedTime(null); }}
                                    >
                                        <View
                                            style={[
                                                styles.dayCircle,
                                                isUnavailable && styles.dayCircleUnavailable,
                                                isPartial && styles.dayCirclePartial,
                                                isSelected && styles.dayCircleSelected,
                                            ]}
                                        >
                                            <Text
                                                style={[
                                                    styles.dayText,
                                                    isPast && styles.dayTextPast,
                                                    isUnavailable && styles.dayTextUnavailable,
                                                    isSelected && styles.dayTextSelected,
                                                ]}
                                            >
                                                {date.getDate()}
                                            </Text>
                                        </View>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        <View style={styles.legendRow}>
                            <View style={[styles.legendDot, styles.legendDotUnavailable]} />
                            <Text style={styles.legendText}>Unavailable (all day)</Text>
                            <View style={[styles.legendDot, styles.legendDotPartial]} />
                            <Text style={styles.legendText}>Some times blocked</Text>
                        </View>

                        <Text style={styles.selectTimeTitle}>Select Time</Text>
                        <View style={styles.timeRow}>
                            {TIME_SLOTS.map((slot) => {
                                const isChosen = slot.value === selectedTime;
                                const slotBlocked = selectedDate
                                    ? unavailableSlots.includes(`${selectedDate}T${slot.value}`)
                                    : false;
                                return (
                                    <TouchableOpacity
                                        key={slot.value}
                                        disabled={!selectedDate}
                                        onPress={() => setSelectedTime(slot.value)}
                                        style={[
                                            styles.timeChip,
                                            slotBlocked && styles.timeChipBlocked,
                                            isChosen && styles.timeChipSelected,
                                            !selectedDate && styles.actionButtonDisabled,
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.timeChipText,
                                                slotBlocked && styles.timeChipTextBlocked,
                                                isChosen && styles.timeChipTextSelected,
                                            ]}
                                        >
                                            {slot.label}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>

                        <Text style={styles.selectedInfo}>
                            {!selectedDate
                                ? 'Select a date to change your availability'
                                : !selectedTime
                                    ? 'Select a time'
                                    : `${selectedDate} at ${selectedTimeLabel} is ${selectedIsUnavailable ? 'marked unavailable' : 'available'}`}
                        </Text>

                        <View style={styles.actionRow}>
                            <TouchableOpacity
                                style={[
                                    styles.actionButton,
                                    styles.availableButton,
                                    (!selectedSlotKey || !selectedIsUnavailable || savingDate) && styles.actionButtonDisabled,
                                ]}
                                disabled={!selectedSlotKey || !selectedIsUnavailable || savingDate}
                                onPress={() => handleSetAvailability(true)}
                            >
                                <Text style={styles.actionButtonText}>Mark as Available</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[
                                    styles.actionButton,
                                    styles.unavailableButton,
                                    (!selectedSlotKey || selectedIsUnavailable || savingDate) && styles.actionButtonDisabled,
                                ]}
                                disabled={!selectedSlotKey || selectedIsUnavailable || savingDate}
                                onPress={() => handleSetAvailability(false)}
                            >
                                <Text style={styles.actionButtonText}>Mark as Unavailable</Text>
                            </TouchableOpacity>
                        </View>
                        </ScrollView>
                    </View>
                </View>
            </Modal>

            <NotificationsModal
                visible={notificationsVisible}
                onClose={() => setNotificationsVisible(false)}
                audience="provider"
            />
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
    pendingBanner: {
        borderWidth: 1,
        borderColor: '#E0E0E0',
        borderRadius: 12,
        backgroundColor: '#F9F9F9',
        padding: 16,
        marginTop: 14,
    },
    pendingBannerText: {
        fontSize: 15,
        color: '#555555',
    },
    statsRow: {
        flexDirection: 'row',
        marginTop: 23,
    },
    statCard: {
        flex: 1,
        height: 73,
        borderRadius: 10,
        backgroundColor: '#E8E8E8',
        alignItems: 'center',
        justifyContent: 'center',
    },
    statCardSpacing: {
        marginRight: 12,
    },
    statValue: {
        fontSize: 18,
        lineHeight: 24,
        fontWeight: '700',
        color: '#111111',
    },
    statLabel: {
        fontSize: 14,
        lineHeight: 19,
        color: '#333333',
        marginTop: 2,
    },
    calendarButton: {
        minHeight: 54,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: 'rgba(0, 0, 0, 0.3)',
        marginTop: 14,
        alignItems: 'center',
        justifyContent: 'center',
    },
    calendarButtonText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '700',
    },
    divider: {
        height: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.4)',
        marginTop: 21,
    },
    firstSection: {
        marginTop: 16,
    },
    nextSection: {
        marginTop: 12,
    },
    earningsSection: {
        minHeight: 104,
    },
    earningsRow: {
        flexDirection: 'row',
        marginTop: 14,
    },
    earningsItem: {
        flex: 1,
        alignItems: 'center',
    },
    earningsAmount: {
        fontSize: 16,
        lineHeight: 28,
        fontWeight: '700',
        color: '#3D3D3D',
    },
    earningsLabel: {
        fontSize: 13,
        lineHeight: 18,
        color: '#666666',
    },
    requestRow: {
        borderWidth: 1,
        borderColor: '#C9C2C2',
        borderRadius: 14,
        backgroundColor: '#FFFFFF',
        paddingHorizontal: 16,
        paddingVertical: 10,
    },
    requestRowFirst: {
        marginTop: 14,
    },
    requestRowNext: {
        marginTop: 9,
    },
    requestRowHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    requestRowTitle: {
        flex: 1,
        marginRight: 9,
        fontSize: 14,
        lineHeight: 21,
        fontWeight: '700',
        color: '#3D3D3D',
    },
    requestRowStatus: {
        flexShrink: 0,
        maxWidth: '45%',
        fontSize: 13,
        lineHeight: 19,
        fontWeight: '400',
        color: '#484040',
    },
    requestRowSummary: {
        fontSize: 13,
        lineHeight: 19,
        color: '#484040',
    },
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.45)',
        justifyContent: 'center',
        paddingHorizontal: 20,
    },
    modalCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        padding: 18,
        maxHeight: '90%',
    },
    modalHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
    },
    modalTitle: {
        fontSize: 18,
        fontWeight: '800',
        color: '#1B2A8C',
    },
    modalClose: {
        fontSize: 18,
        color: '#555555',
        paddingHorizontal: 4,
    },
    monthRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 10,
    },
    monthArrow: {
        paddingHorizontal: 14,
        paddingVertical: 4,
    },
    monthArrowText: {
        fontSize: 24,
        color: '#0255AF',
        fontWeight: '700',
    },
    monthLabel: {
        fontSize: 15,
        fontWeight: '700',
        color: '#222222',
    },
    weekRow: {
        flexDirection: 'row',
        marginBottom: 4,
    },
    weekLabel: {
        width: '14.2857%',
        textAlign: 'center',
        fontSize: 11,
        color: '#888888',
        fontWeight: '600',
    },
    daysGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    dayCell: {
        width: '14.2857%',
        height: 40,
        alignItems: 'center',
        justifyContent: 'center',
    },
    dayCircle: {
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
    },
    dayCircleUnavailable: {
        backgroundColor: '#FDE4E4',
    },
    dayCirclePartial: {
        borderWidth: 1,
        borderColor: '#C62828',
    },
    dayCircleSelected: {
        backgroundColor: '#0255AF',
    },
    dayText: {
        fontSize: 13,
        color: '#222222',
    },
    dayTextPast: {
        color: '#BBBBBB',
    },
    dayTextUnavailable: {
        color: '#C62828',
        fontWeight: '700',
    },
    dayTextSelected: {
        color: '#FFFFFF',
        fontWeight: '700',
    },
    legendRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 10,
    },
    legendDot: {
        width: 12,
        height: 12,
        borderRadius: 6,
        marginRight: 6,
    },
    legendDotUnavailable: {
        backgroundColor: '#FDE4E4',
        borderWidth: 1,
        borderColor: '#C62828',
    },
    legendText: {
        fontSize: 12,
        color: '#555555',
        marginRight: 12,
    },
    legendDotPartial: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#C62828',
    },
    selectTimeTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: '#111111',
        marginTop: 16,
        marginBottom: 10,
    },
    timeRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    timeChip: {
        borderWidth: 1,
        borderColor: '#B8AFAF',
        backgroundColor: '#FFFFFF',
        borderRadius: 10,
        paddingVertical: 9,
        paddingHorizontal: 12,
        marginRight: 8,
        marginBottom: 8,
    },
    timeChipSelected: {
        backgroundColor: '#2B2B2B',
        borderColor: '#2B2B2B',
    },
    timeChipBlocked: {
        borderColor: '#C62828',
    },
    timeChipText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#333333',
    },
    timeChipTextSelected: {
        color: '#FFFFFF',
    },
    timeChipTextBlocked: {
        color: '#C62828',
    },
    selectedInfo: {
        fontSize: 13,
        color: '#333333',
        textAlign: 'center',
        marginTop: 14,
        marginBottom: 12,
    },
    actionRow: {
        flexDirection: 'row',
    },
    actionButton: {
        flex: 1,
        borderRadius: 10,
        paddingVertical: 12,
        alignItems: 'center',
        marginHorizontal: 4,
    },
    availableButton: {
        backgroundColor: '#2E7D32',
    },
    unavailableButton: {
        backgroundColor: '#C62828',
    },
    actionButtonDisabled: {
        opacity: 0.35,
    },
    actionButtonText: {
        color: '#FFFFFF',
        fontSize: 13,
        fontWeight: '700',
    },
});

export default ServiceProviderDashboard;