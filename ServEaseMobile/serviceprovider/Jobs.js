import React, { useState, useCallback } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    ScrollView,
    StyleSheet,
    ActivityIndicator,
    RefreshControl,
    Modal,
    KeyboardAvoidingView,
    Platform,
    Alert,
    TextInput,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import {
    getProviderJobs,
    getProviderJobQuotations,
    acceptNegotiation,
    rejectNegotiation,
} from '../api/providerWork_api';
import { formatPeso, formatShortDate } from '../utils/provider_formatters';
import { ROUTES as CHAT_ROUTES } from '../constants/messaging';
import { MapPinIcon, SparklesIcon, CircleCheckIcon, ChevronLeftIcon, SearchIcon, XIcon } from '../assets/icons';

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

const ScreenTitle = ({ children, style }) => (
    <Text style={[ui.title, style]} accessibilityRole="header">{children}</Text>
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

const SearchBar = ({ value, onChangeText, placeholder }) => (
    <View style={ui.searchBar}>
        <SearchIcon width={20} height={20} color={P.muted} />
        <TextInput
            style={ui.searchInput}
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={P.muted}
            returnKeyType="search"
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel={placeholder}
        />
        {value ? (
            <TouchableOpacity
                onPress={() => onChangeText('')}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
            >
                <XIcon width={18} height={18} color={P.muted} />
            </TouchableOpacity>
        ) : null}
    </View>
);

// options: [{ key, label, badge? }]
const FilterChips = ({ options, selected, onSelect, style }) => (
    <View style={[ui.filterRow, style]}>
        {options.map((option) => {
            const on = option.key === selected;
            return (
                <TouchableOpacity
                    key={option.key}
                    style={[ui.filterChip, on && ui.filterChipOn]}
                    onPress={() => onSelect(option.key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                >
                    <Text style={[ui.filterText, on && ui.filterTextOn]}>{option.label}</Text>
                    {option.badge ? (
                        <View style={ui.badge}>
                            <Text style={ui.badgeText}>{option.badge}</Text>
                        </View>
                    ) : null}
                </TouchableOpacity>
            );
        })}
    </View>
);

// Underlined two-way tabs (On-going / Quotations).
const Tabs = ({ options, selected, onSelect, style }) => (
    <View style={[ui.tabRow, style]}>
        {options.map((option) => {
            const on = option.key === selected;
            return (
                <TouchableOpacity
                    key={option.key}
                    style={[ui.tab, on && ui.tabOn]}
                    onPress={() => onSelect(option.key)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                >
                    <Text style={[ui.tabText, on && ui.tabTextOn]}>{option.label}</Text>
                </TouchableOpacity>
            );
        })}
    </View>
);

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

// Info banner (AI suggestion, hints). Icon is an svg component.
const InfoBox = ({ icon: Icon, children, tone = 'blue', style }) => {
    const palette = tone === 'amber'
        ? { bg: P.amberSoft, fg: P.amberInk, icon: P.amberInk }
        : { bg: P.tint, fg: P.tintInk, icon: P.blue };
    return (
        <View style={[ui.infoBox, { backgroundColor: palette.bg }, style]}>
            {Icon ? <Icon width={18} height={18} color={palette.icon} style={ui.infoIcon} /> : null}
            <Text style={[ui.infoText, { color: palette.fg }]}>{children}</Text>
        </View>
    );
};

const EmptyText = ({ children, onPress }) => (
    onPress ? (
        <TouchableOpacity onPress={onPress}><Text style={ui.empty}>{children}</Text></TouchableOpacity>
    ) : (
        <Text style={ui.empty}>{children}</Text>
    )
);

const ErrorBanner = ({ children, onPress }) => (
    <TouchableOpacity style={ui.errorBanner} onPress={onPress} activeOpacity={0.8}>
        <Text style={ui.errorText}>{children}</Text>
    </TouchableOpacity>
);

// Segmented progress bar for a job's stages.
const StepBar = ({ total, current, done, started = true }) => (
    <View style={ui.stepRow}>
        {Array.from({ length: total }).map((_, index) => {
            let colors = null;
            let solid = '#DDE3EF';
            if (done || (started && index < current)) solid = P.green;
            else if (started && index === current) colors = P.gradient;
            return colors ? (
                <LinearGradient
                    key={index}
                    colors={colors}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[ui.step, index < total - 1 && ui.stepGap]}
                />
            ) : (
                <View key={index} style={[ui.step, index < total - 1 && ui.stepGap, { backgroundColor: solid }]} />
            );
        })}
    </View>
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

// Labelled text field with a peso prefix option and multiline mode.
const Field = ({ label, prefix, multiline, style, inputStyle, ...inputProps }) => (
    <View style={style}>
        {label ? <Text style={ui.sectionLabel}>{label}</Text> : null}
        <View style={[ui.field, multiline && ui.fieldMulti]}>
            {prefix ? <Text style={ui.prefix}>{prefix}</Text> : null}
            <TextInput
                style={[ui.fieldInput, multiline && ui.fieldInputMulti, inputStyle]}
                placeholderTextColor="#8A93A6"
                multiline={multiline}
                textAlignVertical={multiline ? 'top' : 'center'}
                {...inputProps}
            />
        </View>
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




const POLL_INTERVAL_MS = 15000;


const FILTER_OPTIONS = [
    { key: 'All', label: 'All' },
    { key: 'Active', label: 'Active' },
    { key: 'Done', label: 'Completed' },
];
const SECTIONS = [
    { key: 'ongoing', label: 'On-going' },
    { key: 'quotations', label: 'Quotations' },
];

const Jobs = ({ navigation }) => {
    const [jobs, setJobs] = useState([]);
    const [quotations, setQuotations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const [selectedFilter, setSelectedFilter] = useState('All');
    const [section, setSection] = useState('ongoing');
    const [searchQuery, setSearchQuery] = useState('');
    const [busyId, setBusyId] = useState(null);
    const [acceptedNotice, setAcceptedNotice] = useState(false);
    const [rejectTarget, setRejectTarget] = useState(null);
    const [rejectReason, setRejectReason] = useState('');
    const [sendingReject, setSendingReject] = useState(false);

    const loadJobs = useCallback(async () => {
        try {
            const [jobsData, quotationsData] = await Promise.all([
                getProviderJobs(),
                getProviderJobQuotations(),
            ]);
            setJobs(jobsData?.jobs ?? []);
            setQuotations(quotationsData?.quotations ?? []);
            setLoadFailed(false);
        } catch (error) {
            setLoadFailed(true);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            loadJobs().finally(() => setLoading(false));
            const timer = setInterval(loadJobs, POLL_INTERVAL_MS);
            return () => clearInterval(timer);
        }, [loadJobs]),
    );

    const handleRefresh = async () => {
        setRefreshing(true);
        await loadJobs();
        setRefreshing(false);
    };

    const handleUpdateStatus = (jobId) => navigation.navigate('JobUpdateStatus', { jobId });
    const handleNotifyAdditionalParts = (jobId) => navigation.navigate('JobAdditionalParts', { jobId });

    const handleMessageCustomer = (quotation) =>
        navigation.navigate(CHAT_ROUTES.CONVERSATION_PROVIDER, {
            conversationId: quotation.jobId,
            contactName: quotation.customerName,
        });

    const handleAccept = async (quotation) => {
        if (busyId) return;
        setBusyId(quotation.paymentRequestId);
        try {
            await acceptNegotiation(quotation.jobId, quotation.paymentRequestId);
            setAcceptedNotice(true);
            await loadJobs();
        } catch (error) {
            Alert.alert('Unable to accept', error?.message || 'Please check your connection and try again.');
            await loadJobs();
        } finally {
            setBusyId(null);
        }
    };

    const handleOpenReject = (quotation) => {
        setRejectReason('');
        setRejectTarget(quotation);
    };

    const handleCloseReject = () => {
        if (sendingReject) return;
        setRejectTarget(null);
        setRejectReason('');
    };

    const handleSendReject = async () => {
        if (sendingReject || !rejectTarget) return;
        const reason = rejectReason.trim();
        if (!reason) {
            Alert.alert('Reason required', 'State a proper reason for rejection.');
            return;
        }
        setSendingReject(true);
        try {
            await rejectNegotiation(rejectTarget.jobId, rejectTarget.paymentRequestId, reason);
            setRejectTarget(null);
            setRejectReason('');
            await loadJobs();
        } catch (error) {
            Alert.alert('Unable to send', error?.message || 'Please check your connection and try again.');
            await loadJobs();
        } finally {
            setSendingReject(false);
        }
    };

    const query = searchQuery.trim().toLowerCase();
    const matches = (...values) => !query || values.some((v) => String(v || '').toLowerCase().includes(query));

    const statusFiltered = jobs.filter((job) => {
        if (selectedFilter === 'All') return true;
        if (selectedFilter === 'Active') return job.status === 'Active';
        return job.status === 'Done';
    });
    const visibleJobs = statusFiltered.filter((job) =>
        matches(job.requestNumber, job.customerName, job.description, job.currentStepLabel, job.statusLabel),
    );
    const visibleQuotations = quotations.filter((q) => matches(q.requestNumber, q.customerName, q.customerMessage));

    const showSections = selectedFilter === 'Active';
    const showQuotations = showSections && section === 'quotations';

    // ----- cards -----
    const renderJobCard = (job) => {
        const stages = job.stages || [];
        const isDone = job.status === 'Done';
        const statusLabel = job.statusLabel || (isDone ? 'Completed' : 'Active');
        const stepNumber = Math.min((job.currentStepIndex ?? 0) + 1, stages.length || 1);
        const stepText = isDone
            ? 'Completed'
            : job.currentStepLabel
                ? `Step ${stepNumber} of ${stages.length || 1} · ${job.currentStepLabel}`
                : null;
        return (
            <Card key={job.id} style={styles.card}>
                <View style={styles.cardTopRow}>
                    <Text style={styles.requestNumber} numberOfLines={1}>Request #{job.requestNumber}</Text>
                    <Chip label={statusLabel} tone={isDone ? 'green' : toneForStatus(statusLabel)} />
                </View>
                <View style={styles.customerRow}>
                    <Avatar name={job.customerName} size={28} />
                    <Text style={styles.cardSubtitle} numberOfLines={1}>
                        {job.customerName}
                        {job.createdAt ? ` · ${formatShortDate(job.createdAt)}` : ''}
                    </Text>
                </View>

                {!!job.description && <Text style={styles.concernText} numberOfLines={3}>{job.description}</Text>}

                {job.aiSuggestion ? (
                    <InfoBox icon={SparklesIcon} style={styles.aiBox}>
                        <Text style={styles.bold}>AI suggests </Text>
                        {String(job.aiSuggestion).toLowerCase()}
                        {job.aiConfidence !== null && job.aiConfidence !== undefined ? ` (${Math.round(job.aiConfidence)}% confidence)` : ''}
                    </InfoBox>
                ) : null}

                {stages.length > 0 ? (
                    <View style={styles.progress}>
                        <StepBar total={stages.length} current={job.currentStepIndex} done={isDone} started={!!job.started} />
                        {stepText ? (
                            <Text style={[styles.stepText, isDone && styles.stepTextDone]}>{stepText}</Text>
                        ) : null}
                    </View>
                ) : null}

                {!isDone && (
                    <View style={styles.actionRow}>
                        <GradientButton
                            label="Update status"
                            height={46}
                            fontSize={14}
                            style={styles.actionGap}
                            onPress={() => handleUpdateStatus(job.id)}
                        />
                        <OutlineButton
                            label="Additional parts"
                            tone="amber"
                            height={46}
                            fontSize={14}
                            onPress={() => handleNotifyAdditionalParts(job.id)}
                        />
                    </View>
                )}
            </Card>
        );
    };

    const renderQuotationCard = (quotation) => {
        const busy = busyId === quotation.paymentRequestId;
        const canAnswerNegotiation = quotation.status === 'pending' && quotation.negotiationStatus === 'requested';
        const awaitingPayment = quotation.status === 'approved';
        const displayAmount = canAnswerNegotiation && quotation.proposedAmount !== null && quotation.proposedAmount !== undefined
            ? quotation.proposedAmount
            : quotation.amount ?? quotation.originalAmount;
        const label = quotation.statusLabel || 'Price negotiation';
        return (
            <Card key={quotation.paymentRequestId} style={styles.card}>
                <View style={styles.cardTopRow}>
                    <Text style={styles.requestNumber} numberOfLines={1}>Request #{quotation.requestNumber}</Text>
                    <Chip label={label} tone={awaitingPayment ? 'blue' : 'amber'} />
                </View>
                <View style={styles.customerRow}>
                    <Avatar name={quotation.customerName} size={28} />
                    <Text style={styles.cardSubtitle} numberOfLines={1}>
                        {quotation.customerName}
                        {quotation.createdAt ? ` · ${formatShortDate(quotation.createdAt)}` : ''}
                    </Text>
                </View>
                {quotation.distanceKm !== null && quotation.distanceKm !== undefined ? (
                    <View style={styles.distanceRow}>
                        <MapPinIcon width={16} height={16} color={P.muted} />
                        <Text style={styles.distanceText}>{quotation.distanceKm} km away</Text>
                    </View>
                ) : null}

                <Text style={styles.negotiationIntro}>
                    {canAnswerNegotiation
                        ? 'The customer wants to negotiate with a suggested amount.'
                        : awaitingPayment
                            ? 'The customer approved this request. Waiting for payment or Pay Later.'
                            : 'Additional parts payment request. Waiting for the customer.'}
                </Text>
                <View style={styles.messageBox}>
                    <View style={styles.messageTextWrap}>
                        <Text style={styles.messageTitle}>{canAnswerNegotiation ? 'Customer message' : 'Additional parts'}</Text>
                        <Text style={styles.messageBody} numberOfLines={3}>
                            {canAnswerNegotiation
                                ? quotation.customerMessage || `Original amount ${formatPeso(quotation.originalAmount)}`
                                : quotation.providerNotes || (awaitingPayment ? 'Awaiting payment' : 'Due for approval')}
                        </Text>
                        {canAnswerNegotiation ? <Text style={styles.messageCaption}>Suggested amount</Text> : null}
                    </View>
                    <Text style={styles.messageAmount}>₱{Number(displayAmount || 0).toLocaleString('en-PH')}</Text>
                </View>

                <View style={styles.actionRow}>
                    <OutlineButton
                        label="Message"
                        height={46}
                        fontSize={14}
                        style={styles.actionGap}
                        onPress={() => handleMessageCustomer(quotation)}
                        disabled={busy}
                    />
                    {canAnswerNegotiation && (
                        <>
                            <OutlineButton
                                label="Decline"
                                tone="danger"
                                height={46}
                                fontSize={14}
                                style={styles.actionGap}
                                onPress={() => handleOpenReject(quotation)}
                                disabled={busy}
                            />
                            <GradientButton
                                label="Accept"
                                height={46}
                                fontSize={14}
                                onPress={() => handleAccept(quotation)}
                                loading={busy}
                            />
                        </>
                    )}
                </View>
            </Card>
        );
    };

    const renderBody = () => {
        if (loading) return <ActivityIndicator style={styles.loader} color={P.blue} />;
        if (showQuotations) {
            if (visibleQuotations.length > 0) return visibleQuotations.map(renderQuotationCard);
            return !loadFailed && <EmptyText>No quotations found</EmptyText>;
        }
        if (visibleJobs.length > 0) return visibleJobs.map(renderJobCard);
        return !loadFailed && <EmptyText>No jobs found</EmptyText>;
    };

    const filterOptions = FILTER_OPTIONS.map((option) => ({
        ...option,
        badge: option.key === 'Active' && quotations.length > 0 ? (quotations.length > 9 ? '9+' : String(quotations.length)) : null,
    }));

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
                keyboardShouldPersistTaps="handled"
            >
                <ScreenTitle>Jobs</ScreenTitle>
                <SearchBar value={searchQuery} onChangeText={setSearchQuery} placeholder="Search job details" />
                <FilterChips options={filterOptions} selected={selectedFilter} onSelect={setSelectedFilter} />

                {showSections && <Tabs options={SECTIONS} selected={section} onSelect={setSection} />}

                {loadFailed && <ErrorBanner onPress={loadJobs}>Couldn't load your jobs. Tap to retry.</ErrorBanner>}

                {renderBody()}
            </ScrollView>

            {/* "Price Negotiated": the provider accepted the customer's suggested amount. */}
            <Modal visible={acceptedNotice} transparent animationType="fade" onRequestClose={() => setAcceptedNotice(false)}>
                <View style={styles.centerOverlay}>
                    <View style={styles.dialog}>
                        <View style={styles.dialogIcon}>
                            <CircleCheckIcon width={30} height={30} color={P.greenInk} />
                        </View>
                        <Text style={styles.dialogTitle}>Price negotiated</Text>
                        <Text style={styles.dialogBody}>Your additional payment request has been updated.</Text>
                        <GradientButton label="Confirm" onPress={() => setAcceptedNotice(false)} style={styles.dialogButton} />
                    </View>
                </View>
            </Modal>

            {/* "Reason for rejection": the provider declined the customer's suggested amount. */}
            <Modal visible={!!rejectTarget} transparent animationType="slide" onRequestClose={handleCloseReject}>
                <KeyboardAvoidingView style={styles.sheetOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                    <TouchableOpacity style={styles.sheetDismiss} activeOpacity={1} onPress={handleCloseReject} accessibilityLabel="Close" />
                    <Sheet title="Reason for rejection" subtitle="State a proper reason for rejection." onClose={handleCloseReject}>
                        <Field
                            multiline
                            placeholder="Enter your reason here."
                            maxLength={500}
                            value={rejectReason}
                            onChangeText={setRejectReason}
                        />
                        <GradientButton label="Send" onPress={handleSendReject} loading={sendingReject} style={styles.sheetButton} />
                    </Sheet>
                </KeyboardAvoidingView>
            </Modal>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: P.bg },
    scrollContent: { paddingHorizontal: 20, paddingTop: 28, paddingBottom: 120 }, // clears the floating tab bar
    loader: { marginTop: 30 },
    card: { marginBottom: 12 },
    cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
    requestNumber: { flexShrink: 1, fontSize: 17, fontWeight: '700', color: P.ink, marginRight: 8 },
    customerRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
    cardSubtitle: { flex: 1, fontSize: 14, color: P.muted, marginLeft: 8 },
    concernText: { fontSize: 14, lineHeight: 20, color: P.ink, marginTop: 10 },
    aiBox: { marginTop: 10 },
    bold: { fontWeight: '700' },
    progress: { borderTopWidth: 1, borderTopColor: P.divider, marginTop: 12, paddingTop: 12 },
    stepText: { fontSize: 13, fontWeight: '700', color: P.ink, marginTop: 8 },
    stepTextDone: { color: P.greenInk },
    actionRow: { flexDirection: 'row', marginTop: 12 },
    actionGap: { marginRight: 8 },
    distanceRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
    distanceText: { fontSize: 13, color: P.muted, marginLeft: 4 },
    negotiationIntro: { fontSize: 14, lineHeight: 20, color: P.ink, marginTop: 8 },
    messageBox: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10,
        backgroundColor: P.amberSoft, borderWidth: 1, borderColor: P.amberBorder, borderRadius: 14, padding: 12,
    },
    messageTextWrap: { flex: 1, marginRight: 10 },
    messageTitle: { fontSize: 12, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase', color: P.amberInk },
    messageBody: { fontSize: 14, color: P.ink, marginTop: 2 },
    messageCaption: { fontSize: 13, color: P.muted, marginTop: 2 },
    messageAmount: { fontSize: 22, fontWeight: '700', color: P.ink },

    // Dialogs / sheets
    centerOverlay: { flex: 1, backgroundColor: 'rgba(11,27,77,0.5)', justifyContent: 'center', paddingHorizontal: 28 },
    dialog: { backgroundColor: '#FFFFFF', borderRadius: 24, padding: 24, alignItems: 'center' },
    dialogIcon: {
        width: 56, height: 56, borderRadius: 28, backgroundColor: P.greenBg,
        alignItems: 'center', justifyContent: 'center', marginBottom: 12,
    },
    dialogTitle: { fontSize: 20, fontWeight: '700', color: P.ink },
    dialogBody: { fontSize: 14, lineHeight: 20, color: P.muted, textAlign: 'center', marginTop: 6 },
    dialogButton: { flex: 0, alignSelf: 'stretch', marginTop: 18 },
    sheetOverlay: { flex: 1, backgroundColor: 'rgba(11,27,77,0.5)', justifyContent: 'flex-end' },
    sheetDismiss: { flex: 1 },
    sheetButton: { flex: 0, alignSelf: 'stretch', marginTop: 14 },
});

export default Jobs;
