import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    View,
    Image,
    Text,
    TouchableOpacity,
    ScrollView,
    Modal,
    KeyboardAvoidingView,
    Platform,
    StyleSheet,
    ActivityIndicator,
    Alert,
    Linking,
    FlatList,
    useWindowDimensions,
    TextInput,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { getProviderServiceRequest, submitQuotation, declineServiceRequest } from '../api/servicerequest_api';
import { MapPinIcon, SparklesIcon, XIcon, ChevronLeftIcon } from '../assets/icons';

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

const SectionLabel = ({ children, style }) => <Text style={[ui.sectionLabel, style]}>{children}</Text>;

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

// Sticky bottom action bar.
const FooterBar = ({ children }) => <View style={ui.footer}>{children}</View>;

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



const MAX_VISIBLE_TILES = 4;
const getRequestNumber = (item, fallback = '') => {
    const raw = item?.requestNumber ?? item?.request_number ?? item?.referenceNumber ?? item?.reference ?? item?.id;
    const text = raw === null || raw === undefined ? '' : String(raw).replace(/^#/, '').trim();
    if (text) return /^\d+$/.test(text) ? `SR-${text.padStart(4, '0')}` : text;
    return fallback ? String(fallback) : '';
};

const formatDistance = (km) => {
    if (km === null || km === undefined || km === '') return null;
    const value = Number(km);
    return Number.isFinite(value) ? String(Number(value.toFixed(1))) : null;
};

const VIDEO_EXTENSION = /\.(mp4|mov|m4v|3gp|webm|mkv)(\?|#|$)/i;

const normalizeAttachment = (entry, fallbackType) => {
    if (!entry) return null;
    const isString = typeof entry === 'string';
    const url = isString ? entry : entry.url || entry.uri || entry.publicUrl || entry.signedUrl;
    if (!url) return null;
    const declared = isString ? '' : String(entry.type || entry.mediaType || entry.mimeType || entry.mime_type || '').toLowerCase();
    let type;
    if (declared.startsWith('video')) type = 'video';
    else if (declared.startsWith('image') || declared === 'photo') type = 'image';
    else if (VIDEO_EXTENSION.test(url)) type = 'video';
    else type = fallbackType || 'image';
    return {
        url,
        type,
        thumbnailUrl: isString ? null : entry.thumbnailUrl || entry.thumbnail || entry.posterUrl || null,
    };
};

const getAttachments = (request) => {
    if (!request) return [];
    const collected = [];
    const add = (source, fallbackType) => {
        const list = Array.isArray(source) ? source : source ? [source] : [];
        list.forEach((entry) => {
            const normalized = normalizeAttachment(entry, fallbackType);
            if (normalized) collected.push(normalized);
        });
    };
    add(request.attachments);
    add(request.media);
    add(request.photos, 'image');
    add(request.videos, 'video');
    add(request.video, 'video');
    add(request.videoUrl, 'video');

    const seen = new Set();
    const unique = collected.filter((item) => {
        if (seen.has(item.url)) return false;
        seen.add(item.url);
        return true;
    });
    return [...unique.filter((item) => item.type === 'video'), ...unique.filter((item) => item.type !== 'video')];
};

const ImagePage = ({ uri, width, height }) => {
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    return (
        <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
            <ScrollView
                style={{ width, height }}
                contentContainerStyle={{ width, height, justifyContent: 'center' }}
                maximumZoomScale={4}
                minimumZoomScale={1}
                bouncesZoom
                centerContent
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}
            >
                <Image
                    source={{ uri }}
                    style={{ width, height }}
                    resizeMode="contain"
                    onLoadStart={() => setLoading(true)}
                    onLoadEnd={() => setLoading(false)}
                    onError={() => {
                        setFailed(true);
                        setLoading(false);
                    }}
                />
            </ScrollView>
            {loading && !failed ? <ActivityIndicator color="#FFFFFF" style={StyleSheet.absoluteFill} /> : null}
            {failed ? <Text style={styles.viewerErrorText}>This photo could not be loaded.</Text> : null}
        </View>
    );
};

const MediaViewerModal = ({ visible, images = [], initialIndex = 0, onClose }) => {
    const { width, height } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const [index, setIndex] = useState(initialIndex);

    useEffect(() => {
        if (visible) setIndex(initialIndex);
    }, [visible, initialIndex]);

    if (!images.length) return null;

    return (
        <Modal visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
            <View style={styles.viewerContainer}>
                <FlatList
                    data={images}
                    keyExtractor={(item, position) => `${item.url}-${position}`}
                    horizontal
                    pagingEnabled
                    showsHorizontalScrollIndicator={false}
                    initialScrollIndex={Math.min(initialIndex, images.length - 1)}
                    getItemLayout={(_, position) => ({ length: width, offset: width * position, index: position })}
                    onMomentumScrollEnd={(event) => setIndex(Math.round(event.nativeEvent.contentOffset.x / width))}
                    renderItem={({ item }) => <ImagePage uri={item.url} width={width} height={height} />}
                />

                <View style={[styles.viewerTopBar, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
                    <Text style={styles.viewerCounter}>
                        {Math.min(index + 1, images.length)} / {images.length}
                    </Text>
                    <TouchableOpacity
                        style={styles.viewerCloseButton}
                        onPress={onClose}
                        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                        accessibilityRole="button"
                        accessibilityLabel="Close photo viewer"
                    >
                        <XIcon width={26} height={26} color="#FFFFFF" />
                    </TouchableOpacity>
                </View>
            </View>
        </Modal>
    );
};

// Keep digits and a single decimal point (max 2 decimals) in the peso inputs.
const sanitizeAmount = (text) => {
    const cleaned = text.replace(/[^0-9.]/g, '');
    const [whole, ...rest] = cleaned.split('.');
    return rest.length ? `${whole}.${rest.join('').slice(0, 2)}` : whole;
};

const ViewServiceRequest = ({ navigation, route }) => {
    const requestId = route?.params?.requestId;
    const [request, setRequest] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [acting, setActing] = useState(false);

    const [showApprovedModal, setShowApprovedModal] = useState(false);
    const [laborCost, setLaborCost] = useState('');
    const [partsCost, setPartsCost] = useState('');
    const [notes, setNotes] = useState('');
    const [showRejectModal, setShowRejectModal] = useState(false);
    const [rejectReason, setRejectReason] = useState('');
    const [viewer, setViewer] = useState({ visible: false, index: 0 });
    const autoOpenQuotationRef = useRef(!!route?.params?.openQuotation);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            if (!requestId) {
                setLoadError('Missing request id');
                setLoading(false);
                return;
            }
            try {
                const data = await getProviderServiceRequest(requestId);
                if (cancelled) return;
                setRequest(data);
                if (autoOpenQuotationRef.current && data?.canApprove !== false) setShowApprovedModal(true);
                autoOpenQuotationRef.current = false;
            } catch (error) {
                if (!cancelled) setLoadError(error.message || 'Could not load the request.');
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [requestId]);

    const attachments = useMemo(() => getAttachments(request), [request]);
    const images = useMemo(() => attachments.filter((item) => item.type !== 'video'), [attachments]);
    const visibleTiles = attachments.slice(0, MAX_VISIBLE_TILES);
    const hiddenCount = Math.max(attachments.length - MAX_VISIBLE_TILES, 0);

    const handleBack = () => {
        navigation.goBack();
    };

    const handleViewLocation = () => {
        const { latitude, longitude, address } = request?.customer || {};
        const query = latitude !== null && latitude !== undefined && longitude !== null && longitude !== undefined
            ? `${latitude},${longitude}`
            : address;
        if (query) Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`);
    };

    const openVideo = async (url) => {
        try {
            await Linking.openURL(url);
        } catch (error) {
            Alert.alert('Could not play the video', 'No app on this device could open the video. Please try again.');
        }
    };

    const handleOpenAttachment = (position) => {
        const item = attachments[position];
        if (!item) return;
        if (item.type === 'video') {
            openVideo(item.url);
        } else {
            setViewer({ visible: true, index: Math.max(images.indexOf(item), 0) });
        }
    };

    const handleDecline = () => {
        setShowRejectModal(true);
    };

    const handleAccept = () => {
        setShowApprovedModal(true);
    };

    const handleCloseModal = () => {
        setShowApprovedModal(false);
    };

    const handleCloseRejectModal = () => {
        setShowRejectModal(false);
    };

    // Decline: the customer is notified (with the reason) so they can pick another provider.
    const handleSendRejection = async () => {
        if (acting) return;
        if (!rejectReason.trim()) {
            Alert.alert('Reason needed', 'Please tell the customer why you are declining.');
            return;
        }
        setActing(true);
        try {
            await declineServiceRequest(requestId, { reason: rejectReason.trim() });
            setShowRejectModal(false);
            navigation.goBack();
        } catch (error) {
            setActing(false);
            Alert.alert('Could not decline', error.message);
        }
    };

    const handleSendQuote = async () => {
        if (acting) return;
        const labor = Number(laborCost) || 0;
        const parts = Number(partsCost) || 0;
        if (labor + parts <= 0) {
            Alert.alert('Missing price', 'Enter a labor or parts cost first.');
            return;
        }
        setActing(true);
        try {
            await submitQuotation(requestId, { laborCost: labor, partsCost: parts, remarks: notes.trim() });
            setShowApprovedModal(false);
            Alert.alert('Quotation sent', 'The customer has been notified.', [
                { text: 'OK', onPress: () => navigation.goBack() },
            ]);
        } catch (error) {
            setActing(false);
            Alert.alert('Could not send the quotation', error.message);
        }
    };

    const possibleCauses = request?.ai?.possibleCauses || [];
    const customer = request?.customer || {};
    const distance = formatDistance(request?.distanceKm ?? customer.distanceKm);
    const mapLabel = distance !== null ? `${distance} km away` : customer.address ? 'View map' : null;
    const isClosed = request?.status === 'closed';
    const statusNote = isClosed
        ? request?.closedBy === 'customer'
            ? 'The customer declined your quotation.'
            : 'You declined this request.'
        : null;
    const closedReason = isClosed ? request?.declinedReason : null;
    const canRespond = request?.canApprove !== false && !['quoted', 'closed'].includes(request?.status);

    const total = (Number(laborCost) || 0) + (Number(partsCost) || 0);
    const peso = (value) => `₱${value.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const locationType = request?.serviceLocationType === 'home' ? 'Home-based' : request?.serviceLocationType === 'shop' ? 'Shop-based' : null;

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView contentContainerStyle={[styles.scrollContent, canRespond && styles.scrollWithFooter]}>
                <BackButton onPress={handleBack} />
                <ScreenTitle style={styles.title}>Service Request</ScreenTitle>

                {loading ? (
                    <ActivityIndicator color={P.blue} style={styles.loader} />
                ) : loadError ? (
                    <Text style={styles.bodyText}>{loadError}</Text>
                ) : !request ? null : (
                    <>
                        <View style={styles.numberRow}>
                            <Text style={styles.requestNumber}>
                                Request #{getRequestNumber(request, route?.params?.requestNumber)}
                            </Text>
                            {request.statusLabel ? (
                                <Chip label={request.statusLabel} tone={isClosed ? 'red' : 'blue'} style={styles.numberChip} />
                            ) : null}
                        </View>

                        {statusNote ? <Text style={styles.closedStatusNote}>{statusNote}</Text> : null}
                        {closedReason ? (
                            <Card style={styles.block}>
                                <SectionLabel>Decline reason</SectionLabel>
                                <Text style={styles.bodyText}>{closedReason}</Text>
                            </Card>
                        ) : null}

                        <Card style={styles.block}>
                            <SectionLabel>Customer</SectionLabel>
                            <View style={styles.customerRow}>
                                {customer.avatarUrl ? (
                                    <Image source={{ uri: customer.avatarUrl }} style={styles.customerAvatar} />
                                ) : (
                                    <Avatar name={customer.name} size={52} />
                                )}
                                <View style={styles.customerInfo}>
                                    <Text style={styles.customerName}>{customer.name || 'Customer'}</Text>
                                    <Text style={styles.customerAddress}>{customer.address || 'No address given'}</Text>
                                </View>
                            </View>
                            {(mapLabel || locationType) ? (
                                <View style={styles.chipRow}>
                                    {mapLabel ? (
                                        <TouchableOpacity onPress={handleViewLocation} accessibilityRole="link" style={styles.mapChip}>
                                            <MapPinIcon width={14} height={14} color={P.blueInk} />
                                            <Text style={styles.mapChipText}>{mapLabel}</Text>
                                        </TouchableOpacity>
                                    ) : null}
                                    {locationType ? <Chip label={locationType} tone="green" /> : null}
                                </View>
                            ) : null}
                        </Card>

                        <Card style={styles.block}>
                            <SectionLabel>Customer concern</SectionLabel>
                            <Text style={styles.bodyText}>{request.concern || request.description || 'No description provided.'}</Text>

                            {attachments.length > 0 ? (
                                <View style={styles.mediaRow}>
                                    {visibleTiles.map((item, position) => {
                                        const isVideo = item.type === 'video';
                                        const isLastTile = position === MAX_VISIBLE_TILES - 1;
                                        const showMore = isLastTile && hiddenCount > 0;
                                        const previewUrl = isVideo ? item.thumbnailUrl : item.thumbnailUrl || item.url;
                                        return (
                                            <TouchableOpacity
                                                key={`${item.url}-${position}`}
                                                style={[styles.mediaTile, isLastTile && styles.mediaTileLast]}
                                                activeOpacity={0.8}
                                                onPress={() => handleOpenAttachment(position)}
                                                accessibilityRole="button"
                                                accessibilityLabel={
                                                    showMore
                                                        ? `Open attachment, ${hiddenCount} more`
                                                        : isVideo
                                                            ? 'Play attached video'
                                                            : 'View attached photo'
                                                }
                                            >
                                                {previewUrl ? <Image source={{ uri: previewUrl }} style={styles.mediaImage} /> : null}
                                                {isVideo ? (
                                                    <View style={styles.playOverlay}>
                                                        <Image source={require('../assets/icon_play_white.png')} style={styles.playIcon} />
                                                    </View>
                                                ) : null}
                                                {showMore ? (
                                                    <View style={styles.moreOverlay}>
                                                        <Text style={styles.moreText}>+{hiddenCount}</Text>
                                                    </View>
                                                ) : null}
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            ) : null}
                        </Card>

                        {request.ai && (
                            <Card style={styles.block}>
                                <View style={styles.aiHeader}>
                                    <SparklesIcon width={16} height={16} color={P.blue} />
                                    <SectionLabel style={styles.aiLabel}>AI diagnosis (preliminary)</SectionLabel>
                                </View>
                                <Text style={styles.aiTitle}>{request.ai.diagnosis}</Text>
                                {request.ai.confidence !== undefined && request.ai.confidence !== null ? (
                                    <>
                                        <View style={styles.meter}>
                                            <View style={[styles.meterFill, { width: `${Math.max(0, Math.min(100, Number(request.ai.confidence) || 0))}%` }]} />
                                        </View>
                                        <Text style={styles.meterLabel}>{request.ai.confidence}% confidence</Text>
                                    </>
                                ) : null}
                                {possibleCauses.length > 0 ? (
                                    <>
                                        <SectionLabel style={styles.causesLabel}>Possible causes</SectionLabel>
                                        {possibleCauses.map((cause) => (
                                            <Text key={cause} style={styles.causeItem}>• {cause}</Text>
                                        ))}
                                    </>
                                ) : null}
                            </Card>
                        )}
                    </>
                )}
            </ScrollView>

            {canRespond && !loading && request ? (
                <FooterBar>
                    <OutlineButton label="Decline" tone="danger" onPress={handleDecline} disabled={acting} style={styles.footerGap} />
                    <GradientButton label="Accept" onPress={handleAccept} disabled={acting} />
                </FooterBar>
            ) : null}

            <MediaViewerModal
                visible={viewer.visible}
                images={images}
                initialIndex={viewer.index}
                onClose={() => setViewer((current) => ({ ...current, visible: false }))}
            />

            {/* Send quotation */}
            <Modal visible={showApprovedModal} transparent animationType="slide" onRequestClose={handleCloseModal}>
                <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                    <TouchableOpacity style={styles.modalDismiss} activeOpacity={1} onPress={handleCloseModal} accessibilityLabel="Close" />
                    <Sheet
                        title="Send quotation"
                        subtitle={`Request #${getRequestNumber(request, route?.params?.requestNumber)} approved. Send a pre-repair quotation to the customer.`}
                        onClose={handleCloseModal}
                    >
                        <View style={styles.costRow}>
                            <Field
                                style={[styles.costField, styles.costFieldSpacing]}
                                label="Labor"
                                prefix="₱"
                                placeholder="0.00"
                                keyboardType="decimal-pad"
                                value={laborCost}
                                onChangeText={(text) => setLaborCost(sanitizeAmount(text))}
                            />
                            <Field
                                style={styles.costField}
                                label="Parts"
                                prefix="₱"
                                placeholder="0.00"
                                keyboardType="decimal-pad"
                                value={partsCost}
                                onChangeText={(text) => setPartsCost(sanitizeAmount(text))}
                            />
                        </View>
                        <Field
                            label="Notes"
                            multiline
                            placeholder="Parts needed, timeline..."
                            value={notes}
                            onChangeText={setNotes}
                        />
                        <View style={styles.totalRow}>
                            <Text style={styles.totalLabel}>Labor + parts</Text>
                            <Text style={styles.totalValue}>{peso(total)}</Text>
                        </View>
                        <Text style={styles.feeNote}>A service fee is added when the customer receives the quotation.</Text>
                        <GradientButton label="Send quotation" onPress={handleSendQuote} loading={acting} style={styles.sheetButton} />
                    </Sheet>
                </KeyboardAvoidingView>
            </Modal>

            {/* Reason for rejection */}
            <Modal visible={showRejectModal} transparent animationType="slide" onRequestClose={handleCloseRejectModal}>
                <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                    <TouchableOpacity style={styles.modalDismiss} activeOpacity={1} onPress={handleCloseRejectModal} accessibilityLabel="Close" />
                    <Sheet title="Reason for rejection" subtitle="State a proper reason for rejection." onClose={handleCloseRejectModal}>
                        <Field
                            multiline
                            placeholder="Enter your reason here."
                            value={rejectReason}
                            onChangeText={setRejectReason}
                            maxLength={500}
                        />
                        <GradientButton
                            label="Send"
                            onPress={handleSendRejection}
                            loading={acting}
                            disabled={!rejectReason.trim()}
                            style={styles.sheetButton}
                        />
                    </Sheet>
                </KeyboardAvoidingView>
            </Modal>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: P.bg },
    scrollContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32 },
    scrollWithFooter: { paddingBottom: 24 },
    title: { marginTop: 12, marginBottom: 4 },
    loader: { marginTop: 24 },
    numberRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
    requestNumber: { fontSize: 14, color: P.muted },
    numberChip: { marginLeft: 8 },
    closedStatusNote: { fontSize: 14, fontWeight: '600', color: P.redInk, marginBottom: 12 },
    block: { marginBottom: 12 },
    bodyText: { fontSize: 15, lineHeight: 22, color: P.ink },
    customerRow: { flexDirection: 'row', alignItems: 'flex-start' },
    customerAvatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#EEF1F6' },
    customerInfo: { flex: 1, marginLeft: 12 },
    customerName: { fontSize: 15, fontWeight: '600', color: P.ink },
    customerAddress: { fontSize: 13, lineHeight: 18, color: P.muted, marginTop: 2 },
    chipRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
    mapChip: {
        flexDirection: 'row', alignItems: 'center', backgroundColor: P.blueBg, borderRadius: 999,
        paddingHorizontal: 10, paddingVertical: 4, marginRight: 6,
    },
    mapChipText: { fontSize: 12, fontWeight: '600', color: P.blueInk, marginLeft: 4 },
    mediaRow: { flexDirection: 'row', marginTop: 12 },
    mediaTile: {
        width: 63, height: 90, marginRight: 12, borderRadius: 10, backgroundColor: '#D9D9D9',
        overflow: 'hidden', alignItems: 'center', justifyContent: 'center',
    },
    mediaTileLast: { marginRight: 0 },
    mediaImage: { ...StyleSheet.absoluteFillObject, resizeMode: 'cover' },
    playOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
    playIcon: { width: 25, height: 25, resizeMode: 'contain' },
    moreOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
    moreText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
    aiHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
    aiLabel: { marginLeft: 6, marginBottom: 0 },
    aiTitle: { fontSize: 15, fontWeight: '600', lineHeight: 21, color: P.ink },
    meter: { height: 6, borderRadius: 3, backgroundColor: '#DDE3EF', marginTop: 10, overflow: 'hidden' },
    meterFill: { height: 6, borderRadius: 3, backgroundColor: P.blue },
    meterLabel: { fontSize: 13, color: P.muted, marginTop: 4 },
    causesLabel: { marginTop: 12, marginBottom: 4 },
    causeItem: { fontSize: 14, lineHeight: 22, color: P.ink },
    footerGap: { marginRight: 10 },

    // Sheets
    modalOverlay: { flex: 1, backgroundColor: 'rgba(11,27,77,0.5)', justifyContent: 'flex-end' },
    modalDismiss: { flex: 1 },
    costRow: { flexDirection: 'row', marginBottom: 14 },
    costField: { flex: 1 },
    costFieldSpacing: { marginRight: 12 },
    totalRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 },
    totalLabel: { fontSize: 15, color: P.muted },
    totalValue: { fontSize: 15, fontWeight: '700', color: P.ink },
    feeNote: { fontSize: 13, color: P.muted, marginTop: 2 },
    sheetButton: { flex: 0, alignSelf: 'stretch', marginTop: 14 },

    // Photo viewer
    viewerContainer: { flex: 1, backgroundColor: '#000000' },
    viewerTopBar: {
        position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: 23, paddingBottom: 14,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    },
    viewerCounter: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
    viewerCloseButton: { position: 'absolute', right: 20, bottom: 12 },
    viewerErrorText: { position: 'absolute', fontSize: 15, color: '#FFFFFF' },
});

export default ViewServiceRequest;
