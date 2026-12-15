import React, { useState, useCallback } from 'react';
import {
    View,
    Text,
    Image,
    TouchableOpacity,
    ScrollView,
    StyleSheet,
    ActivityIndicator,
    RefreshControl,
    Modal,
    Linking,
    Alert,
    Dimensions,
    AppState,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { getRepairDetails } from '../api/servicerequest_api';
import { formatDateTime } from '../utils/formatters';
import { ChevronLeftIcon, CheckIcon, CloseIcon } from '../assets/icons';

// Local palette (this screen is self-contained on purpose).
const C = {
    bg: '#F5F7FB',
    ink: '#0B1B4D',
    navy: '#0A1F7A',
    blue: '#0057B8',
    muted: '#5B6475',
    border: '#E3E8F2',
    cardBorder: '#E6EAF2',
    rail: '#D9DFEB',
    pendingBorder: '#C9D1E0',
    tile: '#EEF1F6',
    chipBg: '#E6EFFD',
    chipFg: '#1A4FA3',
};

const MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
];
const MAX_TILES = 4;
const TILE_WIDTH = 70;
const TILE_HEIGHT = 90;
const POLL_INTERVAL_MS = 15000; // match the web repair-details live refresh
const formatLongDateTime = (iso) => {
    const date = new Date(iso);
    if (!iso || Number.isNaN(date.getTime())) return '';
    const hours = date.getHours();
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}, ${hours % 12 || 12}:${minutes} ${hours >= 12 ? 'PM' : 'AM'}`;
};

const RepairDetails = ({ navigation, route }) => {
    const requestId = route?.params?.requestId ?? route?.params?.requestNumber;

    const [details, setDetails] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loadFailed, setLoadFailed] = useState(false);
    const [viewer, setViewer] = useState(null); // { images: [url], index }

    const load = useCallback(async () => {
        if (!requestId) {
            setLoadFailed(true);
            return;
        }
        try {
            setDetails(await getRepairDetails(requestId));
            setLoadFailed(false);
        } catch (error) {
            setLoadFailed(true);
        }
    }, [requestId]);

    useFocusEffect(
        useCallback(() => {
            load().finally(() => setLoading(false));
            const timer = setInterval(() => {
                if (AppState.currentState === 'active') load();
            }, POLL_INTERVAL_MS);
            return () => clearInterval(timer);
        }, [load]),
    );

    const handleRefresh = async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
    };

    const handleBack = () => navigation.goBack();

    const handleOpenMedia = (media, item) => {
        if (item.type === 'video') {
            Linking.openURL(item.url).catch(() => Alert.alert('Unable to play video', 'Please try again later.'));
            return;
        }
        const images = media.filter((m) => m.type === 'image').map((m) => m.url);
        setViewer({ images, index: Math.max(images.indexOf(item.url), 0) });
    };

    const renderMediaStrip = (media) => {
        const shown = media.slice(0, MAX_TILES);
        const extra = media.length - MAX_TILES;
        return (
            <View style={styles.mediaRow}>
                {shown.map((item, index) => {
                    const isLast = index === shown.length - 1;
                    return (
                        <TouchableOpacity
                            key={`${item.url}-${index}`}
                            style={[styles.mediaTile, index < shown.length - 1 && styles.mediaTileSpacing]}
                            onPress={() => handleOpenMedia(media, item)}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={item.type === 'video' ? 'Play video' : 'View photo'}
                        >
                            {item.type === 'video' ? (
                                <View style={styles.videoTile}>
                                    <View style={styles.playTriangle} />
                                </View>
                            ) : (
                                <Image source={{ uri: item.url }} style={styles.mediaImage} />
                            )}
                            {isLast && extra > 0 ? (
                                <View style={styles.moreOverlay}>
                                    <Text style={styles.moreText}>+{extra}</Text>
                                </View>
                            ) : null}
                        </TouchableOpacity>
                    );
                })}
            </View>
        );
    };

    const renderUpdate = (update) => {
        const hasMedia = update.media && update.media.length > 0;
        const text = update.note || `The repair status was updated at ${formatLongDateTime(update.createdAt)}.`;
        return (
            <View key={update.id} style={styles.updateBlock}>
                {update.note || hasMedia ? <Text style={styles.noteTitle}>Service Provider’s Note</Text> : null}
                <Text style={styles.noteText}>{text}</Text>
                {hasMedia ? renderMediaStrip(update.media) : null}
            </View>
        );
    };

    const renderStep = (step, index, steps) => {
        const isLast = index === steps.length - 1;
        return (
            <View key={step.key} style={styles.stepRow}>
                <View style={styles.railColumn}>
                    <View style={[styles.stepCircle, step.done ? styles.stepCircleDone : styles.stepCirclePending]}>
                        {step.done ? <CheckIcon width={14} height={14} color="#FFFFFF" /> : null}
                    </View>
                    {!isLast ? <View style={styles.railLine} /> : null}
                </View>
                <View style={[styles.stepBody, isLast && styles.stepBodyLast]}>
                    <Text style={[styles.stepLabel, !step.done && styles.stepLabelPending]}>{step.label}</Text>
                    {step.done && step.timestamp ? (
                        <Text style={styles.stepTime}>{formatDateTime(step.timestamp)}</Text>
                    ) : null}
                    {step.updates.map(renderUpdate)}
                </View>
            </View>
        );
    };

    const renderBody = () => {
        if (loading) return <ActivityIndicator style={styles.loader} color={C.blue} />;
        if (loadFailed && !details) {
            return (
                <TouchableOpacity style={styles.errorBanner} onPress={load}>
                    <Text style={styles.errorBannerText}>Couldn’t load the repair details. Tap to retry.</Text>
                </TouchableOpacity>
            );
        }
        if (!details) return null;
        return (
            <>
                <View style={styles.card}>
                    <View style={styles.requestHeader}>
                        <View style={styles.requestHeaderText}>
                            <Text style={styles.requestNumber}>Request #{details.requestNumber}</Text>
                            <Text style={styles.providerName}>{details.providerName}</Text>
                        </View>
                        {details.statusLabel ? (
                            <View style={styles.statusBadge}>
                                <Text style={styles.statusBadgeText}>{details.statusLabel}</Text>
                            </View>
                        ) : null}
                    </View>
                    {!!details.description && (
                        <View style={styles.concernBlock}>
                            <Text style={styles.concernLabel}>Your Concern</Text>
                            <Text style={styles.concernText}>{details.description}</Text>
                        </View>
                    )}
                </View>
                {loadFailed ? (
                    <TouchableOpacity style={styles.errorBanner} onPress={load}>
                        <Text style={styles.errorBannerText}>Couldn’t refresh. Tap to retry.</Text>
                    </TouchableOpacity>
                ) : null}
                <View style={[styles.card, styles.timeline]}>{details.steps.map(renderStep)}</View>
            </>
        );
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
            >
                <TouchableOpacity
                    style={styles.backButton}
                    onPress={handleBack}
                    activeOpacity={0.6}
                    accessibilityRole="button"
                    accessibilityLabel="Go back"
                >
                    <ChevronLeftIcon width={22} height={22} color={C.navy} />
                </TouchableOpacity>
                <Text style={styles.headerTitle} accessibilityRole="header">My Requests</Text>
                {renderBody()}
            </ScrollView>

            <Modal visible={!!viewer} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
                <View style={styles.viewerBackdrop}>
                    <TouchableOpacity
                        style={styles.viewerClose}
                        onPress={() => setViewer(null)}
                        accessibilityRole="button"
                        accessibilityLabel="Close"
                    >
                        <CloseIcon width={24} height={24} color="#FFFFFF" />
                    </TouchableOpacity>
                    {viewer ? (
                        <ScrollView
                            horizontal
                            pagingEnabled
                            showsHorizontalScrollIndicator={false}
                            contentOffset={{ x: viewer.index * Dimensions.get('window').width, y: 0 }}
                        >
                            {viewer.images.map((uri) => (
                                <View key={uri} style={styles.viewerPage}>
                                    <Image source={{ uri }} style={styles.viewerImage} resizeMode="contain" />
                                </View>
                            ))}
                        </ScrollView>
                    ) : null}
                </View>
            </Modal>
        </SafeAreaView>
    );
};

const WINDOW_WIDTH = Dimensions.get('window').width;

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: C.bg },
    scrollContent: { paddingHorizontal: 20, paddingTop: 28, paddingBottom: 37 },
    backButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: C.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerTitle: { fontSize: 28, lineHeight: 34, fontWeight: '700', color: C.navy, marginTop: 12, marginBottom: 14 },

    card: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: C.cardBorder,
        borderRadius: 20,
        padding: 16,
        marginBottom: 14,
        shadowColor: C.navy,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 1,
    },
    requestHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
    requestHeaderText: { flex: 1, paddingRight: 12 },
    requestNumber: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: C.ink },
    providerName: { fontSize: 14, lineHeight: 20, color: C.muted, marginTop: 2 },
    statusBadge: {
        backgroundColor: C.chipBg,
        borderRadius: 999,
        paddingVertical: 4,
        paddingHorizontal: 10,
    },
    statusBadgeText: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: C.chipFg },
    concernBlock: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#EEF1F6' },
    concernLabel: { fontSize: 12, lineHeight: 16, fontWeight: '600', letterSpacing: 0.96, textTransform: 'uppercase', color: '#4A5368' },
    concernText: { fontSize: 14, lineHeight: 21, color: C.ink, marginTop: 6 },

    // Timeline
    timeline: { paddingBottom: 20 },
    stepRow: { flexDirection: 'row' },
    railColumn: { width: 26, alignItems: 'center' },
    stepCircle: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    stepCircleDone: { backgroundColor: C.navy },
    stepCirclePending: { backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: C.pendingBorder },
    railLine: { flex: 1, width: 2, backgroundColor: C.rail, marginVertical: 2 },
    stepBody: { flex: 1, paddingLeft: 14, paddingBottom: 24 },
    stepBodyLast: { paddingBottom: 0 },
    stepLabel: { fontSize: 15, lineHeight: 24, fontWeight: '700', color: C.navy },
    stepLabelPending: { color: C.muted, fontWeight: '600' },
    stepTime: { fontSize: 12, lineHeight: 18, color: C.muted },

    updateBlock: { marginTop: 10, backgroundColor: C.bg, borderRadius: 14, padding: 12 },
    noteTitle: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: C.muted },
    noteText: { fontSize: 14, lineHeight: 20, color: C.ink, marginTop: 2 },

    mediaRow: { flexDirection: 'row', marginTop: 10 },
    mediaTile: { width: TILE_WIDTH, height: TILE_HEIGHT, backgroundColor: C.tile, borderRadius: 12, overflow: 'hidden' },
    mediaTileSpacing: { marginRight: 10 },
    mediaImage: { width: '100%', height: '100%' },
    videoTile: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.tile },
    playTriangle: {
        width: 0,
        height: 0,
        borderTopWidth: 10,
        borderBottomWidth: 10,
        borderLeftWidth: 16,
        borderTopColor: 'transparent',
        borderBottomColor: 'transparent',
        borderLeftColor: C.navy,
        marginLeft: 5,
    },
    moreOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(11, 27, 77, 0.45)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    moreText: { fontSize: 16, lineHeight: 28, fontWeight: '700', color: '#FFFFFF' },

    loader: { marginTop: 34 },
    errorBanner: {
        borderWidth: 1,
        borderColor: C.cardBorder,
        borderRadius: 16,
        backgroundColor: '#FFFFFF',
        padding: 16,
        marginBottom: 14,
    },
    errorBannerText: { fontSize: 14, color: C.muted },

    viewerBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' },
    viewerClose: {
        position: 'absolute',
        top: 48,
        right: 20,
        zIndex: 2,
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: 'rgba(255,255,255,0.16)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    viewerPage: { width: WINDOW_WIDTH, alignItems: 'center', justifyContent: 'center' },
    viewerImage: { width: WINDOW_WIDTH, height: '80%' },
});

export default RepairDetails;