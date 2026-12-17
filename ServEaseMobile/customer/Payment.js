import React, { useState, useEffect, useRef } from 'react';
import { View, Image, Text, TouchableOpacity, ScrollView, Modal, StyleSheet, Alert, Linking, Platform, PermissionsAndroid } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { captureRef } from 'react-native-view-shot';
import { CameraRoll } from '@react-native-camera-roll/camera-roll';
import { payForServiceRequest, getPaymentStatus, getPaymentDue } from '../api/servicerequest_api';
import { useAuth } from '../context/auth_context';
import { ChevronLeftIcon, CloseIcon } from '../assets/icons';

const POLL_INTERVAL_MS = 4000;
const POLL_TIMEOUT_MS = 3 * 60 * 1000;

const PAYMENT_METHODS = [
    { id: 'gcash', label: 'Gcash', icon: require('../assets/gcash_logo.png') },
    { id: 'qrph', label: 'QR PH', icon: require('../assets/qrph_logo.png') },
    { id: 'card', label: 'Debit/Credit', icon: require('../assets/cc_logo.png') },
    { id: 'cash', label: 'Cash', icon: null },
];

const UNAVAILABLE_METHODS_BY_STAGE = {
    initial: ['gcash', 'card', 'cash'],
    additional: ['gcash', 'card', 'cash'],
    final: ['gcash', 'card'],
};

export const isPaymentMethodUnavailable = (stage, methodId) =>
    (UNAVAILABLE_METHODS_BY_STAGE[stage] || UNAVAILABLE_METHODS_BY_STAGE.initial).includes(methodId);

// ServEase logo shown on the receipt header. Point this at your logo file.
const RECEIPT_LOGO = require('../assets/logo_servease.png');

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const METHOD_LABELS = { gcash: 'GCash', qrph: 'QRPh', card: 'Debit/Credit Card', cash: 'Cash' };

// Per payment stage: what the receipt calls it, the line item, and the modal subtitle.
const STAGE_COPY = {
    initial: {
        type: 'Initial Fee',
        lineItem: 'Initial repair payment',
        subtitle: 'Your initial payment has been processed.',
    },
    additional: {
        type: 'Additional payment fee',
        lineItem: 'Additional payment',
        subtitle: 'The payment for additional parts has been processed.',
    },
    final: {
        type: 'Final Fee',
        lineItem: 'Final repair payment',
        subtitle: 'Your final payment has been processed.',
    },
};

const formatReceiptDate = (value) => {
    const d = value ? new Date(value) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    const hours = d.getHours();
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${hours % 12 || 12}:${minutes} ${hours >= 12 ? 'PM' : 'AM'}`;
};

// ₱2,000 for whole amounts, ₱2,000.50 when there are centavos (matches the Figma).
const formatPeso = (value) => {
    const n = Number(value) || 0;
    return `₱${n.toLocaleString('en-PH', {
        minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
        maximumFractionDigits: 2,
    })}`;
};

const ReceiptRow = ({ label, value }) => (
    <Text style={styles.receiptMeta}>
        <Text style={styles.receiptMetaLabel}>{label}: </Text>
        {value}
    </Text>
);

// The receipt card shown inside the Payment Processed modal.
const ReceiptCard = ({ receipt }) => (
    <View style={styles.receiptCard}>
        <View style={styles.receiptHeader}>
            <Image source={RECEIPT_LOGO} style={styles.receiptLogo} resizeMode="contain" />
            <Text style={styles.receiptTitle}>PAYMENT RECEIPT</Text>
        </View>

        <View style={styles.receiptMetaBlock}>
            <ReceiptRow label="Receipt no." value={receipt.receiptNo || '—'} />
            <ReceiptRow label="Service Request" value={receipt.requestNumber ? `#${String(receipt.requestNumber).replace(/^#/, '')}` : '—'} />
            <ReceiptRow label="Date Paid" value={receipt.datePaid} />
            <ReceiptRow label="Payment Type" value={receipt.paymentType} />
        </View>

        <View style={styles.receiptDivider} />

        <View style={styles.partiesRow}>
            <View style={styles.partyCol}>
                <Text style={styles.partyName} numberOfLines={1}>{receipt.customerName || '—'}</Text>
                <Text style={styles.partyCaption}>Received from</Text>
            </View>
            <View style={styles.partyCol}>
                <Text style={styles.partyName} numberOfLines={1}>{receipt.providerName || '—'}</Text>
                <Text style={styles.partyCaption}>Sent to</Text>
            </View>
        </View>

        <View style={styles.receiptDivider} />

        <View style={styles.tableRow}>
            <Text style={[styles.tableHead, { flex: 1 }]}>Description</Text>
            <Text style={styles.tableHead}>Amount</Text>
        </View>
        <View style={styles.tableRow}>
            <Text style={[styles.tableCell, { flex: 1 }]}>{receipt.lineItem}</Text>
            <Text style={styles.tableCell}>{formatPeso(receipt.subtotal)}</Text>
        </View>
        {receipt.serviceFee > 0 ? (
            <View style={styles.tableRow}>
                <Text style={[styles.tableCell, { flex: 1 }]}>Service Fee</Text>
                <Text style={styles.tableCell}>{formatPeso(receipt.serviceFee)}</Text>
            </View>
        ) : null}

        <View style={[styles.receiptDivider, { marginTop: 8 }]} />

        <View style={styles.tableRow}>
            <Text style={[styles.totalText, { flex: 1 }]}>TOTAL</Text>
            <Text style={styles.totalText}>{formatPeso(receipt.total)}</Text>
        </View>

        <View style={styles.receiptFooter}>
            <ReceiptRow label="Payment Method" value={receipt.methodLabel} />
            {receipt.reference ? <ReceiptRow label="Payment Reference" value={receipt.reference} /> : null}
        </View>
    </View>
);

const Payment = ({ navigation, route }) => {
    const requestId = route?.params?.requestId;
    const requestNumber = route?.params?.requestNumber || requestId || '';
    const receiptOnly = Boolean(route?.params?.receiptOnly);
    const paymentStage = receiptOnly ? 'final' : route?.params?.paymentStage || 'initial';
    // Only for 'additional': which payment request is being paid.
    const paymentRequestId = route?.params?.paymentRequestId;
    const amount = route?.params?.amount ?? 0;
    // Receipt details.
    const { user } = useAuth();
    const customerName = route?.params?.customerName || user?.name;
    const providerName = route?.params?.providerName;
    const stageCopy = STAGE_COPY[paymentStage] || STAGE_COPY.initial;
    const [selectedMethod, setSelectedMethod] = useState(null);
    const [showProcessedModal, setShowProcessedModal] = useState(false);
    const [isPaying, setIsPaying] = useState(false);
    const [waitingForCheckout, setWaitingForCheckout] = useState(false);
    const pollTimerRef = useRef(null);
    // Data for the receipt shown in the Payment Processed modal.
    const [receipt, setReceipt] = useState(null);
    // The receipt view that gets captured as an image, and the saving state of the button.
    const receiptRef = useRef(null);
    const [isSavingReceipt, setIsSavingReceipt] = useState(false);
    const [dueAmount, setDueAmount] = useState(amount);

    useEffect(() => () => clearInterval(pollTimerRef.current), []);

    useEffect(() => {
        if (!requestId || receiptOnly) return undefined;
        let cancelled = false;
        getPaymentDue(requestId, { paymentRequestId })
            .then((data) => {
                if (cancelled) return;
                const serverAmount = data?.due?.[paymentStage];
                if (Number.isFinite(serverAmount) && serverAmount > 0) setDueAmount(serverAmount);
            })
            .catch(() => {
            });
        return () => {
            cancelled = true;
        };
    }, [requestId, paymentStage, paymentRequestId, receiptOnly]);

    const formattedAmount = `₱${Number(dueAmount).toLocaleString('en-PH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;

    const buildReceipt = (payment, methodId) => {
        const src = payment?.receipt ?? payment ?? {};
        const total = Number(src.total ?? src.amount ?? dueAmount) || 0;
        const serviceFee = Number(src.serviceFee ?? src.service_fee ?? route?.params?.serviceFee ?? 0) || 0;
        const fallbackReceiptNo = payment?.id
            ? `RCP-${String(payment.id).replace(/-/g, '').slice(0, 8).toUpperCase()}`
            : '';
        return {
            receiptNo: src.receiptNo ?? src.receipt_number ?? fallbackReceiptNo,
            requestNumber: src.requestNumber ?? src.request_number ?? requestNumber,
            datePaid: formatReceiptDate(src.paidAt ?? src.paid_at),
            paymentType: stageCopy.type,
            customerName: src.customerName ?? src.customer_name ?? customerName,
            providerName: src.providerName ?? src.provider_name ?? providerName,
            lineItem: stageCopy.lineItem,
            subtotal: Number(src.subtotal ?? total - serviceFee) || 0,
            serviceFee,
            total,
            methodLabel: METHOD_LABELS[src.method ?? methodId] || METHOD_LABELS[methodId] || '—',
            reference: src.reference ?? src.paymentReference ?? src.payment_reference ?? '',
        };
    };

    const openReceipt = (payment, methodId) => {
        setReceipt(buildReceipt(payment, methodId));
        setShowProcessedModal(true);
    };

    // Receipt-only mode: show the receipt the backend sent with the history details right away.
    const historyReceipt = route?.params?.receipt;
    useEffect(() => {
        if (receiptOnly && historyReceipt) openReceipt({ receipt: historyReceipt }, historyReceipt.method);
    }, [receiptOnly, historyReceipt]);
    const ensureSavePermission = async () => {
        if (Platform.OS !== 'android' || Platform.Version >= 29) return true;
        const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE);
        return result === PermissionsAndroid.RESULTS.GRANTED;
    };

    // Captures the receipt as a PNG and saves it to the phone's gallery.
    const handleDownloadReceipt = async () => {
        if (!receipt || isSavingReceipt) return;
        setIsSavingReceipt(true);
        try {
            if (!(await ensureSavePermission())) {
                Alert.alert('Permission needed', 'Allow ServEase to save photos so the receipt can be downloaded.');
                return;
            }
            const captured = await captureRef(receiptRef, { format: 'png', quality: 1, result: 'tmpfile' });
            const uri = captured.startsWith('file://') ? captured : `file://${captured}`;
            if (typeof CameraRoll.saveAsset === 'function') {
                await CameraRoll.saveAsset(uri, { type: 'photo' });
            } else {
                await CameraRoll.save(uri, { type: 'photo' });
            }
            Alert.alert('Receipt saved', 'The receipt image was saved to your gallery.');
        } catch (error) {
            console.warn('Save receipt failed:', error);
            Alert.alert('Could not save receipt', 'Please try again.');
        } finally {
            setIsSavingReceipt(false);
        }
    };

    const handleBack = () => {
        navigation.goBack();
    };

    const handleSelectMethod = (methodId) => {
        setSelectedMethod(methodId);
    };

    const startPolling = () => {
        const startedAt = Date.now();
        pollTimerRef.current = setInterval(async () => {
            try {
                const payment = await getPaymentStatus(requestId, { stage: paymentStage, paymentRequestId });
                if (payment?.status === 'paid') {
                    clearInterval(pollTimerRef.current);
                    setWaitingForCheckout(false);
                    setIsPaying(false);
                    openReceipt(payment, selectedMethod);
                } else if (payment?.status === 'failed' || Date.now() - startedAt > POLL_TIMEOUT_MS) {
                    clearInterval(pollTimerRef.current);
                    setWaitingForCheckout(false);
                    setIsPaying(false);
                    if (payment?.status === 'failed') {
                        Alert.alert('Payment failed', 'No charge went through. Please try again.');
                    }
                }
            } catch (error) {
            }
        }, POLL_INTERVAL_MS);
    };

    const handleContinue = async () => {
        if (!selectedMethod || isPaying) return;
        if (!requestId || !(dueAmount > 0)) {
            Alert.alert('Missing payment details', 'Go back to Track and open the request again.');
            return;
        }
        if (selectedMethod === 'cash') {
            if (paymentStage !== 'final') {
                navigation.goBack();
                return;
            }
            setIsPaying(true);
            try {
                const cashResult = await payForServiceRequest(requestId, { amount: dueAmount, method: 'cash', stage: 'final' });
                openReceipt(cashResult, 'cash');
            } catch (error) {
                Alert.alert('Could not complete the request', error.message);
            } finally {
                setIsPaying(false);
            }
            return;
        }
        setIsPaying(true);
        let openedCheckout = false;
        try {
            const result = await payForServiceRequest(requestId, { amount: dueAmount, method: selectedMethod, stage: paymentStage, paymentRequestId });
            if (result?.checkoutUrl) {
                openedCheckout = true;
                setWaitingForCheckout(true);
                startPolling();
                Linking.openURL(result.checkoutUrl);
            } else {
                openReceipt(result, selectedMethod);
            }
        } catch (error) {
            Alert.alert('Payment failed', error.message);
        } finally {
            if (!openedCheckout) setIsPaying(false);
        }
    };

    const isCashFinal = paymentStage === 'final' && selectedMethod === 'cash';

    const handleCloseProcessedModal = () => {
        setShowProcessedModal(false);
        if (receiptOnly) navigation.goBack();
    };
    const TRACK_TAB_BY_STAGE = { initial: 'ongoing', additional: 'ongoing', final: 'done' };
    const handlePrimaryCta = () => {
        setShowProcessedModal(false);
        if (receiptOnly) {
            navigation.goBack();
            return;
        }
        if (paymentStage === 'final') {
            navigation.navigate('Ratings', { requestId, requestNumber });
        } else {
            navigation.navigate('Track', { tab: TRACK_TAB_BY_STAGE[paymentStage] });
        }
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            {!receiptOnly && (
            <ScrollView contentContainerStyle={styles.scrollContent}>
                <TouchableOpacity style={styles.backButton} onPress={handleBack}>
                    <ChevronLeftIcon width={24} height={24} color="#0A1F7A" />
                </TouchableOpacity>

                <Text style={styles.header}>Payment</Text>
                <Text style={styles.amountCaption}>Amount to pay</Text>
                <Text style={styles.amountText}>{formattedAmount}</Text>
                <Text style={styles.amountCaption}>{stageCopy.type} · Request #{String(requestNumber).replace(/^#/, '')}</Text>

                <Text style={styles.sectionLabel}>Select payment method</Text>

                {PAYMENT_METHODS.map((method) => {
                    const isSelected = selectedMethod === method.id;
                    return (
                        <TouchableOpacity
                            key={method.id}
                            style={[styles.methodRow, isSelected && styles.methodRowSelected]}
                            onPress={() => handleSelectMethod(method.id)}
                            activeOpacity={0.7}
                            accessibilityRole="radio"
                            accessibilityState={{ checked: isSelected }}
                        >
                            <View style={styles.methodIconBox}>
                                {method.icon ? <Image source={method.icon} style={styles.methodIcon} resizeMode="contain" /> : null}
                            </View>
                            <Text style={styles.methodLabel}>{method.label}</Text>
                            <View style={[styles.radioOuter, isSelected && styles.radioOuterSelected]} />
                        </TouchableOpacity>
                    );
                })}

                {isPaymentMethodUnavailable(paymentStage, selectedMethod) ? (
                    <Text
                        accessibilityRole="alert"
                        accessibilityLiveRegion="polite"
                        style={styles.unavailableNotice}
                    >
                        This payment method is unavailable right now
                    </Text>
                ) : null}

            </ScrollView>
            )}
            {!receiptOnly && (
            <View style={styles.footer}>
                <TouchableOpacity
                    style={[styles.continueButton, (!selectedMethod || isPaying || waitingForCheckout) && { opacity: 0.6 }]}
                    onPress={handleContinue}
                    disabled={!selectedMethod || isPaying || waitingForCheckout}
                >
                    <LinearGradient colors={['#0057B8', '#00897B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
                    <Text style={styles.continueButtonText}>
                        {waitingForCheckout
                            ? 'Complete payment in your browser'
                            : isPaying
                              ? 'Processing…'
                              : selectedMethod === 'cash'
                                ? 'Continue'
                                : `Pay ${formattedAmount}`}
                    </Text>
                </TouchableOpacity>
            </View>
            )}

            <Modal visible={showProcessedModal} transparent animationType="fade" onRequestClose={handleCloseProcessedModal}>
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <View style={styles.modalHeaderRow}>
                            <Text style={styles.modalTitle}>{receiptOnly ? 'Payment Receipt' : isCashFinal ? 'Payment Completed' : 'Payment Processed'}</Text>
                            <TouchableOpacity onPress={handleCloseProcessedModal} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                                <CloseIcon width={20} height={20} color="#5B6475" />
                            </TouchableOpacity>
                        </View>

                        {!receiptOnly && (
                            <Text style={styles.modalSubtitle}>
                                {isCashFinal ? 'Payment completed.' : stageCopy.subtitle}
                            </Text>
                        )}

                        {receipt ? (
                            <ScrollView style={styles.receiptScroll} showsVerticalScrollIndicator={false}>
                                {}
                                <View ref={receiptRef} collapsable={false} style={styles.receiptCapture}>
                                    <ReceiptCard receipt={receipt} />
                                </View>
                            </ScrollView>
                        ) : null}

                        <View style={styles.modalButtonRow}>
                            <TouchableOpacity
                                style={[styles.downloadButton, isSavingReceipt && { opacity: 0.6 }]}
                                onPress={handleDownloadReceipt}
                                disabled={isSavingReceipt}
                                activeOpacity={0.85}
                            >
                                <Text style={styles.downloadButtonText}>{isSavingReceipt ? 'Saving…' : 'Download Receipt'}</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.primaryCtaButton} onPress={handlePrimaryCta} activeOpacity={0.85}>
                                <Text style={styles.primaryCtaText}>
                                    {paymentStage === 'final' && !receiptOnly ? 'Rate and Review' : 'Done'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    footer: { backgroundColor: '#FFFFFF', borderTopWidth: 1, borderColor: '#E6EAF2', paddingHorizontal: 20, paddingVertical: 14 },
    methodIconBox: { width: 46, height: 30, borderRadius: 8, backgroundColor: '#EEF1F6', alignItems: 'center', justifyContent: 'center', marginRight: 12 },
    methodRowSelected: { borderColor: '#0057B8', backgroundColor: '#EAF1FB' },
    amountCaption: { fontSize: 14, color: '#5B6475', textAlign: 'center' },
    header: { fontSize: 28, fontWeight: '700', color: '#0A1F7A', marginTop: 12, marginBottom: 18 },
    safeArea: {
        flex: 1,
        backgroundColor: '#F5F7FB',
    },
    scrollContent: {
        paddingHorizontal: 24,
        paddingTop: 16,
        paddingBottom: 24,
    },
    backButton: {
        alignSelf: 'flex-start',
        paddingVertical: 4,
        paddingHorizontal: 4,
        marginBottom: 20,
        width: 44,
        height: 44,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    backIcon: {
        width: 20,
        height: 20,
        resizeMode: 'contain',
    },
    amountText: { fontSize: 42, fontWeight: '800', color: '#0B1B4D', textAlign: 'center' },
    sectionLabel: { fontSize: 17, fontWeight: '700', color: '#0A1F7A', marginTop: 24, marginBottom: 10 },
    methodRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#CBD3E3', borderRadius: 16, padding: 14, marginBottom: 10 },
    radioOuter: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#8A93A6' },
    radioOuterSelected: { borderWidth: 6, borderColor: '#0057B8' },
    radioInner: {
        width: 9,
        height: 9,
        borderRadius: 4.5,
        backgroundColor: '#0057B8',
    },
    methodIcon: {
        width: 30,
        height: 20,
        marginRight: 10,
    },
    methodLabel: { flex: 1, fontSize: 15, fontWeight: '600', color: '#0B1B4D' },
    unavailableNotice: {
        color: '#B91C1C',
        fontSize: 13,
        lineHeight: 18,
    },
    continueButton: { height: 52, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
    continueButtonText: { fontSize: 16, fontWeight: '600', color: '#FFFFFF' },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
        justifyContent: 'center',
        paddingHorizontal: 20,
    },
    modalCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 24,
        padding: 18,
        maxHeight: '90%',
    },
    modalHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 4,
    },
    modalTitle: {
        fontSize: 15,
        fontWeight: '700',
        color: '#0B1B4D',
        flex: 1,
    },
    modalCloseIcon: {
        width: 16,
        height: 16,
        resizeMode: 'contain',
    },
    modalSubtitle: {
        fontSize: 12,
        color: '#5B6475',
        marginBottom: 14,
    },
    // White padding around the card so the saved image has a clean margin.
    receiptCapture: {
        backgroundColor: '#FFFFFF',
        padding: 12,
    },
    receiptScroll: {
        flexGrow: 0,
        flexShrink: 1,
    },
    modalButtonRow: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        alignItems: 'center',
        marginTop: 16,
    },
    downloadButton: {
        borderRadius: 22,
        paddingVertical: 10,
        paddingHorizontal: 18,
        backgroundColor: '#0057B8', // Figma uses a blue→teal gradient; swap for a LinearGradient if the project has one
        marginRight: 10,
    },
    downloadButtonText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    primaryCtaButton: {
        borderWidth: 1,
        borderColor: '#CFCFCF',
        borderRadius: 22,
        paddingVertical: 10,
        paddingHorizontal: 20,
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
    },
    primaryCtaText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#0B1B4D',
    },

    // ---- Receipt card ----
    receiptCard: {
        borderWidth: 3,
        borderColor: '#14295F',
        borderRadius: 10,
        backgroundColor: '#FFFFFF',
        paddingHorizontal: 14,
        paddingVertical: 14,
    },
    receiptHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 10,
    },
    receiptLogo: {
        width: 44,
        height: 44,
        marginRight: 14,
    },
    receiptTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: '#14295F',
        letterSpacing: 0.4,
    },
    receiptMetaBlock: {
        marginBottom: 10,
    },
    receiptMeta: {
        fontSize: 10.5,
        color: '#0B1B4D',
        lineHeight: 17,
    },
    receiptMetaLabel: {
        fontWeight: '700',
    },
    receiptDivider: {
        height: 1,
        backgroundColor: '#0B1B4D',
        marginVertical: 8,
    },
    partiesRow: {
        flexDirection: 'row',
        paddingVertical: 2,
    },
    partyCol: {
        flex: 1,
        alignItems: 'center',
    },
    partyName: {
        fontSize: 10.5,
        fontWeight: '700',
        color: '#0B1B4D',
    },
    partyCaption: {
        fontSize: 8.5,
        fontStyle: 'italic',
        color: '#444444',
        marginTop: 1,
    },
    tableRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 3,
    },
    tableHead: {
        fontSize: 10.5,
        fontWeight: '700',
        color: '#0B1B4D',
    },
    tableCell: {
        fontSize: 10.5,
        color: '#0B1B4D',
    },
    totalText: {
        fontSize: 10.5,
        fontWeight: '700',
        color: '#0B1B4D',
    },
    receiptFooter: {
        marginTop: 10,
    },
});

export default Payment;