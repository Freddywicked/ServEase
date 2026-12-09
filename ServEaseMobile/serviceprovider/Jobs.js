import React, { useState, useCallback } from 'react';
import {
    View,
    Image,
    Text,
    TextInput,
    TouchableOpacity,
    ScrollView,
    StyleSheet,
    ActivityIndicator,
    RefreshControl,
    Modal,
    KeyboardAvoidingView,
    Platform,
    Alert,
} from 'react-native';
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
import LinearGradient from 'react-native-linear-gradient';

/* ============================================================================
 * Jobs (Service Provider) — "Active Jobs"
 * ----------------------------------------------------------------------------
 * Everything comes from the shared provider Jobs endpoints (see api/providerWork_api.js):
 *   GET /provider/jobs             -> On-going cards (stages, current step, AI suggestion, ...)
 *   GET /provider/jobs/quotations?includePaymentRequests=true
 *       -> unsettled additional-parts requests and their customer price negotiations
 * Accept / Decline use the same job/payment-request negotiation endpoints as the web app.
 * Nothing on this screen is hard-coded data; only labels of the UI itself are static.
 * ========================================================================== */

const POLL_INTERVAL_MS = 15000;

// Fonts from the Figma (same convention as IncomingServiceRequest.js).
const FONT_ROBOTO_BOLD = Platform.OS === 'ios' ? { fontFamily: 'Roboto-Bold' } : { fontWeight: '700' };
const FONT_QUICKSAND_MEDIUM = { fontFamily: 'Quicksand-Medium' };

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

    // Modals: `acceptedNotice` is the "Price Negotiated" confirmation; `rejectTarget` is the
    // quotation being declined (its "Reason for Rejection" modal).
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
            // Keep the last known data. A 401 is already handled by api/client.
            setLoadFailed(true);
        }
    }, []);

    // Load on focus and poll while visible, matching the web Active Jobs behavior. Cleanup stops
    // requests when the provider navigates away; pull-to-refresh remains available as well.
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

    // The chat thread id IS the request reference ("SR-0001"), as in IncomingServiceRequest.js.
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
        matches(job.requestNumber, job.customerName, job.currentStepLabel, job.statusLabel),
    );
    const visibleQuotations = quotations.filter((q) => matches(q.requestNumber, q.customerName, q.customerMessage));

    const showSections = selectedFilter === 'Active';
    const showQuotations = showSections && section === 'quotations';

    // ----- cards -----
    const renderStepBar = (job) => {
        const stages = job.stages || [];
        if (stages.length === 0) return null;
        const isDone = job.status === 'Done';
        return (
            <View style={styles.stepRow}>
                {stages.map((stage, index) => {
                    let segmentStyle = styles.stepSegmentUpcoming;
                    if (isDone || (job.started && index < job.currentStepIndex)) segmentStyle = styles.stepSegmentDone;
                    else if (job.started && index === job.currentStepIndex) segmentStyle = styles.stepSegmentCurrent;
                    return (
                        <View
                            key={`${stage}-${index}`}
                            style={[styles.stepSegmentBase, segmentStyle, index === stages.length - 1 && styles.stepSegmentLast]}
                        />
                    );
                })}
            </View>
        );
    };

    const renderJobCard = (job) => (
        <View key={job.id} style={styles.card}>
            <View style={styles.cardTopRow}>
                <Text style={styles.requestNumber}>Request #{job.requestNumber}</Text>
                {job.statusLabel ? (
                    <View style={styles.statusBadge}>
                        <Text style={styles.statusBadgeText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{job.statusLabel}</Text>
                    </View>
                ) : null}
            </View>
            <Text style={styles.cardSubtitle}>
                {job.customerName}
                {job.createdAt ? ` | ${formatShortDate(job.createdAt)}` : ''}
            </Text>

            {job.aiSuggestion ? (
                <View style={styles.aiBanner}>
                    <Image source={require('../assets/icon_lightning.png')} style={styles.aiIcon} />
                    <Text style={styles.aiBannerText} numberOfLines={3}>
                        AI suggests {String(job.aiSuggestion).toLowerCase()}
                        {job.aiConfidence !== null && job.aiConfidence !== undefined ? ` (${Math.round(job.aiConfidence)}% confidence)` : ''}
                    </Text>
                </View>
            ) : null}

            <View style={styles.divider} />

            {renderStepBar(job)}
            {job.currentStepLabel ? (
                <Text style={styles.currentStepLabel}>Current Step: {job.currentStepLabel}</Text>
            ) : null}

            {job.status !== 'Done' && (
                <View style={styles.actionRow}>
                    <TouchableOpacity
                        style={[styles.actionButton, styles.actionPrimary, styles.actionSpacing]}
                        onPress={() => handleUpdateStatus(job.id)}
                    >
                        <Text style={styles.actionText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>Update Status</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.actionButton, styles.actionSecondary]}
                        onPress={() => handleNotifyAdditionalParts(job.id)}
                    >
                        <Text style={styles.actionText} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.85}>Notify Additional Parts</Text>
                    </TouchableOpacity>
                </View>
            )}
        </View>
    );

    const renderQuotationCard = (quotation) => {
        const busy = busyId === quotation.paymentRequestId;
        const canAnswerNegotiation = quotation.status === 'pending' && quotation.negotiationStatus === 'requested';
        const awaitingPayment = quotation.status === 'approved';
        const displayAmount = canAnswerNegotiation && quotation.proposedAmount !== null && quotation.proposedAmount !== undefined
            ? quotation.proposedAmount
            : quotation.amount ?? quotation.originalAmount;
        return (
            <View key={quotation.paymentRequestId} style={styles.card}>
                <View style={styles.cardTopRow}>
                    <Text style={styles.requestNumber}>Request #{quotation.requestNumber}</Text>
                    <View style={[styles.statusBadge, styles.statusBadgeNegotiation]}>
                        <Text style={styles.statusBadgeText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{quotation.statusLabel || 'Price Negotiation'}</Text>
                    </View>
                </View>
                <Text style={styles.cardSubtitle}>
                    {quotation.customerName}
                    {quotation.createdAt ? ` | ${formatShortDate(quotation.createdAt)}` : ''}
                </Text>
                {quotation.distanceKm !== null && quotation.distanceKm !== undefined ? (
                    <View style={styles.distanceRow}>
                        <Image source={require('../assets/icon_pinloc.png')} style={styles.pinIcon} />
                        <Text style={styles.distanceText}>{quotation.distanceKm} km away</Text>
                    </View>
                ) : null}

                <Text style={styles.negotiationIntro}>
                    {canAnswerNegotiation
                        ? 'The customer wants to negotiate with a suggested amount:'
                        : awaitingPayment
                            ? 'The customer approved this request. Waiting for payment or Pay Later.'
                            : 'Additional parts payment request — waiting for the customer.'}
                </Text>
                <View style={styles.messageBox}>
                    <View style={styles.messageTextWrap}>
                        <Text style={styles.messageTitle}>{canAnswerNegotiation ? 'Customer Message' : 'Request Details'}</Text>
                        <Text style={styles.messageBody}>
                            {canAnswerNegotiation
                                ? quotation.customerMessage || `Original amount ${formatPeso(quotation.originalAmount)}`
                                : quotation.providerNotes || `Additional parts ${formatPeso(displayAmount)}`}
                        </Text>
                    </View>
                    <View style={styles.messageAmountWrap}>
                        <Text style={styles.messageAmount}>₱ {Number(displayAmount || 0).toLocaleString('en-PH')}</Text>
                        <Text style={styles.messageAmountCaption}>
                            {canAnswerNegotiation ? 'suggested amount' : awaitingPayment ? 'awaiting payment' : 'due for approval'}
                        </Text>
                    </View>
                </View>

                <View style={styles.divider} />
                <View style={styles.quotationActions}>
                    <TouchableOpacity
                        style={[styles.smallButton, styles.messageButton]}
                        onPress={() => handleMessageCustomer(quotation)}
                        disabled={busy}
                    >
                        <Text style={styles.messageButtonText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>Message</Text>
                    </TouchableOpacity>
                    {canAnswerNegotiation && (
                        <>
                            <TouchableOpacity
                                style={[styles.smallButton, styles.declineButton, busy && styles.buttonDisabled]}
                                onPress={() => handleOpenReject(quotation)}
                                disabled={busy}
                            >
                                <Text style={styles.smallButtonText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>Decline</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.smallButton, styles.acceptButton, busy && styles.buttonDisabled]}
                                onPress={() => handleAccept(quotation)}
                                disabled={busy}
                            >
                                {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.smallButtonText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>Accept</Text>}
                            </TouchableOpacity>
                        </>
                    )}
                </View>
            </View>
        );
    };

    const renderBody = () => {
        if (loading) return <ActivityIndicator style={styles.loader} color="#0255AF" />;
        if (showQuotations) {
            if (visibleQuotations.length > 0) return visibleQuotations.map(renderQuotationCard);
            return !loadFailed && <Text style={styles.emptyStateText}>No quotations found</Text>;
        }
        if (visibleJobs.length > 0) return visibleJobs.map(renderJobCard);
        return !loadFailed && <Text style={styles.emptyStateText}>No jobs found</Text>;
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
                keyboardShouldPersistTaps="handled"
            >
                <Text style={styles.headerTitle}>Active Jobs</Text>

                <View style={styles.searchBox}>
                    <Image source={require('../assets/icon_search_colored.png')} style={styles.searchIcon} />
                    <TextInput
                        style={styles.searchInput}
                        placeholder="Search job details"
                        placeholderTextColor="#727272"
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                    />
                </View>

                <View style={styles.filterRow}>
                    {FILTER_OPTIONS.map((filter, index) => {
                        const isActive = filter.key === selectedFilter;
                        const showDot = filter.key === 'Active' && quotations.length > 0;
                        return (
                            <TouchableOpacity
                                key={filter.key}
                                style={[
                                    styles.filterPill,
                                    isActive && styles.filterPillActive,
                                    index < FILTER_OPTIONS.length - 1 && styles.filterPillSpacing,
                                ]}
                                onPress={() => setSelectedFilter(filter.key)}
                            >
                                <Text style={isActive ? styles.filterTextActive : styles.filterText}>{filter.label}</Text>
                                {showDot ? (
                                    <View style={styles.filterDot}>
                                        <Text style={styles.filterDotText}>{quotations.length > 9 ? '9+' : quotations.length}</Text>
                                    </View>
                                ) : null}
                            </TouchableOpacity>
                        );
                    })}
                </View>

                {showSections && (
                    <View style={styles.sectionRow}>
                        {SECTIONS.map((item) => {
                            const isActive = item.key === section;
                            return (
                                <TouchableOpacity key={item.key} style={styles.sectionTab} onPress={() => setSection(item.key)}>
                                    <Text style={isActive ? styles.sectionTextActive : styles.sectionText}>{item.label}</Text>
                                    <View style={[styles.sectionUnderline, isActive && styles.sectionUnderlineActive]} />
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                )}

                {loadFailed && (
                    <TouchableOpacity style={styles.errorBanner} onPress={loadJobs}>
                        <Text style={styles.errorBannerText}>Couldn't load your jobs. Tap to retry.</Text>
                    </TouchableOpacity>
                )}

                {renderBody()}
            </ScrollView>

            {/* "Price Negotiated" — the provider accepted the customer's suggested amount. */}
            <Modal visible={acceptedNotice} transparent animationType="fade" onRequestClose={() => setAcceptedNotice(false)}>
                <View style={styles.modalBackdrop}>
                    <View style={[styles.modalCard, styles.acceptedCard]}>
                        <TouchableOpacity style={styles.modalClose} onPress={() => setAcceptedNotice(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                            <View style={[styles.closeLine, styles.closeLineA]} />
                            <View style={[styles.closeLine, styles.closeLineB]} />
                        </TouchableOpacity>
                        <Text style={styles.acceptedTitle}>Price Negotiated</Text>
                        <Text style={styles.acceptedBody}>Your additional payment request has been updated.</Text>
                        <TouchableOpacity style={styles.gradientButton} onPress={() => setAcceptedNotice(false)} activeOpacity={0.85} accessibilityRole="button">
                            <LinearGradient colors={['#0255AF', '#04A5A5']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
                            <Text style={styles.gradientButtonText}>Confirm</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* "Reason for Rejection" — the provider declined the customer's suggested amount. */}
            <Modal visible={!!rejectTarget} transparent animationType="fade" onRequestClose={handleCloseReject}>
                <KeyboardAvoidingView style={styles.modalBackdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                    <View style={[styles.modalCard, styles.rejectCard]}>
                        <TouchableOpacity style={styles.modalClose} onPress={handleCloseReject} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                            <View style={[styles.closeLine, styles.closeLineA]} />
                            <View style={[styles.closeLine, styles.closeLineB]} />
                        </TouchableOpacity>
                        <Text style={styles.modalTitle}>Reason for Rejection</Text>
                        <Text style={styles.modalSubtitle}>State a proper reason for rejection.</Text>
                        <TextInput
                            style={styles.reasonInput}
                            placeholder="Enter your reason here."
                            placeholderTextColor="#B7B7B7"
                            multiline
                            maxLength={500}
                            value={rejectReason}
                            onChangeText={setRejectReason}
                        />
                        <TouchableOpacity
                            style={[styles.gradientButton, sendingReject && styles.buttonDisabled]}
                            onPress={handleSendReject}
                            disabled={sendingReject}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                        >
                            <LinearGradient colors={['#0255AF', '#04A5A5']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
                            {sendingReject ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.gradientButtonText}>Send</Text>}
                        </TouchableOpacity>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#FFFFFF' },
    scrollContent: { paddingHorizontal: 29, paddingTop: 18, paddingBottom: 120 }, // clears the floating tab bar
    headerTitle: { ...FONT_ROBOTO_BOLD, fontSize: 24, lineHeight: 28, color: '#021E79', marginBottom: 23 },

    // Search
    searchBox: {
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#9E9898',
        borderRadius: 10,
        backgroundColor: '#FFFFFF',
        paddingHorizontal: 14,
        marginBottom: 16,
    },
    searchIcon: { width: 14, height: 14, resizeMode: 'contain', tintColor: '#9A9A9A', marginRight: 9 },
    searchInput: { flex: 1, ...FONT_QUICKSAND_MEDIUM, fontSize: 13, color: '#292727', paddingVertical: 0 },

    // Filter pills
    filterRow: { flexDirection: 'row', marginBottom: 16 },
    filterPill: {
        minHeight: 38,
        flex: 1,
        borderWidth: 1,
        borderColor: '#B1A8A8',
        borderRadius: 20,
        backgroundColor: '#FFFDFD',
        alignItems: 'center',
        justifyContent: 'center',
    },
    filterPillActive: { backgroundColor: '#021E79' },
    filterPillSpacing: { marginRight: 7 },
    filterText: { ...FONT_QUICKSAND_MEDIUM, fontSize: 13, color: '#414141' },
    filterTextActive: { ...FONT_QUICKSAND_MEDIUM, fontSize: 13, color: '#FFFAFA' },
    filterDot: {
        position: 'absolute',
        top: -6,
        right: -3,
        minWidth: 18,
        height: 18,
        borderRadius: 9,
        backgroundColor: '#C61E1E',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 2,
    },
    filterDotText: { color: '#FFFFFF', fontSize: 10, fontWeight: '600' },

    // On-going | Quotations
    sectionRow: { flexDirection: 'row', marginBottom: 21 },
    sectionTab: { flex: 1, alignItems: 'center' },
    sectionText: { ...FONT_QUICKSAND_MEDIUM, fontSize: 13, color: '#292727', paddingVertical: 6 },
    sectionTextActive: { ...FONT_QUICKSAND_MEDIUM, fontSize: 13, fontWeight: '700', color: '#292727', paddingVertical: 6 },
    sectionUnderline: { alignSelf: 'stretch', height: 3, borderRadius: 10, backgroundColor: '#D9D9D9' },
    sectionUnderlineActive: { backgroundColor: '#18315B' },

    // Cards
    card: {
        borderWidth: 1,
        borderColor: '#818080',
        borderRadius: 10,
        backgroundColor: '#FFFFFF',
        paddingHorizontal: 14,
        paddingTop: 12,
        paddingBottom: 16,
        marginBottom: 18,
    },
    cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    // The request number keeps its full width; the pill takes what is left and shrinks its text to fit.
    requestNumber: { flexShrink: 0, marginRight: 8, fontSize: 15, lineHeight: 25, fontWeight: '700', color: '#292727' },
    statusBadge: {
        backgroundColor: '#62BB57',
        borderWidth: 1,
        borderColor: '#B1A8A8',
        borderRadius: 20,
        minHeight: 22,
        paddingVertical: 2,
        paddingHorizontal: 10,
        flexShrink: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    statusBadgeNegotiation: { backgroundColor: '#BB8157' },
    statusBadgeText: { ...FONT_QUICKSAND_MEDIUM, fontSize: 11, lineHeight: 16, color: '#FFFFFF', includeFontPadding: false },
    cardSubtitle: { fontSize: 12, lineHeight: 20, color: '#5B5959', marginBottom: 7 },

    aiBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#262728',
        borderRadius: 10,
        minHeight: 34,
        paddingVertical: 7,
        paddingHorizontal: 12,
        marginTop: 5,
    },
    aiIcon: { width: 10, height: 10, resizeMode: 'contain', tintColor: '#577FBB', marginRight: 9 },
    aiBannerText: { flex: 1, fontSize: 12, lineHeight: 20, color: '#FFFFFF' },

    divider: { height: 1, backgroundColor: 'rgba(0,0,0,0.4)', marginVertical: 14, opacity: 0.4 },

    stepRow: { flexDirection: 'row', marginBottom: 9, paddingHorizontal: 5 },
    stepSegmentBase: { flex: 1, height: 7, borderRadius: 10, marginRight: 7 },
    stepSegmentLast: { marginRight: 0 },
    stepSegmentDone: { backgroundColor: '#62BB57' },
    stepSegmentCurrent: { backgroundColor: '#021E79' },
    stepSegmentUpcoming: { backgroundColor: '#D9D9D9' },
    currentStepLabel: { fontSize: 12, lineHeight: 20, fontWeight: '700', color: '#5B5959', marginBottom: 12, paddingHorizontal: 5 },

    actionRow: { flexDirection: 'row', marginTop: 2 },
    actionButton: {
        flex: 1,
        minHeight: 41,
        paddingVertical: 5,
        paddingHorizontal: 6,
        borderWidth: 1,
        borderColor: '#B1A8A8',
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    actionPrimary: { backgroundColor: '#021E79' },
    actionSecondary: { backgroundColor: '#BBAE57' },
    actionSpacing: { marginRight: 14 },
    actionText: { textAlign: 'center', fontSize: 13, lineHeight: 22, fontWeight: '700', color: '#FFFFFF' },

    // Quotation card
    distanceRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 7 },
    pinIcon: { width: 10, height: 10, resizeMode: 'contain', marginRight: 5 },
    distanceText: { fontSize: 12, lineHeight: 20, color: '#5B5959' },
    negotiationIntro: { fontSize: 12, lineHeight: 20, fontWeight: '700', color: '#5B5959', marginBottom: 7 },
    messageBox: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: '#FFFED3',
        borderWidth: 1,
        borderColor: '#B1A8A8',
        borderRadius: 10,
        paddingVertical: 9,
        paddingHorizontal: 14,
    },
    messageTextWrap: { flex: 1, paddingRight: 9 },
    messageTitle: { fontSize: 13, lineHeight: 22, fontWeight: '700', color: '#BB8157' },
    messageBody: { fontSize: 12, lineHeight: 17, color: '#292727' },
    messageAmountWrap: { alignItems: 'center', flexShrink: 0 },
    messageAmount: { fontSize: 13, lineHeight: 22, fontWeight: '700', color: '#292727' },
    messageAmountCaption: { fontSize: 12, lineHeight: 17, color: '#292727' },
    quotationActions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center' },
    smallButton: {
        minHeight: 41,
        minWidth: 80,
        flexShrink: 1,
        paddingHorizontal: 8,
        borderWidth: 1,
        borderColor: '#B1A8A8',
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: 7,
    },
    messageButton: { backgroundColor: '#FFFDFD' },
    messageButtonText: { fontSize: 13, lineHeight: 22, fontWeight: '700', color: '#414141' },
    declineButton: { backgroundColor: '#C62828' },
    acceptButton: { backgroundColor: '#167713' },
    smallButtonText: { fontSize: 13, lineHeight: 22, fontWeight: '700', color: '#FFFFFF' },
    buttonDisabled: { opacity: 0.6 },

    emptyStateText: { fontSize: 14, color: '#999999', textAlign: 'center', marginTop: 28 },
    loader: { marginTop: 34 },
    errorBanner: {
        borderWidth: 1,
        borderColor: '#E0E0E0',
        borderRadius: 10,
        backgroundColor: '#F9F9F9',
        padding: 16,
        marginBottom: 18,
    },
    errorBannerText: { fontSize: 14, color: '#555555' },

    // Modals (Figma: card 345 wide, 1px #818080, radius 10; gradient button 265 x 40)
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.35)',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 30,
    },
    modalCard: {
        width: '100%',
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#818080',
        borderRadius: 10,
        paddingHorizontal: 17,
    },
    rejectCard: { paddingTop: 20, paddingBottom: 26 },
    acceptedCard: { paddingTop: 45, paddingBottom: 33 },
    modalClose: { position: 'absolute', top: 14, right: 16, width: 15, height: 15, zIndex: 2 },
    closeLine: { position: 'absolute', top: 7, left: -1, width: 17, height: 1.6, backgroundColor: '#000000' },
    closeLineA: { transform: [{ rotate: '45deg' }] },
    closeLineB: { transform: [{ rotate: '-45deg' }] },
    modalTitle: { fontSize: 15, lineHeight: 25, fontWeight: '700', color: '#414141', paddingLeft: 0 },
    modalSubtitle: { fontSize: 12, lineHeight: 20, color: '#5B5959' },
    reasonInput: {
        height: 80,
        borderWidth: 1,
        borderColor: '#B1A8A8',
        borderRadius: 6,
        backgroundColor: '#FFFDFD',
        paddingHorizontal: 14,
        paddingVertical: 12,
        marginTop: 18,
        marginBottom: 43,
        fontSize: 13,
        lineHeight: 22,
        color: '#292727',
        textAlignVertical: 'top',
    },
    acceptedTitle: { fontSize: 15, lineHeight: 25, fontWeight: '700', color: '#414141', textAlign: 'center' },
    acceptedBody: { fontSize: 15, lineHeight: 25, color: '#5B5959', textAlign: 'center', marginTop: 6, marginBottom: 24, paddingHorizontal: 14 },
    // Figma gradient button: the LinearGradient fills it, the label sits on top.
    gradientButton: {
        minHeight: 47,
        alignSelf: 'center',
        width: '84%',
        borderWidth: 1,
        borderColor: '#B1A8A8',
        borderRadius: 10,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
    },
    gradientButtonText: { fontSize: 14, lineHeight: 23, fontWeight: '700', color: '#FFFFFF' },
});

export default Jobs;