import React, { useState, useEffect } from 'react';
import { View, Image, Text, TextInput, TouchableOpacity, ScrollView, Modal, KeyboardAvoidingView, Platform, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { ROUTES } from '../navigation/routes';
import { getServiceRequest, respondToQuotation } from '../api/servicerequest_api';
import { AttachmentRow } from '../components/HistoryDetailParts';
import { ChevronLeftIcon, CloseIcon } from '../assets/icons';

const FONTS = { roboto: 'Roboto' };
const CLOSED_STATUSES = ['Declined', 'Rejected', 'Cancelled'];

const toAmount = (value) => Number(value ?? 0);
const formatAmount = (value) => toAmount(value).toFixed(2);
const formatPercent = (value) => (Number.isInteger(Number(value)) ? String(Number(value)) : Number(value).toFixed(2));

const getClosedAttachments = (request) => {
    const source = Array.isArray(request.attachments) && request.attachments.length
        ? request.attachments
        : (request.photoUrls || []).map((url) => ({ url, type: 'image' }));
    return source
        .filter((item) => item?.url)
        .map((item, index) => ({
            id: item.id || `${item.url}-${index}`,
            url: item.url,
            isVideo: String(item.type || item.mediaType || '').toLowerCase().startsWith('video'),
        }));
};

const DetailRow = ({ label, value }) => {
    if (!value) return null;
    return (
        <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>{label}</Text>
            <Text style={styles.detailValue}>{value}</Text>
        </View>
    );
};

const RequestSummaryContent = ({ detail }) => {
    const appointment = [detail.appointmentDate, detail.appointmentTime].filter(Boolean).join(' at ');
    const location = detail.serviceLocationType === 'home'
        ? 'Home-based'
        : detail.serviceLocationType === 'shop'
            ? 'Shop-based'
            : null;
    const confidence = detail.ai?.confidencePercent;

    return (
        <>
            <Text style={styles.sectionLabel}>Your Concern</Text>
            <Text style={styles.detailBody}>{detail.description || 'No description provided.'}</Text>
            <AttachmentRow attachments={detail.attachments} />

            <Text style={styles.sectionLabel}>Request Details</Text>
            <DetailRow label="Category" value={detail.category} />
            <DetailRow label="Appointment" value={appointment} />
            <DetailRow label="Service Location" value={location} />

            {detail.ai?.probableCause ? (
                <>
                    <Text style={styles.sectionLabel}>AI Diagnosis (Preliminary)</Text>
                    <Text style={styles.detailBody}>{detail.ai.probableCause}</Text>
                    {confidence !== null && confidence !== undefined ? (
                        <Text style={styles.confidenceText}>{Math.round(Number(confidence))}% AI Confidence based on similar reported cases</Text>
                    ) : null}
                    {(detail.ai.relatedChecks || []).length > 0 ? (
                        <>
                            <Text style={styles.possibleCausesLabel}>Possible causes:</Text>
                            {detail.ai.relatedChecks.map((cause) => <Text key={cause} style={styles.detailBody}>{cause}</Text>)}
                        </>
                    ) : null}
                </>
            ) : null}
        </>
    );
};

// Closed requests use this same route as quotation review, but never expose response actions.
const ClosedRequestContent = ({ detail }) => {
    const cancelled = detail.closedAction === 'cancelled' || detail.status === 'Cancelled';
    const byCustomer = detail.closedBy === 'customer';
    const provider = detail.providerName || 'The service provider';
    const summary = byCustomer
        ? cancelled
            ? 'You cancelled this request.'
            : `You declined the quotation from ${provider}.`
        : cancelled
            ? `${provider} cancelled this request.`
            : `${provider} declined this request.`;

    return (
        <>
            <View style={styles.closedTitleRow}>
                <Text style={styles.requestNumber}>Request #{detail.requestNumber}</Text>
                <View style={styles.closedBadge}>
                    <Text style={styles.closedBadgeText}>{detail.closedStatusLabel || (cancelled ? 'Cancelled' : 'Declined')}</Text>
                </View>
            </View>
            <Text style={styles.senderLine}>{summary}</Text>

            <Text style={styles.sectionLabel}>Service Provider</Text>
            <Text style={styles.detailBody}>{provider}</Text>
            <RequestSummaryContent detail={detail} />

            {detail.closedReason ? (
                <>
                    <Text style={styles.sectionLabel}>Reason for {cancelled ? 'Cancellation' : 'Decline'}</Text>
                    <Text style={styles.detailBody}>{detail.closedReason}</Text>
                </>
            ) : null}
        </>
    );
};

const RequestDetails = ({ navigation, route }) => {
    const requestId = route?.params?.requestId;

    const [detail, setDetail] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [acting, setActing] = useState(false);
    const [modalStep, setModalStep] = useState(null);
    const [rejectOpen, setRejectOpen] = useState(false);
    const [rejectReason, setRejectReason] = useState('');

    useEffect(() => {
        let cancelled = false;
        (async () => {
            if (!requestId) {
                setLoadError('Missing request id');
                setLoading(false);
                return;
            }
            try {
                const request = await getServiceRequest(requestId);
                if (cancelled) return;
                const recipients = request.providers || [];
                const quoted = recipients.find((p) => p.status === 'quoted' && p.quote);
                const declined = recipients.find((p) => p.status === 'declined');
                const isClosed = Boolean(route?.params?.readOnly) || CLOSED_STATUSES.includes(request.status);
                const quote = quoted?.quote;
                const lineItems = [
                    { label: 'Labor', amount: toAmount(quote?.labor) },
                    { label: 'Parts', amount: toAmount(quote?.parts) },
                    { label: 'Service Fee', amount: toAmount(quote?.serviceFee) },
                ];

                const total = quote?.total ?? lineItems.reduce((sum, item) => sum + item.amount, 0);
                const initialFeePercent = quote?.initialFeePercent ?? request.initialFeePercent ?? null;
                const initialAmount =
                    quote?.initialAmount ??
                    (initialFeePercent !== null ? Math.round(((toAmount(total) * Number(initialFeePercent)) / 100) * 100) / 100 : null);

                setDetail({
                    requestNumber: request.id || route?.params?.requestNumber,
                    providerName: quoted?.name || route?.params?.providerName || declined?.name || recipients[0]?.name || 'Service provider',
                    reason: quote?.notes || '',
                    lineItems,
                    total: toAmount(total),
                    initialFeePercent,
                    initialAmount,
                    hasOpenQuotation: Boolean(quoted),
                    isClosed,
                    status: request.status,
                    closedBy: route?.params?.closedBy || (request.status === 'Cancelled' ? 'customer' : 'provider'),
                    closedAction: route?.params?.closedAction || (request.status === 'Cancelled' ? 'cancelled' : 'declined'),
                    closedStatusLabel: route?.params?.closedStatusLabel || null,
                    closedReason: route?.params?.closedReason || '',
                    category: request.category,
                    description: request.description,
                    appointmentDate: request.appointmentDate,
                    appointmentTime: request.appointmentTime,
                    serviceLocationType: request.serviceLocationType,
                    ai: request.ai || null,
                    attachments: getClosedAttachments(request),
                });
            } catch (error) {
                if (!cancelled) setLoadError(error.message || 'Could not load the request.');
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [
        requestId,
        route?.params?.requestNumber,
        route?.params?.readOnly,
        route?.params?.providerName,
        route?.params?.closedBy,
        route?.params?.closedAction,
        route?.params?.closedStatusLabel,
        route?.params?.closedReason,
    ]);

    const handleClose = () => {
        navigation.goBack();
    };
    const handleApprove = async () => {
        if (acting) return;
        setActing(true);
        try {
            await respondToQuotation(requestId, { approve: true });
            setModalStep('approved');
        } catch (error) {
            Alert.alert('Could not approve', error.message);
        } finally {
            setActing(false);
        }
    };

    //Decline opens the "Reason for Rejection" modal, nothing is sent until Send.
    const handleDecline = () => {
        if (acting) return;
        setRejectReason('');
        setRejectOpen(true);
    };

    const handleCloseRejectModal = () => {
        if (acting) return;
        setRejectOpen(false);
        setRejectReason('');
    };

    //Declining the quotation notifies the provider (with the reason) and the request goes to the Closed tab.
    const handleSendRejection = async () => {
        const reason = rejectReason.trim();
        if (acting) return;
        if (!reason) {
            Alert.alert('Reason needed', 'Please state a reason for rejecting this quotation.');
            return;
        }
        setActing(true);
        try {
            await respondToQuotation(requestId, { approve: false, reason });
            setRejectOpen(false);
            navigation.goBack();
        } catch (error) {
            setActing(false);
            Alert.alert('Could not decline', error.message);
        }
    };

    const handleProceedToPayment = () => {
        setModalStep(null);
        navigation.navigate(ROUTES.PAYMENT, {
            requestId,
            requestNumber: detail?.requestNumber,
            providerName: detail?.providerName,
            paymentStage: 'initial',
            amount: detail?.initialAmount ?? undefined,
        });
    };

    const initialFeeSentence =
        detail?.initialFeePercent !== null && detail?.initialFeePercent !== undefined
            ? `the initial fee which is the ${formatPercent(detail.initialFeePercent)}% of the total service repair cost`
            : 'the initial fee of the total service repair cost';

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView contentContainerStyle={styles.scrollContent}>
                <TouchableOpacity style={styles.backButton} onPress={handleClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                    <ChevronLeftIcon width={24} height={24} color="#0A1F7A" />
                </TouchableOpacity>
                <Text style={styles.header}>{detail?.hasOpenQuotation && !detail?.isClosed ? 'Quotation' : 'My Requests'}</Text>

                {loading ? (
                    <ActivityIndicator color="#0057B8" style={styles.loadingIndicator} />
                ) : loadError ? (
                    <Text style={styles.reasonText}>{loadError}</Text>
                ) : detail?.isClosed ? (
                    <ClosedRequestContent detail={detail} />
                ) : !detail || !detail.hasOpenQuotation ? (
                    <>
                        <Text style={styles.requestNumber}>Request #{detail?.requestNumber || requestId}</Text>
                        <Text style={styles.senderLine}>Waiting for {detail?.providerName || 'the service provider'} to respond.</Text>
                        {detail ? <RequestSummaryContent detail={detail} /> : null}
                        <Text style={styles.reasonText}>There is no open quotation for this request yet.</Text>
                    </>
                ) : (
                    <>
                        <Text style={styles.requestNumber}>Request #{detail.requestNumber}</Text>
                        <View style={styles.providerRow}>
                            <View style={styles.avatar}>
                                <Text style={styles.avatarText}>{String(detail.providerName || '?').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</Text>
                            </View>
                            <View>
                                <Text style={styles.providerName}>{detail.providerName}</Text>
                                <Text style={styles.senderLine}>sent you a quotation</Text>
                            </View>
                        </View>

                        <View style={styles.lineItemsCard}>
                            {detail.lineItems.map((item) => (
                                <View key={item.label} style={styles.lineItemRow}>
                                    <Text style={styles.lineItemLabel}>{item.label}</Text>
                                    <Text style={styles.lineItemAmount}>₱{formatAmount(item.amount)}</Text>
                                </View>
                            ))}
                            <View style={styles.divider} />
                            <View style={styles.lineItemRow}>
                                <Text style={styles.totalLabel}>Total</Text>
                                <Text style={styles.totalAmount}>₱{formatAmount(detail.total)}</Text>
                            </View>
                        </View>

                        <View style={styles.noteBox}>
                            <Text style={styles.noteText}>
                                {detail.initialFeePercent !== null && detail.initialFeePercent !== undefined
                                    ? `If you approve, you pay a ${formatPercent(detail.initialFeePercent)}% initial fee (₱${formatAmount((Number(detail.total) * Number(detail.initialFeePercent)) / 100)}) of the total repair cost. The rest is paid after the repair.`
                                    : `If you approve, you are required to pay ${initialFeeSentence}.`}
                            </Text>
                        </View>
                        {!!detail.reason && <Text style={styles.reasonText}>{detail.reason}</Text>}
                        <RequestSummaryContent detail={detail} />
                    </>
                )}
            </ScrollView>

            {!loading && !loadError && detail && !detail.isClosed && detail.hasOpenQuotation ? (
                <View style={styles.footer}>
                    <TouchableOpacity style={[styles.approveButton, acting && styles.actionButtonDisabled]} onPress={handleApprove} disabled={acting}>
                        <LinearGradient colors={['#0057B8', '#00897B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
                        <Text style={styles.actionButtonText}>{acting ? 'Please wait…' : 'Approve quotation'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.declineButton, acting && styles.actionButtonDisabled]} onPress={handleDecline} disabled={acting}>
                        <Text style={styles.declineText}>Decline</Text>
                    </TouchableOpacity>
                </View>
            ) : null}

            {}
            <Modal visible={modalStep === 'approved'} transparent animationType="fade" onRequestClose={() => setModalStep(null)}>
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCardCompact}>
                        <TouchableOpacity style={styles.modalCloseButton} onPress={() => setModalStep(null)}>
                            <CloseIcon width={20} height={20} color="#5B6475" />
                        </TouchableOpacity>

                        <Text style={styles.modalTitle}>Service Request Approved</Text>
                        <Text style={styles.modalSubtitle}>You are required to pay {initialFeeSentence}.</Text>

                        <TouchableOpacity style={styles.gradientButton} onPress={handleProceedToPayment} activeOpacity={0.85} accessibilityRole="button">
                            <LinearGradient colors={['#0057B8', '#00897B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
                            <Text style={styles.gradientButtonText}>Proceed to Payment</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* Modal — reason for declining the quotation (Figma "Reason for Rejection"). */}
            <Modal visible={rejectOpen} transparent animationType="fade" onRequestClose={handleCloseRejectModal}>
                <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                    <View style={styles.modalCardReject}>
                        <TouchableOpacity style={styles.modalCloseButton} onPress={handleCloseRejectModal} disabled={acting}>
                            <CloseIcon width={20} height={20} color="#5B6475" />
                        </TouchableOpacity>

                        <Text style={styles.rejectTitle}>Reason for Rejection</Text>
                        <Text style={styles.rejectSubtitle}>State a proper reason for rejection.</Text>

                        <TextInput
                            style={styles.rejectInput}
                            value={rejectReason}
                            onChangeText={setRejectReason}
                            placeholder="Enter your reason here."
                            placeholderTextColor="#999999"
                            multiline
                            textAlignVertical="top"
                            editable={!acting}
                        />

                        <TouchableOpacity
                            style={[styles.gradientButton, styles.sendButton, (!rejectReason.trim() || acting) && styles.actionButtonDisabled]}
                            onPress={handleSendRejection}
                            disabled={!rejectReason.trim() || acting}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                        >
                            <LinearGradient colors={['#0057B8', '#00897B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
                            {acting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.gradientButtonText}>Send</Text>}
                        </TouchableOpacity>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    declineText: { fontSize: 15, fontWeight: '600', color: '#B3261E' },
    footer: { backgroundColor: '#FFFFFF', borderTopWidth: 1, borderColor: '#E6EAF2', paddingHorizontal: 20, paddingVertical: 14 },
    noteBox: { backgroundColor: '#EAF1FB', borderRadius: 16, padding: 14, marginTop: 14 },
    providerName: { fontSize: 15, fontWeight: '600', color: '#0B1B4D' },
    avatarText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
    avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#0057B8', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
    providerRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 14 },
    backButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#E3E8F2', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
    safeArea: {
        flex: 1,
        backgroundColor: '#F5F7FB',
    },
    scrollContent: {
        paddingHorizontal: 28,
        paddingTop: 14, // Figma: back arrow sits ~12px below the 62px status bar the SafeAreaView covers
        paddingBottom: 28,
        flexGrow: 1,
    },
    backIcon: {
        width: 22,
        height: 22,
        resizeMode: 'contain',
        marginBottom: 16,
    },
    header: { fontSize: 28, fontWeight: '700', color: '#0A1F7A', marginBottom: 6 },
    requestNumber: {
        fontSize: 16,
        fontWeight: '700',
        lineHeight: 27,
        color: '#0B1B4D',
        flexShrink: 1,
        marginRight: 10,
    },
    closedTitleRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    closedBadge: {
        minHeight: 24,
        minWidth: 76,
        paddingHorizontal: 12,
        paddingVertical: 3,
        borderRadius: 14,
        backgroundColor: '#DA5555',
        alignItems: 'center',
        justifyContent: 'center',
    },
    closedBadgeText: {
        fontSize: 12,
        lineHeight: 17,
        color: '#FFFFFF',
    },
    sectionLabel: {
        fontSize: 14,
        fontWeight: '700',
        lineHeight: 22,
        color: '#5B6475',
        marginTop: 20,
        marginBottom: 5,
    },
    detailBody: {
        fontSize: 13,
        lineHeight: 21,
        color: '#0B1B4D',
    },
    detailRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        paddingVertical: 4,
    },
    detailLabel: {
        flex: 1,
        fontSize: 13,
        lineHeight: 21,
        color: '#5B6475',
        marginRight: 12,
    },
    detailValue: {
        flex: 1.5,
        fontSize: 13,
        lineHeight: 21,
        color: '#0B1B4D',
        textAlign: 'right',
    },
    confidenceText: {
        fontSize: 12,
        lineHeight: 19,
        color: '#5B6475',
        marginTop: 4,
    },
    possibleCausesLabel: {
        fontSize: 13,
        lineHeight: 21,
        color: '#0B1B4D',
        marginTop: 10,
    },
    senderLine: {
        fontSize: 15,
        lineHeight: 25,
        color: '#5B6475',
        marginBottom: 14,
    },
    reasonText: {
        fontSize: 13,
        lineHeight: 22,
        color: '#5B6475',
        marginBottom: 16,
    },
    lineItemsCard: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E6EAF2', borderRadius: 20, padding: 16 },
    lineItemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
    lineItemLabel: { fontSize: 14, color: '#5B6475' },
    lineItemAmount: { fontSize: 14, color: '#0B1B4D' },
    totalLabel: { fontSize: 16, fontWeight: '700', color: '#0B1B4D' },
    totalAmount: { fontSize: 16, fontWeight: '700', color: '#0B1B4D' },
    divider: { height: 1, backgroundColor: '#E6EAF2', marginVertical: 6 },
    noteText: { fontSize: 14, lineHeight: 21, color: '#1A3A6B' },
    actionRow: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        marginRight: 12,
    },
    actionButton: {
        minHeight: 38,
        minWidth: 96,
        marginLeft: 6,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
    },
    approveButton: { height: 52, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
    declineButton: { height: 52, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#F0C4C0', marginTop: 10 },
    actionButtonDisabled: {
        opacity: 0.6,
    },
    actionButtonText: { fontSize: 16, fontWeight: '600', color: '#FFFFFF' },
    loadingIndicator: {
        marginTop: 28,
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(20, 24, 40, 0.55)',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 23,
    },
    modalCardCompact: {
        width: '100%',
        maxWidth: 340,
        backgroundColor: '#FFFFFF',
        borderRadius: 24,
        paddingHorizontal: 23,
        paddingTop: 18,
        paddingBottom: 28,
        alignItems: 'center',
    },
    modalCardReject: {
        width: '100%',
        maxWidth: 340,
        backgroundColor: '#FFFFFF',
        borderRadius: 24,
        paddingHorizontal: 23,
        paddingTop: 18,
        paddingBottom: 28,
    },
    modalCloseButton: {
        alignSelf: 'flex-end',
        marginBottom: 5,
    },
    modalCloseIcon: {
        width: 16,
        height: 16,
        resizeMode: 'contain',
    },
    modalTitle: {
        fontSize: 15,
        fontWeight: '700',
        lineHeight: 25,
        color: '#0B1B4D',
        textAlign: 'center',
        marginBottom: 7,
    },
    modalSubtitle: {
        fontSize: 13,
        color: '#5B6475',
        textAlign: 'center',
        lineHeight: 22,
        marginBottom: 23,
    },
    // Blue-to-teal gradient button (Figma: 150x40, 10px radius, grey outline, 12px bold white text).
    gradientButton: {
        minHeight: 47,
        width: 150,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 22,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
    },
    gradientButtonText: {
        fontSize: 14,
        fontWeight: '700',
        lineHeight: 23,
        color: '#FFFFFF',
    },
    // "Reason for Rejection" modal.
    rejectTitle: {
        fontSize: 15,
        fontWeight: '700',
        lineHeight: 25,
        color: '#0B1B4D',
    },
    rejectSubtitle: {
        fontSize: 13,
        lineHeight: 22,
        color: '#5B6475',
        marginBottom: 12,
    },
    rejectInput: {
        minHeight: 90,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 10,
        backgroundColor: '#FFFFFF',
        padding: 12,
        fontSize: 13,
        color: '#0B1B4D',
        marginBottom: 23,
    },
    sendButton: {
        width: '80%',
        alignSelf: 'center',
        borderRadius: 22,
    },
});

export default RequestDetails;