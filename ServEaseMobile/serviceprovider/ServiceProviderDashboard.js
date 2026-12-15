import React, { useState, useEffect, useCallback } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    ScrollView,
    StyleSheet,
    Modal,
    Alert,
    ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';
import { useAuth, VERIFIED_STATUS } from '../context/auth_context';
import { getProviderProfile, getProviderUnavailableSlots, setProviderSlotAvailability } from '../api/client';
import { ROUTES } from '../navigation/routes';
import { getCategories, getProviderDashboard } from '../api/servicerequest_api';
import { getProviderEarnings } from '../api/providerWork_api';
import { formatPeso } from '../utils/provider_formatters';
import NotificationBell from '../components/NotificationBell';
import useNotificationBadge from '../hooks/useNotificationBadge';
import { WrenchIcon, CircleCheckIcon, StarIcon, CalendarIcon, ChevronRightIcon, ChevronLeftIcon, InboxIcon, XIcon } from '../assets/icons';
import { formatAiSuggestion, formatTimeAgo } from '../utils/formatters';
import { getProviderHistory } from '../api/history_api';

// ---- Shared look (kept local so this screen is self-contained) ----
// Design tokens from the improved ServEase UI (Service Provider screens).
const P = {
    bg: '#F5F7FB',
    surface: '#FFFFFF',
    ink: '#0B1B4D',
    navy: '#0A1F7A',
    blue: '#0057B8',
    teal: '#00897B',
    muted: '#5B6475',
    label: '#4A5368',
    border: '#E6EAF2',
    borderStrong: '#CBD3E3',
    divider: '#EEF1F6',
    tint: '#EAF1FB',
    tintInk: '#1A3A6B',
    greenBg: '#E3F6EA', greenInk: '#176B3A', green: '#2E9E57',
    blueBg: '#E6EFFD', blueInk: '#1A4FA3',
    amberBg: '#FFF1D6', amberInk: '#8A5300', amberSoft: '#FFF8E6', amberBorder: '#F0DDA8',
    redBg: '#FDECEA', redInk: '#B3261E', redBorder: '#F0C4C0',
    gradient: ['#0057B8', '#00897B'],
};

// Tone -> chip colours.
const TONES = {
    blue: { bg: P.blueBg, fg: P.blueInk },
    green: { bg: P.greenBg, fg: P.greenInk },
    amber: { bg: P.amberBg, fg: P.amberInk },
    red: { bg: P.redBg, fg: P.redInk },
    muted: { bg: '#F1F3F8', fg: P.muted },
};

// Pick a chip tone from a status label such as "Completed", "Declined", "Waiting for customer".
const toneForStatus = (label) => {
    const text = String(label || '').toLowerCase();
    if (/(declin|reject|cancel|closed|fail)/.test(text)) return 'red';
    if (/(complete|done|paid|approved)/.test(text)) return 'green';
    if (/(wait|negotiat|pending|payment|due)/.test(text)) return 'amber';
    return 'blue';
};

const Chip = ({ label, tone = 'blue', style }) => {
    if (!label) return null;
    const t = TONES[tone] || TONES.blue;
    return (
        <View style={[ui.chip, { backgroundColor: t.bg }, style]}>
            <Text style={[ui.chipText, { color: t.fg }]} numberOfLines={1}>{label}</Text>
        </View>
    );
};

const initialsOf = (name) =>
    String(name || '?')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join('') || '?';

const Avatar = ({ name, size = 44 }) => (
    <LinearGradient
        colors={P.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}
    >
        <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: Math.max(11, Math.round(size * 0.32)) }}>
            {initialsOf(name)}
        </Text>
    </LinearGradient>
);

const BackButton = ({ onPress, label = 'Go back', icon: Icon = ChevronLeftIcon }) => (
    <TouchableOpacity
        style={ui.roundButton}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={label}
    >
        <Icon width={22} height={22} color={P.navy} />
    </TouchableOpacity>
);

const Card = ({ children, style, onPress, ...rest }) => {
    if (onPress) {
        return (
            <TouchableOpacity style={[ui.card, style]} onPress={onPress} activeOpacity={0.85} {...rest}>
                {children}
            </TouchableOpacity>
        );
    }
    return <View style={[ui.card, style]} {...rest}>{children}</View>;
};

const GradientButton = ({ label, onPress, loading, disabled, style, height = 52, fontSize = 16 }) => (
    <TouchableOpacity
        style={[ui.buttonBase, { height }, style, (disabled || loading) && ui.disabled]}
        onPress={onPress}
        disabled={disabled || loading}
        activeOpacity={0.85}
        accessibilityRole="button"
    >
        <LinearGradient colors={P.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        {loading ? (
            <ActivityIndicator color="#FFFFFF" />
        ) : (
            <Text style={[ui.gradientLabel, { fontSize }]} numberOfLines={1}>{label}</Text>
        )}
    </TouchableOpacity>
);

// tone: 'default' | 'danger' | 'amber' | 'success'
const OutlineButton = ({ label, onPress, disabled, tone = 'default', style, height = 52, fontSize = 15 }) => {
    const palette = {
        default: { fg: P.navy, border: '#C9D1E0', bg: '#FFFFFF' },
        danger: { fg: P.redInk, border: P.redBorder, bg: '#FFFFFF' },
        amber: { fg: P.amberInk, border: '#EBC77A', bg: P.amberSoft },
        success: { fg: P.greenInk, border: '#9ED3B0', bg: '#FFFFFF' },
    }[tone];
    return (
        <TouchableOpacity
            style={[
                ui.buttonBase,
                { height, borderWidth: 1.5, borderColor: palette.border, backgroundColor: palette.bg },
                style,
                disabled && ui.disabled,
            ]}
            onPress={onPress}
            disabled={disabled}
            activeOpacity={0.8}
            accessibilityRole="button"
        >
            <Text style={[ui.outlineLabel, { color: palette.fg, fontSize }]} numberOfLines={1}>{label}</Text>
        </TouchableOpacity>
    );
};

const ErrorBanner = ({ children, onPress }) => (
    <TouchableOpacity style={ui.errorBanner} onPress={onPress} activeOpacity={0.8}>
        <Text style={ui.errorText}>{children}</Text>
    </TouchableOpacity>
);

// Bottom-sheet look for modals: <Sheet title subtitle onClose>{children}</Sheet> inside a <Modal transparent>.
const Sheet = ({ title, subtitle, onClose, children }) => (
    <View style={ui.sheet}>
        <View style={ui.grabber} />
        <View style={ui.sheetHeader}>
            <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={ui.sheetTitle}>{title}</Text>
                {subtitle ? <Text style={ui.sheetSubtitle}>{subtitle}</Text> : null}
            </View>
            <BackButton onPress={onClose} label="Close" icon={XIcon} />
        </View>
        {children}
    </View>
);

const ui = StyleSheet.create({
    chip: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
    chipText: { fontSize: 12, fontWeight: '600' },
    roundButton: {
        width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF',
        borderWidth: 1, borderColor: '#E3E8F2', alignItems: 'center', justifyContent: 'center',
    },
    title: { fontSize: 28, fontWeight: '700', color: P.navy, marginBottom: 14, letterSpacing: -0.3 },
    sectionLabel: {
        fontSize: 12, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase', color: P.label, marginBottom: 6,
    },
    groupLabel: {
        fontSize: 12, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase', color: P.label,
        marginTop: 16, marginBottom: 8,
    },
    card: {
        backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: P.border, borderRadius: 20, padding: 16,
        shadowColor: '#0A1F7A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8, elevation: 2,
    },
    searchBar: {
        flexDirection: 'row', alignItems: 'center', height: 48, backgroundColor: '#FFFFFF',
        borderWidth: 1, borderColor: '#E3E8F2', borderRadius: 24, paddingHorizontal: 16,
    },
    searchInput: { flex: 1, marginLeft: 10, paddingVertical: 0, fontSize: 14, color: P.ink },
    filterRow: { flexDirection: 'row', marginTop: 12, marginBottom: 14 },
    filterChip: {
        flexDirection: 'row', alignItems: 'center', height: 44, paddingHorizontal: 16, marginRight: 8,
        borderRadius: 22, borderWidth: 1, borderColor: '#E3E8F2', backgroundColor: '#FFFFFF',
    },
    filterChipOn: { backgroundColor: P.navy, borderColor: P.navy },
    filterText: { fontSize: 13, fontWeight: '600', color: P.ink },
    filterTextOn: { color: '#FFFFFF' },
    badge: {
        position: 'absolute', top: -4, right: -2, minWidth: 18, height: 18, borderRadius: 9,
        backgroundColor: '#D32F2F', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
    },
    badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
    tabRow: { flexDirection: 'row', marginTop: 8, marginBottom: 14 },
    tab: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: '#E3E8F2' },
    tabOn: { borderBottomColor: P.navy },
    tabText: { fontSize: 14, color: P.muted },
    tabTextOn: { color: P.navy, fontWeight: '700' },
    buttonBase: { flex: 1, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
    gradientLabel: { color: '#FFFFFF', fontWeight: '600', textAlign: 'center' },
    outlineLabel: { fontWeight: '600', textAlign: 'center' },
    disabled: { opacity: 0.5 },
    footer: {
        flexDirection: 'row', backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: P.border,
        paddingHorizontal: 20, paddingTop: 14, paddingBottom: 14,
    },
    infoBox: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14 },
    infoIcon: { marginTop: 1, marginRight: 10 },
    infoText: { flex: 1, fontSize: 13, lineHeight: 18 },
    empty: { fontSize: 14, lineHeight: 20, color: P.muted, textAlign: 'center', marginTop: 28 },
    errorBanner: { backgroundColor: P.redBg, borderRadius: 14, padding: 14, marginBottom: 12 },
    errorText: { fontSize: 13, color: P.redInk },
    stepRow: { flexDirection: 'row' },
    step: { flex: 1, height: 6, borderRadius: 3 },
    stepGap: { marginRight: 6 },
    sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 26 },
    grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: P.borderStrong, marginBottom: 14 },
    sheetHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14 },
    sheetTitle: { fontSize: 20, fontWeight: '700', color: P.ink, marginBottom: 4 },
    sheetSubtitle: { fontSize: 14, lineHeight: 20, color: P.muted },
    field: {
        flexDirection: 'row', alignItems: 'center', minHeight: 52, backgroundColor: '#FFFFFF',
        borderWidth: 1.5, borderColor: P.borderStrong, borderRadius: 14, paddingHorizontal: 14,
    },
    fieldMulti: { alignItems: 'flex-start', minHeight: 96, paddingTop: 10 },
    prefix: { fontSize: 15, fontWeight: '700', color: P.ink, marginRight: 6 },
    fieldInput: { flex: 1, fontSize: 15, color: P.ink, paddingVertical: 0, minWidth: 0 },
    fieldInputMulti: { minHeight: 76 },
});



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
    { label: 'Active jobs', icon: WrenchIcon, color: P.blue, keys: ['activeJobs', 'active_jobs', 'active'] },
    { label: 'Jobs this month', icon: CircleCheckIcon, color: P.blue, keys: ['thisMonth', 'this_month', 'jobsThisMonth', 'completedThisMonth'] },
    { label: 'Rating', icon: StarIcon, color: '#B7791F', keys: ['rating', 'averageRating', 'average_rating', 'avgRating'], decimals: 1 },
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
const rowTitle = (item) => {
    const customer = item.customerName || item.customer_name || item.name || 'Service Request';
    const reqNum = item.requestNumber || item.requestId || item.id || '0000';
    return `${customer} | #${reqNum}`;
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


const rowStatus = (item) => {
    const raw = item?.statusLabel || item?.status || item?.request?.status || '';
    return String(raw)
        .replace(/[_-]+/g, ' ')
        .trim()
        .replace(/\w\S*/g, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
};

const Section = ({ title, onActionPress, children }) => (
    <Card style={styles.section}>
        <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{title}</Text>
            <TouchableOpacity
                style={styles.viewAll}
                onPress={onActionPress}
                accessibilityRole="button"
                accessibilityLabel={`View all ${title}`}
            >
                <Text style={styles.viewAllText}>View all</Text>
                <ChevronRightIcon width={16} height={16} color={P.blue} />
            </TouchableOpacity>
        </View>
        {children}
    </Card>
);

const EmptyRow = ({ message, hint }) => (
    <View style={styles.emptyRow}>
        <View style={styles.emptyIcon}>
            <InboxIcon width={22} height={22} color={P.muted} />
        </View>
        <View style={styles.emptyText}>
            <Text style={styles.emptyTitle}>{message}</Text>
            {hint ? <Text style={styles.emptyHint}>{hint}</Text> : null}
        </View>
    </View>
);

const RequestRow = ({ isFirst, title, summary, status, onPress }) => {
    const [customer, number] = String(title).split(' | ');
    return (
        <TouchableOpacity
            activeOpacity={0.8}
            onPress={onPress}
            style={[styles.requestRow, !isFirst && styles.requestRowNext]}
            accessibilityRole="button"
        >
            <Avatar name={customer} size={44} />
            <View style={styles.requestBody}>
                <View style={styles.requestRowHeader}>
                    <Text style={styles.requestRowTitle} numberOfLines={1}>{customer}</Text>
                    {!!status && <Chip label={status} tone={toneForStatus(status)} />}
                </View>
                {!!number && <Text style={styles.requestRowNumber} numberOfLines={1}>{number}</Text>}
                <Text style={styles.requestRowSummary} numberOfLines={2}>{summary}</Text>
            </View>
        </TouchableOpacity>
    );
};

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

    // Opens the full Notifications screen (replaces the small dropdown).
    // newCount lets that screen highlight the notifications that were new when the bell was tapped.
    const handleNotificationsPress = () => {
        markNotificationsSeen();
        navigation.navigate('ServiceProviderNotifications', { audience: 'provider', newCount: notificationCount });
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

    const selectedDateLabel = selectedDate
        ? new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
        : null;

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                <View style={styles.headerRow}>
                    <View style={styles.headerTextWrap}>
                        <Text style={styles.subtitle}>{providerTitle}</Text>
                        <Text style={styles.welcomeText} numberOfLines={1} adjustsFontSizeToFit>
                            Welcome, {providerName}!
                        </Text>
                    </View>
                    <View style={styles.bellWrap}>
                        <NotificationBell count={notificationCount} onPress={handleNotificationsPress} style={styles.bellButton} />
                    </View>
                </View>

                {!isVerified && (
                    <View style={styles.notice}>
                        <Text style={styles.noticeText}>
                            {provider?.verification_status === 'rejected'
                                ? 'Your Service Provider application was not approved.'
                                : 'Your Service Provider application is under review. Your details will appear here once the admin approves it.'}
                        </Text>
                    </View>
                )}

                {loadFailed && <ErrorBanner onPress={loadDashboard}>Couldn't load your dashboard. Tap to retry.</ErrorBanner>}

                <View style={styles.statsRow}>
                    {STAT_CARDS.map((card, index) => {
                        const Icon = card.icon;
                        return (
                            <View key={card.label} style={[styles.statCard, index < STAT_CARDS.length - 1 && styles.statCardSpacing]}>
                                <Icon width={20} height={20} color={card.color} />
                                <Text style={styles.statValue}>{formatStat(readStat(stats, card.keys), card.decimals)}</Text>
                                <Text style={styles.statLabel}>{card.label}</Text>
                            </View>
                        );
                    })}
                </View>

                <TouchableOpacity onPress={handleManageCalendar} activeOpacity={0.85} accessibilityRole="button" style={styles.calendarShadow}>
                    <LinearGradient colors={P.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.calendarButton}>
                        <View style={styles.calendarIcon}>
                            <CalendarIcon width={22} height={22} color="#FFFFFF" />
                        </View>
                        <View style={styles.calendarText}>
                            <Text style={styles.calendarTitle}>Manage your calendar</Text>
                            <Text style={styles.calendarSub}>Set when you are available</Text>
                        </View>
                        <ChevronRightIcon width={20} height={20} color="#FFFFFF" />
                    </LinearGradient>
                </TouchableOpacity>

                <Section title="Pending requests" onActionPress={handlePendingRequestPress}>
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
                        <EmptyRow message="No pending requests" hint="New requests will appear here." />
                    )}
                </Section>

                <Section title="Active repair" onActionPress={handleActiveRepairPress}>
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
                        <EmptyRow message="No active repair" />
                    )}
                </Section>

                <Section title="History" onActionPress={handleHistoryPress}>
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
                        <EmptyRow message="No history yet" />
                    )}
                </Section>

                <Section title="Earnings" onActionPress={handleEarningsPress}>
                    <View style={styles.earningsRow}>
                        <View style={[styles.earningsItem, styles.earningsTotal]}>
                            <Text style={styles.earningsLabelBlue}>This week</Text>
                            <Text style={styles.earningsAmount} numberOfLines={1} adjustsFontSizeToFit>{formatPeso(earningsSummary?.thisWeek)}</Text>
                        </View>
                        <View style={[styles.earningsItem, styles.earningsPending]}>
                            <Text style={styles.earningsLabelAmber}>Pending</Text>
                            <Text style={styles.earningsAmount} numberOfLines={1} adjustsFontSizeToFit>{formatPeso(earningsSummary?.pendingPayment)}</Text>
                        </View>
                    </View>
                </Section>
            </ScrollView>

            <Modal visible={calendarVisible} transparent animationType="slide" onRequestClose={handleCloseCalendar}>
                <View style={styles.sheetOverlay}>
                    <TouchableOpacity style={styles.sheetDismiss} activeOpacity={1} onPress={handleCloseCalendar} accessibilityLabel="Close" />
                    <Sheet title="Manage your calendar" onClose={handleCloseCalendar}>
                        <ScrollView showsVerticalScrollIndicator={false} style={styles.sheetScroll}>
                            <View style={styles.monthRow}>
                                <TouchableOpacity onPress={() => handleChangeMonth(-1)} style={styles.monthArrow} accessibilityRole="button" accessibilityLabel="Previous month">
                                    <ChevronLeftIcon width={22} height={22} color={P.navy} />
                                </TouchableOpacity>
                                <Text style={styles.monthLabel}>{MONTH_NAMES[viewMonth.getMonth()]} {viewMonth.getFullYear()}</Text>
                                <TouchableOpacity onPress={() => handleChangeMonth(1)} style={styles.monthArrow} accessibilityRole="button" accessibilityLabel="Next month">
                                    <ChevronRightIcon width={22} height={22} color={P.navy} />
                                </TouchableOpacity>
                            </View>

                            <View style={styles.weekRow}>
                                {WEEKDAY_LABELS.map((label) => (
                                    <Text key={label} style={styles.weekLabel}>{label}</Text>
                                ))}
                            </View>

                            <View style={styles.daysGrid}>
                                {monthCells.map((date, index) => {
                                    if (!date) return <View key={`empty-${index}`} style={styles.dayCell} />;
                                    const key = toDateKey(date);
                                    const isPast = key < todayKey;
                                    const blockedCount = TIME_SLOTS.filter((slot) => unavailableSlots.includes(`${key}T${slot.value}`)).length;
                                    const isUnavailable = blockedCount >= TIME_SLOTS.length;
                                    const isPartial = blockedCount > 0 && !isUnavailable;
                                    const isSelected = key === selectedDate;
                                    const isToday = key === todayKey;
                                    return (
                                        <TouchableOpacity
                                            key={key}
                                            style={styles.dayCell}
                                            disabled={isPast}
                                            onPress={() => { setSelectedDate(key); setSelectedTime(null); }}
                                            accessibilityRole="button"
                                            accessibilityLabel={key}
                                        >
                                            {isSelected ? (
                                                <LinearGradient colors={P.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.dayCircle}>
                                                    <Text style={[styles.dayText, styles.dayTextSelected]}>{date.getDate()}</Text>
                                                </LinearGradient>
                                            ) : (
                                                <View
                                                    style={[
                                                        styles.dayCircle,
                                                        isToday && styles.dayCircleToday,
                                                        isUnavailable && styles.dayCircleUnavailable,
                                                        isPartial && styles.dayCirclePartial,
                                                    ]}
                                                >
                                                    <Text
                                                        style={[
                                                            styles.dayText,
                                                            isPast && styles.dayTextPast,
                                                            isUnavailable && styles.dayTextUnavailable,
                                                        ]}
                                                    >
                                                        {date.getDate()}
                                                    </Text>
                                                </View>
                                            )}
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            <View style={styles.legendRow}>
                                <View style={[styles.legendDot, styles.legendDotUnavailable]} />
                                <Text style={styles.legendText}>Unavailable all day</Text>
                                <View style={[styles.legendDot, styles.legendDotPartial]} />
                                <Text style={styles.legendText}>Some times blocked</Text>
                            </View>

                            <View style={styles.timeHeader}>
                                <Text style={styles.selectTimeTitle}>{selectedDateLabel || 'Select a date'}</Text>
                                {selectedDate ? <Text style={styles.timeHint}>Red times are blocked</Text> : null}
                            </View>
                            <View style={styles.timeRow}>
                                {TIME_SLOTS.map((slot) => {
                                    const isChosen = slot.value === selectedTime;
                                    const slotBlocked = selectedDate ? unavailableSlots.includes(`${selectedDate}T${slot.value}`) : false;
                                    return (
                                        <TouchableOpacity
                                            key={slot.value}
                                            disabled={!selectedDate}
                                            onPress={() => setSelectedTime(slot.value)}
                                            style={[
                                                styles.timeChip,
                                                slotBlocked && styles.timeChipBlocked,
                                                isChosen && styles.timeChipSelected,
                                                !selectedDate && styles.disabled,
                                            ]}
                                            accessibilityRole="button"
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
                                <OutlineButton
                                    label="Mark available"
                                    tone="success"
                                    height={48}
                                    style={styles.actionGap}
                                    disabled={!selectedSlotKey || !selectedIsUnavailable || savingDate}
                                    onPress={() => handleSetAvailability(true)}
                                />
                                <OutlineButton
                                    label="Mark unavailable"
                                    tone="danger"
                                    height={48}
                                    disabled={!selectedSlotKey || selectedIsUnavailable || savingDate}
                                    onPress={() => handleSetAvailability(false)}
                                />
                            </View>
                        </ScrollView>
                    </Sheet>
                </View>
            </Modal>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: P.bg },
    scrollContent: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 120 }, // clears the floating tab bar
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    headerTextWrap: { flex: 1, marginRight: 14 },
    subtitle: { fontSize: 14, color: P.muted },
    welcomeText: { fontSize: 26, fontWeight: '700', color: P.navy, marginTop: 2, letterSpacing: -0.3 },
    bellWrap: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E3E8F2', alignItems: 'center', justifyContent: 'center' },
    bellButton: {},
    notice: { backgroundColor: P.amberBg, borderRadius: 14, padding: 14, marginTop: 14 },
    noticeText: { fontSize: 14, lineHeight: 20, color: P.amberInk },
    statsRow: { flexDirection: 'row', marginTop: 18 },
    statCard: {
        flex: 1, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: P.border, borderRadius: 18, padding: 12,
        shadowColor: '#0A1F7A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8, elevation: 2,
    },
    statCardSpacing: { marginRight: 10 },
    statValue: { fontSize: 22, fontWeight: '700', color: P.ink, marginTop: 6 },
    statLabel: { fontSize: 12, color: P.muted },
    calendarShadow: {
        marginTop: 14, borderRadius: 20,
        shadowColor: P.blue, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.25, shadowRadius: 20, elevation: 6,
    },
    calendarButton: { flexDirection: 'row', alignItems: 'center', borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16 },
    calendarIcon: {
        width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.22)',
        alignItems: 'center', justifyContent: 'center',
    },
    calendarText: { flex: 1, marginLeft: 12 },
    calendarTitle: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
    calendarSub: { fontSize: 13, color: '#FFFFFF', marginTop: 2 },
    section: { marginTop: 14 },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
    sectionTitle: { fontSize: 16, fontWeight: '700', color: P.ink },
    viewAll: { flexDirection: 'row', alignItems: 'center', minHeight: 44, justifyContent: 'center', marginVertical: -12, marginRight: -4 },
    viewAllText: { fontSize: 13, fontWeight: '600', color: P.blue },
    emptyRow: { flexDirection: 'row', alignItems: 'center' },
    emptyIcon: {
        width: 40, height: 40, borderRadius: 12, backgroundColor: '#F1F3F8', alignItems: 'center', justifyContent: 'center',
    },
    emptyText: { flex: 1, marginLeft: 12 },
    emptyTitle: { fontSize: 15, fontWeight: '600', color: P.ink },
    emptyHint: { fontSize: 13, color: P.muted, marginTop: 2 },
    requestRow: { flexDirection: 'row', alignItems: 'flex-start' },
    requestRowNext: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: P.divider },
    requestBody: { flex: 1, minWidth: 0, marginLeft: 12 },
    requestRowHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    requestRowTitle: { flex: 1, marginRight: 8, fontSize: 15, fontWeight: '600', color: P.ink },
    requestRowNumber: { fontSize: 13, color: P.muted, marginTop: 2 },
    requestRowSummary: { fontSize: 13, lineHeight: 18, color: '#3B4557', marginTop: 6 },
    earningsRow: { flexDirection: 'row' },
    earningsItem: { flex: 1, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12 },
    earningsTotal: { backgroundColor: P.blueBg, marginRight: 10 },
    earningsPending: { backgroundColor: P.amberBg },
    earningsLabelBlue: { fontSize: 12, fontWeight: '600', color: P.blueInk },
    earningsLabelAmber: { fontSize: 12, fontWeight: '600', color: P.amberInk },
    earningsAmount: { fontSize: 18, fontWeight: '700', color: P.ink, marginTop: 2 },

    // Calendar sheet
    sheetOverlay: { flex: 1, backgroundColor: 'rgba(11,27,77,0.5)', justifyContent: 'flex-end' },
    sheetDismiss: { flex: 1 },
    sheetScroll: { maxHeight: 560 },
    monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
    monthArrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    monthLabel: { fontSize: 16, fontWeight: '700', color: P.ink },
    weekRow: { flexDirection: 'row', marginBottom: 4 },
    weekLabel: { width: '14.2857%', textAlign: 'center', fontSize: 12, color: P.muted },
    daysGrid: { flexDirection: 'row', flexWrap: 'wrap' },
    dayCell: { width: '14.2857%', height: 44, alignItems: 'center', justifyContent: 'center' },
    dayCircle: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
    dayCircleToday: { borderWidth: 2, borderColor: P.blue },
    dayCircleUnavailable: { backgroundColor: P.redBg },
    dayCirclePartial: { borderWidth: 2, borderColor: '#D32F2F' },
    dayText: { fontSize: 14, color: P.ink },
    dayTextPast: { color: '#B5BCCB' },
    dayTextUnavailable: { color: P.redInk, fontWeight: '700' },
    dayTextSelected: { color: '#FFFFFF', fontWeight: '700' },
    legendRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 8 },
    legendDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: '#D32F2F', marginRight: 6 },
    legendDotUnavailable: { backgroundColor: P.redBg },
    legendDotPartial: { backgroundColor: '#FFFFFF' },
    legendText: { fontSize: 12, color: P.label, marginRight: 14 },
    timeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 14 },
    selectTimeTitle: { fontSize: 15, fontWeight: '700', color: P.ink },
    timeHint: { fontSize: 12, color: P.muted },
    timeRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8, marginRight: -8 },
    timeChip: {
        width: '23%', marginRight: '2%', marginBottom: 8, height: 44, borderRadius: 12, borderWidth: 1,
        borderColor: '#E3E8F2', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    },
    timeChipSelected: { borderWidth: 2, borderColor: P.navy, backgroundColor: P.tint },
    timeChipBlocked: { backgroundColor: P.redBg, borderColor: P.redBorder },
    timeChipText: { fontSize: 12, fontWeight: '600', color: P.ink },
    timeChipTextSelected: { color: P.navy },
    timeChipTextBlocked: { color: P.redInk },
    selectedInfo: { fontSize: 13, color: P.muted, textAlign: 'center', marginTop: 4, marginBottom: 12 },
    actionRow: { flexDirection: 'row' },
    actionGap: { marginRight: 10 },
    disabled: { opacity: 0.4 },
});

export default ServiceProviderDashboard;
