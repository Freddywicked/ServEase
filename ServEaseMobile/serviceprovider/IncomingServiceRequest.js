import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
    View,
    Text,
    ScrollView,
    ActivityIndicator,
    RefreshControl,
    StyleSheet,
    TextInput,
    TouchableOpacity,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { ROUTES } from '../navigation/routes';
import { ROUTES as CHAT_ROUTES } from '../constants/messaging';
import { getIncomingRequests } from '../api/servicerequest_api';
import { formatShortDate, formatAiSuggestion } from '../utils/formatters';
import { subscribeToProviderTabActivity } from '../utils/providerTabBadges';
import { MapPinIcon, SparklesIcon, SearchIcon, XIcon } from '../assets/icons';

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



const FILTER_OPTIONS = [
    { key: 'all', label: 'All' },
    { key: 'new', label: 'New' },
    { key: 'pending', label: 'Pending' },
    { key: 'closed', label: 'Closed' },
];

const DEFAULT_FILTER = 'all';
const getRequestNumber = (item, fallback = '') => {
    const raw = item?.requestNumber ?? item?.request_number ?? item?.referenceNumber ?? item?.reference ?? item?.id;
    const text = raw === null || raw === undefined ? '' : String(raw).replace(/^#/, '').trim();
    if (text) return /^\d+$/.test(text) ? `SR-${text.padStart(4, '0')}` : text;
    return fallback ? String(fallback) : '';
};

const getAiSuggestion = (item) => {
    const ai = item?.aiDiagnosis ?? item?.ai;
    let diagnosis = null;
    let confidence = item?.aiConfidence ?? null;
    if (typeof ai === 'string') {
        diagnosis = ai;
    } else if (ai && typeof ai === 'object') {
        diagnosis = ai.probableCause ?? ai.diagnosis ?? null;
        confidence = ai.confidencePercent ?? ai.confidence ?? confidence;
    }
    if (!diagnosis) return null;
    const percent = Number(confidence);
    return confidence !== null && confidence !== undefined && Number.isFinite(percent)
        ? `AI suggests ${diagnosis} (${Math.round(percent)}% confidence)`
        : `AI suggests ${diagnosis}`;
};

const formatPeso = (value) => {
    const amount = Number(value) || 0;
    const [whole, decimals] = amount.toFixed(2).split('.');
    const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return decimals === '00' ? withCommas : `${withCommas}.${decimals}`;
};

const formatDistance = (km) => {
    if (km === null || km === undefined || km === '') return null;
    const value = Number(km);
    return Number.isFinite(value) ? String(Number(value.toFixed(1))) : null;
};

// The provider's quotation on a request, or null when none was sent yet.
const getQuote = (item) => {
    const quotation = item?.quotation || item?.quote || {};
    const labor = quotation.laborCost ?? quotation.labor ?? item?.laborCost;
    const parts = quotation.partsCost ?? quotation.parts ?? item?.partsCost;
    if (labor === null || labor === undefined) {
        if (parts === null || parts === undefined) return null;
    }
    const laborValue = Number(labor) || 0;
    const partsValue = Number(parts) || 0;
    const total = quotation.total ?? item?.quotationTotal;
    return {
        labor: laborValue,
        parts: partsValue,
        total: total !== null && total !== undefined ? Number(total) || 0 : laborValue + partsValue,
    };
};


const CustomerConcern = ({ item }) => {
    const concern = item?.concern || item?.description;
    if (!concern) return null;
    return <Text style={styles.concernText} numberOfLines={3}>{concern}</Text>;
};

const IncomingServiceRequest = ({ navigation }) => {
    const [selectedFilter, setSelectedFilter] = useState(DEFAULT_FILTER);
    const [searchText, setSearchText] = useState('');
    const [requests, setRequests] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const latestLoadRef = useRef(0);
    const returningFromDetailRef = useRef(false);

    const loadRequests = useCallback(async ({ refresh = false } = {}) => {
        latestLoadRef.current += 1;
        const loadId = latestLoadRef.current;
        if (refresh) setIsRefreshing(true);
        else setIsLoading(true);
        setErrorMessage('');
        try {
            const list = await getIncomingRequests({ filter: selectedFilter });
            if (loadId === latestLoadRef.current) setRequests(list);
        } catch (error) {
            if (loadId !== latestLoadRef.current) return;
            setRequests([]);
            setErrorMessage(
                error.status === 403
                    ? 'Your Service Provider account must be verified before you can receive requests.'
                    : error.message,
            );
        } finally {
            if (loadId === latestLoadRef.current) {
                setIsLoading(false);
                setIsRefreshing(false);
            }
        }
    }, [selectedFilter]);

    useFocusEffect(
        useCallback(() => {
            if (!returningFromDetailRef.current) {
                setSelectedFilter(DEFAULT_FILTER);
                setSearchText('');
            }
            returningFromDetailRef.current = false;
        }, []),
    );

    useFocusEffect(
        useCallback(() => {
            loadRequests();
        }, [loadRequests]),
    );

    // New requests that arrive while this screen is open: reload quietly.
    useEffect(
        () => subscribeToProviderTabActivity('requests', () => loadRequests({ refresh: true })),
        [loadRequests],
    );

    const openRequest = (item, extraParams = {}) => {
        returningFromDetailRef.current = true;
        navigation.navigate(ROUTES.VIEW_SERVICE_REQUEST, {
            requestId: item.id,
            requestNumber: getRequestNumber(item),
            ...extraParams,
        });
    };

    const handleViewRequest = (item) => openRequest(item);
    const handleAcceptRequest = (item) => openRequest(item, { openQuotation: true });
    const handleMessageCustomer = (item) => {
        navigation.navigate(CHAT_ROUTES.CONVERSATION_PROVIDER, {
            conversationId: item.id,
            contactName: item.customerName,
        });
    };

    // Search runs over the requests the backend returned for the active tab.
    const visibleRequests = useMemo(() => {
        const query = searchText.trim().toLowerCase();
        if (!query) return requests;
        return requests.filter((item) =>
            [
                getRequestNumber(item),
                item.customerName,
                getAiSuggestion(item) || formatAiSuggestion(item.aiDiagnosis),
                item.title,
                item.category,
                item.concern,
                item.description,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase()
                .includes(query),
        );
    }, [requests, searchText]);

    // Probable cause + "82% AI Confidence ..." for the Closed card, from the same AI data the other cards use.
    const getAiParts = (item) => {
        const ai = item?.aiDiagnosis ?? item?.ai;
        let diagnosis = null;
        let confidence = item?.aiConfidence ?? null;
        if (typeof ai === 'string') diagnosis = ai;
        else if (ai && typeof ai === 'object') {
            diagnosis = ai.probableCause ?? ai.diagnosis ?? null;
            confidence = ai.confidencePercent ?? ai.confidence ?? confidence;
        }
        const percent = Number(confidence);
        return {
            diagnosis,
            confidence: confidence !== null && confidence !== undefined && Number.isFinite(percent) ? Math.round(percent) : null,
        };
    };

    const CardHeader = ({ item, label, tone }) => (
        <View style={styles.cardHeader}>
            <Text style={styles.requestNumber} numberOfLines={1}>Request #{getRequestNumber(item)}</Text>
            {label ? <Chip label={label} tone={tone} /> : null}
        </View>
    );

    // Closed card: read-only details remain available; there are no workflow or Message actions.
    const renderClosedCard = (item) => {
        const { diagnosis, confidence } = getAiParts(item);
        const label = item.statusLabel || 'Declined';
        return (
            <Card key={item.id} style={styles.requestCard}>
                <CardHeader item={item} label={label} tone="red" />
                <Text style={styles.closedSentTo}>
                    Customer: <Text style={styles.closedSentToName}>{item.customerName || 'Customer'}</Text>
                </Text>

                {diagnosis ? (
                    <>
                        <Text style={styles.closedCauseLabel}>Probable cause</Text>
                        <Text style={styles.closedCause}>{diagnosis}</Text>
                        {confidence !== null ? (
                            <Text style={styles.closedConfidence}>{confidence}% AI confidence based on similar reported cases</Text>
                        ) : null}
                    </>
                ) : null}

                <View style={styles.actionRow}>
                    <GradientButton
                        label="View"
                        height={46}
                        fontSize={15}
                        onPress={() => handleViewRequest(item)}
                    />
                </View>
            </Card>
        );
    };

    const renderRequestCard = (item) => {
        const aiSuggestion = getAiSuggestion(item) || formatAiSuggestion(item.aiDiagnosis);
        const distance = formatDistance(item.distanceKm);
        const locationTypeLabel =
            item.serviceLocationType === 'home' ? 'Home-based' : item.serviceLocationType === 'shop' ? 'Shop-based' : null;
        const locationLine = [locationTypeLabel, distance !== null ? `${distance} km away` : null].filter(Boolean).join(' · ');
        if (item.status === 'closed') return renderClosedCard(item);
        const quote = getQuote(item);
        const isQuoted = !!quote || item.status === 'quoted';
        const statusLabel = item.statusLabel || 'Quoted';
        const canAccept = item.canApprove ?? item.status === 'new';

        return (
            <Card key={item.id} style={styles.requestCard}>
                <CardHeader
                    item={item}
                    label={isQuoted ? statusLabel : 'New'}
                    tone={isQuoted ? toneForStatus(statusLabel) : 'blue'}
                />
                <View style={styles.customerRow}>
                    <Avatar name={item.customerName} size={28} />
                    <Text style={styles.requestSubtitle} numberOfLines={1}>
                        {item.customerName || 'Customer'} · {formatShortDate(item.createdAt)}
                    </Text>
                </View>
                {locationLine ? (
                    <View style={styles.locationRow}>
                        <MapPinIcon width={16} height={16} color={P.muted} />
                        <Text style={styles.locationText}>{locationLine}</Text>
                    </View>
                ) : null}

                <CustomerConcern item={item} />

                {aiSuggestion ? (
                    <InfoBox icon={SparklesIcon} style={styles.aiBox}>{aiSuggestion}</InfoBox>
                ) : null}

                {isQuoted ? (
                    <>
                        {quote ? (
                            <View style={styles.quoteBox}>
                                <Text style={styles.quoteText}>
                                    Quote sent: ₱{formatPeso(quote.labor)} labor · ₱{formatPeso(quote.parts)} parts
                                </Text>
                                <Text style={styles.totalText}>Total ₱{formatPeso(quote.total)}</Text>
                            </View>
                        ) : null}
                        <View style={styles.actionRow}>
                            <OutlineButton
                                label="Message customer"
                                height={46}
                                onPress={() => handleMessageCustomer(item)}
                            />
                        </View>
                    </>
                ) : (
                    <View style={styles.actionRow}>
                        <OutlineButton label="View" height={46} style={styles.actionGap} onPress={() => handleViewRequest(item)} />
                        {canAccept ? (
                            <GradientButton label="Accept" height={46} fontSize={15} onPress={() => handleAcceptRequest(item)} />
                        ) : null}
                    </View>
                )}
            </Card>
        );
    };

    const renderBody = () => {
        if (isLoading) {
            return <ActivityIndicator color={P.blue} style={styles.loadingIndicator} />;
        }
        if (errorMessage) {
            return <EmptyText onPress={() => loadRequests()}>{errorMessage} Tap to retry.</EmptyText>;
        }
        if (visibleRequests.length === 0) {
            return <EmptyText>{searchText.trim() ? 'No requests match your search' : 'No requests found'}</EmptyText>;
        }
        return visibleRequests.map(renderRequestCard);
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => loadRequests({ refresh: true })} />}
            >
                <ScreenTitle>Incoming Requests</ScreenTitle>
                <SearchBar value={searchText} onChangeText={setSearchText} placeholder="Search request details" />
                <FilterChips options={FILTER_OPTIONS} selected={selectedFilter} onSelect={setSelectedFilter} />
                {renderBody()}
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: P.bg },
    scrollContent: { paddingHorizontal: 20, paddingTop: 28, paddingBottom: 120 }, // clears the floating tab bar
    loadingIndicator: { marginTop: 32 },
    requestCard: { marginBottom: 12 },
    cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    requestNumber: { flex: 1, fontSize: 17, fontWeight: '700', color: P.ink, marginRight: 8 },
    customerRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
    requestSubtitle: { flex: 1, fontSize: 14, color: P.muted, marginLeft: 8 },
    locationRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
    locationText: { fontSize: 13, color: P.muted, marginLeft: 4 },
    concernText: { fontSize: 14, lineHeight: 20, color: P.ink, marginTop: 10 },
    aiBox: { marginTop: 10 },
    quoteBox: { marginTop: 12, backgroundColor: P.amberSoft, borderWidth: 1, borderColor: P.amberBorder, borderRadius: 14, padding: 12 },
    quoteText: { fontSize: 13, color: P.amberInk },
    totalText: { fontSize: 18, fontWeight: '700', color: P.ink, marginTop: 4 },
    actionRow: { flexDirection: 'row', marginTop: 12 },
    actionGap: { marginRight: 10 },
    closedSentTo: { fontSize: 14, color: P.muted, marginTop: 2 },
    closedSentToName: { fontWeight: '700', color: P.ink },
    closedCauseLabel: { fontSize: 13, color: P.muted, marginTop: 10 },
    closedCause: { fontSize: 15, fontWeight: '600', color: P.ink, marginTop: 2 },
    closedConfidence: { fontSize: 12, color: P.muted, marginTop: 4 },
});

export default IncomingServiceRequest;
