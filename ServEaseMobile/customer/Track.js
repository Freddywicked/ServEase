import React, { useState, useCallback, useRef } from 'react';
import { View, Image, Text, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, RefreshControl, Alert, Modal, KeyboardAvoidingView, Platform, StyleSheet, AppState } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { ROUTES } from '../navigation/routes';
// The chat screens' own route names (same ones MessageCustomer.js navigates with).
import { ROUTES as MESSAGING_ROUTES } from '../constants/messaging';
import {
    getTrackedRequests,
    approveAdditionalPayment,
    deferAdditionalPayment,
    rejectAdditionalPayment,
    negotiateAdditionalPayment,
} from '../api/servicerequest_api';
import { formatDateTime } from '../utils/formatters';
import LinearGradient from 'react-native-linear-gradient';
// Shared "new" indicator state (also drives the Track icon on CustomerNavBar).
import { useTrackBadges, TAB_SOURCES, ACTION_CARD_TYPES } from '../utils/trackBadges';
import { CloseIcon, CheckIcon } from '../assets/icons';

const FONTS = { quicksand: 'Quicksand', roboto: 'Roboto' };

// Figma: the four tabs sit 5px apart. A notification count above this shows as "99+".
const TAB_GAP = 5;
const MAX_BADGE_COUNT = 99;

// Figma "My Requests - Active/On-going" card measurements (design values, not data).
const TIMELINE_DOT_SIZE = 26; // status circles
const TIMELINE_STEP_GAP = 11; // space between two circles (37px pitch)
const TIMELINE_LINE_COLOR = '#D9D9D9'; // the thin line joining the circles
const FOOTER_BUTTON_GAP = 15; // space between View and Proceed to Payment
const POLL_INTERVAL_MS = 15000; // same live-refresh interval as the web Track screen

// Steps of the additional-payment decline flow: Decline -> warning -> reason -> Send.
const REJECT_STEP = { WARNING: 'warning', REASON: 'reason' };

// Customer-facing tabs. `sources` are the properties of the tracking response whose cards belong
// to the tab, so the backend contract (sent / approved / ongoing / declined / done) is unchanged.
const STATUS_FILTERS = [
    { key: 'pending', label: 'Pending', sources: TAB_SOURCES.pending },
    { key: 'active', label: 'Active', sources: TAB_SOURCES.active },
    { key: 'completed', label: 'Completed', sources: TAB_SOURCES.completed },
    { key: 'closed', label: 'Closed', sources: TAB_SOURCES.closed },
];


// Sections inside the Active tab (labels only; the cards in each come from the backend).
const ACTIVE_SECTIONS = [
    { key: 'quotations', label: 'Quotations' },
    { key: 'ongoing', label: 'On-going' },
];

const isQuotationCard = (request) => ACTION_CARD_TYPES.includes(request.cardType);
const isOngoingCard = (request) => !ACTION_CARD_TYPES.includes(request.cardType);
const getTabRequests = (groups, tab) => tab.sources.flatMap((source) => groups?.[source] ?? []);
const findTab = (key) => STATUS_FILTERS.find((tab) => tab.key === key || tab.sources.includes(key));
const isPaidRequest = (request, tab) => request.isPaid ?? tab.key === 'completed';
const STATUS_TAG_BY_CARD_TYPE = { payment: 'In progress', timeline: 'In progress', completed: 'Completed' };
const STATUS_LABEL_OVERRIDES = { 'awaiting initial payment': 'Pay Initial Payment' };
const formatStatusLabel = (label) => {
    if (!label) return label;
    return STATUS_LABEL_OVERRIDES[String(label).trim().toLowerCase()] ?? label;
};
const getStatusTag = (request, isPaid) => {
    if (request.statusLabel) return formatStatusLabel(request.statusLabel);
    if (request.cardType === 'completed' && !isPaid) return 'In progress';
    return STATUS_TAG_BY_CARD_TYPE[request.cardType];
};
const isCompletedStep = (step) =>
    String(step.id ?? '').toLowerCase() === 'completed' || String(step.label ?? '').trim().toLowerCase() === 'completed';

const formatPeso = (amount) => `₱${Number(amount ?? 0).toFixed(2)}`;
const getNegotiationBadge = (request) => {
    if (request.negotiationLabel) return request.negotiationLabel;
    if (request.negotiationStatus === 'rejected') return 'Negotiation Declined';
    if (request.negotiationStatus === 'accepted') return 'Negotiation Approved';
    return null;
};

const isNegotiationAnswered = (request) =>
    request.negotiationStatus === 'accepted' || request.negotiationStatus === 'rejected';
const getClosedInfo = (request) => {
    const cancelled = String(request.closedAction ?? '').toLowerCase() === 'cancelled';
    const byCustomer = String(request.closedBy ?? '').toLowerCase() === 'customer';
    const provider = request.providerName || 'The service provider';
    let summary;
    if (byCustomer) {
        summary = cancelled ? 'You cancelled this request.' : `You declined the quotation from ${provider}.`;
    } else {
        summary = cancelled ? `${provider} cancelled this request.` : `${provider} declined this request.`;
    }
    return { label: request.statusLabel ?? (cancelled ? 'Cancelled' : 'Declined'), summary };
};

const formatPesoSpaced = (amount) => {
    const value = Number(amount ?? 0);
    return `₱ ${Number.isInteger(value) ? value : value.toFixed(2)}`;
};

const getLocationType = (request) => {
    const raw = String(request.serviceLocationType ?? request.locationType ?? request.serviceType ?? '').toLowerCase();
    if (raw.includes('home')) return 'home';
    if (raw.includes('shop')) return 'shop';
    return null;
};

const getTimeline = (request) => {
    const type = getLocationType(request);
    return (type && request.timelines?.[type]) || request.timeline || [];
};

const getSearchableText = (request) =>
    [request.requestNumber, request.providerName, request.description, request.probableCause, request.reason]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

const NotificationBadge = ({ count }) => {
    if (!count) return null;
    return (
        <View style={styles.tabBadge} pointerEvents="none">
            <Text style={styles.tabBadgeText}>{count > MAX_BADGE_COUNT ? `${MAX_BADGE_COUNT}+` : count}</Text>
        </View>
    );
};

const SectionTabs = ({ sections, selectedKey, onSelect }) => (
    <View style={styles.sectionTabRow}>
        {sections.map((section) => {
            const isSelected = section.key === selectedKey;
            return (
                <TouchableOpacity
                    key={section.key}
                    style={styles.sectionTab}
                    onPress={() => onSelect(section.key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={section.label}
                >
                    <View style={styles.sectionTabLabelWrap}>
                        <Text style={[styles.sectionTabText, isSelected && styles.sectionTabTextSelected]}>{section.label}</Text>
                    </View>
                    <View style={[styles.sectionTabBar, isSelected && styles.sectionTabBarSelected]} />
                </TouchableOpacity>
            );
        })}
    </View>
);

// Magnifier drawn with Views so this screen does not depend on an icon asset.
const SearchIcon = () => (
    <View style={styles.searchIcon}>
        <View style={styles.searchIconCircle} />
        <View style={styles.searchIconHandle} />
    </View>
);

// Blue-to-teal gradient button used by the modals (Figma: 150x40, 10px radius, grey outline).
const GradientButton = ({ label, onPress, disabled, loading, style }) => (
    <TouchableOpacity
        style={[styles.gradientButton, disabled && styles.actionButtonDisabled, style]}
        onPress={onPress}
        disabled={disabled}
        activeOpacity={0.85}
        accessibilityRole="button"
    >
        <LinearGradient colors={['#0057B8', '#00897B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.gradientButtonText}>{label}</Text>}
    </TouchableOpacity>
);

const Track = ({ navigation, route }) => {
    const [selectedStatus, setSelectedStatus] = useState(STATUS_FILTERS[0]);
    const [searchQuery, setSearchQuery] = useState('');
    const [groups, setGroups] = useState(null); // null until the first load finishes
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const trackingRequestRef = useRef(false);
    const [busyCardId, setBusyCardId] = useState(null);
    const [approvedPayment, setApprovedPayment] = useState(null);
    const [paymentChoiceInFlight, setPaymentChoiceInFlight] = useState(null);
    const [rejectTarget, setRejectTarget] = useState(null);
    const [rejectReason, setRejectReason] = useState('');
    const [rejectStep, setRejectStep] = useState(REJECT_STEP.WARNING);
    const [sectionChoice, setSectionChoice] = useState(null);
    const [negotiateTarget, setNegotiateTarget] = useState(null);
    const [negotiateMessage, setNegotiateMessage] = useState('');
    const [negotiateAmount, setNegotiateAmount] = useState('');
    const { counts: badgeCounts, sync: syncBadges, markTabSeen } = useTrackBadges();

    const loadTracking = useCallback(async ({ refresh = false, silent = false } = {}) => {
        if (trackingRequestRef.current) return;
        trackingRequestRef.current = true;
        if (!silent) {
            if (refresh) setIsRefreshing(true);
            else setIsLoading(true);
            setErrorMessage('');
        }
        try {
            const data = await getTrackedRequests();
            setGroups(data);
            syncBadges(data);
        } catch (error) {
            if (!silent) setErrorMessage(error.message);
        } finally {
            trackingRequestRef.current = false;
            if (!silent) {
                setIsLoading(false);
                setIsRefreshing(false);
            }
        }
    }, [syncBadges]);

    useFocusEffect(
        useCallback(() => {
            const tabKey = route?.params?.tab;
            const target = findTab(tabKey);
            const sectionKey = route?.params?.section ?? (tabKey === 'ongoing' ? 'ongoing' : null);
            if (target) {
                setSelectedStatus(target);
                if (sectionKey) setSectionChoice(sectionKey);
                navigation.setParams({ tab: undefined, section: undefined });
            }
            loadTracking();
        }, [loadTracking, navigation, route?.params?.tab, route?.params?.section]),
    );

    useFocusEffect(
        useCallback(() => {
            const timer = setInterval(() => {
                if (AppState.currentState === 'active' && !busyCardId) loadTracking({ silent: true });
            }, POLL_INTERVAL_MS);
            return () => clearInterval(timer);
        }, [busyCardId, loadTracking]),
    );

    const statusRequests = getTabRequests(groups, selectedStatus);
    const isActiveTab = selectedStatus.key === 'active';
    const quotationRequests = statusRequests.filter(isQuotationCard);
    const ongoingRequests = statusRequests.filter(isOngoingCard);
    const activeSection =
        sectionChoice ?? (quotationRequests.length > 0 || ongoingRequests.length === 0 ? 'quotations' : 'ongoing');
    const sectionRequests = isActiveTab
        ? activeSection === 'quotations'
            ? quotationRequests
            : ongoingRequests
        : statusRequests;
    const searchTerm = searchQuery.trim().toLowerCase();
    const visibleRequests = searchTerm
        ? sectionRequests.filter((request) => getSearchableText(request).includes(searchTerm))
        : sectionRequests;

    const handleSelectStatus = (status) => {
        setSelectedStatus(status);
        markTabSeen(status.key);
    };

    const handleRequestPress = (request) => {
        const isClosed = request.cardType === 'declined';
        navigation.navigate(ROUTES.REQUEST_DETAILS, {
            requestId: request.requestId,
            requestNumber: request.requestNumber,
            ...(isClosed ? {
                readOnly: true,
                closedBy: request.closedBy,
                closedAction: request.closedAction,
                closedStatusLabel: request.statusLabel,
                closedReason: request.reason,
                providerName: request.providerName,
            } : {}),
        });
    };

    const runAction = async (cardId, action, failureTitle, onSuccess) => {
        if (busyCardId) return;
        setBusyCardId(cardId);
        try {
            await action();
            if (onSuccess) onSuccess();
            await loadTracking({ refresh: true });
        } catch (error) {
            if (error.status === 409) {
                Alert.alert('This request was updated', 'The service provider changed it. Showing the latest details.');
                loadTracking({ refresh: true });
            } else {
                Alert.alert(failureTitle, error.message);
            }
        } finally {
            setBusyCardId(null);
        }
    };

    const asApprovedPayment = (request) => ({
        id: request.id,
        requestId: request.requestId,
        requestNumber: request.requestNumber,
        providerName: request.providerName,
        paymentRequestId: request.paymentRequestId,
        paymentStatus: request.paymentStatus,
        amount: request.paymentAmount,
    });

    const handleApprovePayment = (request) => setApprovedPayment(asApprovedPayment(request));

    const handleRejectPayment = (request) => {
        setRejectReason('');
        setRejectStep(REJECT_STEP.WARNING);
        setRejectTarget(request);
    };

    // The X / Android back button on either step cancels the whole flow.
    const handleCloseRejectModal = () => {
        if (busyCardId) return;
        setRejectTarget(null);
        setRejectReason('');
        setRejectStep(REJECT_STEP.WARNING);
    };

    // Warning modal "Confirm": the customer has seen the warning, so ask for the reason.
    const handleConfirmDeclineWarning = () => {
        setRejectStep(REJECT_STEP.REASON);
    };

    const handleConfirmRejectPayment = () => {
        const reason = rejectReason.trim();
        if (!reason) {
            Alert.alert('Reason needed', 'Please tell the service provider why you are rejecting this payment.');
            return;
        }
        const target = rejectTarget;
        runAction(
            target.id,
            () => rejectAdditionalPayment(target.requestId, target.paymentRequestId, { reason }),
            'Could not reject the payment',
            () => {
                setRejectTarget(null);
                setRejectReason('');
                setRejectStep(REJECT_STEP.WARNING);
            },
        );
    };

    const handleCloseApprovedPayment = () => {
        if (!busyCardId) setApprovedPayment(null);
    };

    const handlePayAdditionalLater = (payment) => {
        const target = payment || approvedPayment;
        if (!target || busyCardId) return;
        setPaymentChoiceInFlight('later');
        return runAction(
            target.id,
            () => deferAdditionalPayment(target.requestId, target.paymentRequestId),
            'Could not confirm Pay Later',
            () => setApprovedPayment(null),
        ).finally(() => setPaymentChoiceInFlight(null));
    };

    const handlePayAdditionalNow = (payment) => {
        const target = payment || approvedPayment;
        if (!target || busyCardId) return;
        setPaymentChoiceInFlight('now');
        return runAction(
            target.id,
            async () => {
                if (target.paymentStatus !== 'approved') {
                    await approveAdditionalPayment(target.requestId, target.paymentRequestId);
                }
            },
            'Could not confirm the payment',
            () => {
                setApprovedPayment(null);
                navigation.navigate(ROUTES.PAYMENT, {
                    requestId: target.requestId,
                    requestNumber: target.requestNumber,
                    providerName: target.providerName,
                    paymentStage: 'additional',
                    paymentRequestId: target.paymentRequestId,
                    amount: target.amount,
                });
            },
        ).finally(() => setPaymentChoiceInFlight(null));
    };

    // Negotiate opens the "Request a Price Negotiation" modal.
    const handleNegotiatePayment = (request) => {
        setNegotiateMessage('');
        setNegotiateAmount('');
        setNegotiateTarget(request);
    };

    const handleCloseNegotiateModal = () => {
        setNegotiateTarget(null);
        setNegotiateMessage('');
        setNegotiateAmount('');
    };

    const handleConfirmNegotiation = () => {
        const target = negotiateTarget;
        if (!target) return;
        const message = negotiateMessage.trim();
        const proposedAmount = Number(negotiateAmount);
        if (!negotiateAmount.trim() || !Number.isFinite(proposedAmount) || proposedAmount <= 0) {
            Alert.alert('Enter a valid amount', 'The suggested amount must be greater than zero.');
            return;
        }
        if (!message) {
            Alert.alert('Reason needed', 'Please state a reason for your suggested amount.');
            return;
        }
        runAction(
            target.id,
            () => negotiateAdditionalPayment(target.requestId, target.paymentRequestId, { proposedAmount, message }),
            'Could not send your negotiation',
            handleCloseNegotiateModal,
        );
    };

    const handleMessageProvider = (request) => {
        navigation.navigate(MESSAGING_ROUTES.CONVERSATION_CUSTOMER, {
            conversationId: request.requestId ?? request.requestNumber,
            contactName: request.providerName,
            jobTitle: request.category,
        });
    };

    const handleProceedToPayment = (request) => {
        const awaitingInitialPayment = request.initialPaymentPaid === false;
        navigation.navigate(ROUTES.PAYMENT, {
            requestId: request.requestId,
            requestNumber: request.requestNumber,
            providerName: request.providerName,
            paymentStage: awaitingInitialPayment ? 'initial' : 'final',
            amount: awaitingInitialPayment ? undefined : request.finalAmount,
        });
    };

    const isRequestPaid = (request) => isPaidRequest(request, selectedStatus);

    const renderTimeline = (timeline, isPaid = false) => {
        const steps = timeline || [];
        const isStepDone = (step) => !!step.done && (!isCompletedStep(step) || isPaid);
        const current = [...steps].reverse().find((step) => !!step.done);
        let note = null;
        if (current) {
            note = isCompletedStep(current) && !isPaid
                ? 'Payment Pending'
                : current.subtext || (current.timestamp ? formatDateTime(current.timestamp) : current.description);
        }
        return (
            <View>
                <View style={styles.stepRow}>
                    {steps.map((step, index) => (
                        <View key={step.id ?? `${step.label}-${index}`} style={styles.step}>
                            {index > 0 && <View style={[styles.stepLine, styles.stepLineLeft]} />}
                            {index < steps.length - 1 && <View style={[styles.stepLine, styles.stepLineRight]} />}
                            <View style={[styles.stepDot, isStepDone(step) && styles.stepDotDone]}>
                                <Text style={[styles.stepNumber, isStepDone(step) && styles.stepNumberDone]}>{index + 1}</Text>
                            </View>
                            <Text style={[styles.stepLabel, step === current && styles.stepLabelCurrent]}>{step.label}</Text>
                        </View>
                    ))}
                </View>
                {!!note && <Text style={styles.stepNote}>{note}</Text>}
            </View>
        );
    };

    const renderDiagnosisCard = (request) => (
        <TouchableOpacity
            key={request.id}
            style={styles.requestCard}
            onPress={() => handleRequestPress(request)}
            activeOpacity={0.85}
        >
            <View style={styles.cardTopRow}>
                <Text style={styles.requestNumber}>Request #{request.requestNumber}</Text>
                <View style={styles.badgePending}>
                    <Text style={styles.badgePendingText} numberOfLines={1}>{formatStatusLabel(request.statusLabel) ?? selectedStatus.label}</Text>
                </View>
            </View>
            <Text style={styles.sentToLine}>
                sent to <Text style={styles.providerName}>{request.providerName}</Text>
            </Text>
            <View style={styles.headerRule} />

            {!!request.description && (
                <>
                    <Text style={styles.probableCauseLabel}>Your Concern</Text>
                    <Text style={styles.concernText}>{request.description}</Text>
                </>
            )}

            {request.probableCause ? (
                <>
                    <Text style={styles.probableCauseLabel}>Probable Cause</Text>
                    <Text style={styles.probableCauseText}>{request.probableCause}</Text>

                    {request.confidencePercent !== null && request.confidencePercent !== undefined && (
                        <Text style={styles.confidenceText}>
                            {Math.round(Math.min(100, Math.max(0, request.confidencePercent)))}% AI Confidence based on similar reported cases
                        </Text>
                    )}
                </>
            ) : (
                <Text style={styles.progressCaption}>Waiting for the service provider to respond.</Text>
            )}
        </TouchableOpacity>
    );

    const renderQuotationCard = (request) => {
        const total =
            request.total ??
            Number(request.laborCost ?? 0) + Number(request.partsCost ?? 0) + Number(request.serviceFee ?? 0);
        return (
            // Preview only — tapping opens RequestDetails, which is where the real
            // Approve/Decline actions (and the scheduling + payment modals) live.
            <TouchableOpacity
                key={request.id}
                style={styles.requestCard}
                onPress={() => handleRequestPress(request)}
                activeOpacity={0.85}
            >
                <View style={styles.cardTopRow}>
                    <Text style={styles.requestNumber}>Request #{request.requestNumber}</Text>
                    <View style={styles.badgeAction}>
                        <Text style={styles.badgeActionText}>Action needed</Text>
                    </View>
                </View>
                <Text style={styles.sentToLine}>{request.providerName} sent a quotation</Text>

                <View style={styles.lineItemRow}>
                    <Text style={styles.lineItemLabel}>Labor</Text>
                    <Text style={styles.lineItemAmount}>{formatPeso(request.laborCost)}</Text>
                </View>
                <View style={styles.lineItemRow}>
                    <Text style={styles.lineItemLabel}>Parts</Text>
                    <Text style={styles.lineItemAmount}>{formatPeso(request.partsCost)}</Text>
                </View>
                <View style={styles.lineItemRow}>
                    <Text style={styles.lineItemLabel}>Service Fee</Text>
                    <Text style={styles.lineItemAmount}>{formatPeso(request.serviceFee)}</Text>
                </View>
                <View style={styles.divider} />
                <View style={styles.lineItemRow}>
                    <Text style={styles.lineItemLabelBold}>Total</Text>
                    <Text style={styles.lineItemAmountBold}>{formatPeso(total)}</Text>
                </View>
                <Text style={styles.reviewLink}>Review quotation ›</Text>
            </TouchableOpacity>
        );
    };

    const renderCardHeader = (request, showNegotiationBadge = false) => {
        const negotiationBadge = showNegotiationBadge ? getNegotiationBadge(request) : null;
        return (
            <>
                <View style={[styles.cardTopRow, styles.cardTopRowSingleLine]}>
                    <Text style={[styles.requestNumber, negotiationBadge && styles.requestNumberCompact]}>Request #{request.requestNumber}</Text>
                    {negotiationBadge ? (
                        <View style={styles.badgeNegotiation}>
                            <Text style={styles.badgeNegotiationText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{negotiationBadge}</Text>
                        </View>
                    ) : (
                        <View style={styles.badgeBlue}>
                            <Text style={styles.badgeBlueText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{getStatusTag(request, isRequestPaid(request))}</Text>
                        </View>
                    )}
                </View>
                <Text style={styles.providerNameLine}>
                    {negotiationBadge ? `${request.providerName} sent a quotation` : request.providerName}
                </Text>
            </>
        );
    };

    // Shown once the customer chose "Pay Later": the amount waits on the final payment.
    const renderDeferredNote = (request) =>
        Number(request.deferredAdditionalAmount) > 0 ? (
            <Text style={styles.deferredNote}>
                {formatPeso(request.deferredAdditionalAmount)} additional payment will be added to your final payment.
            </Text>
        ) : null;

    const renderPaymentCard = (request) => {
        const isBusy = busyCardId !== null;
        const awaitingPayment = request.paymentStatus === 'approved';
        return (
            <View key={request.id} style={styles.requestCard}>
                {renderCardHeader(request, true)}

                <View style={styles.paymentNotice}>
                    <View style={styles.paymentNoticeTextWrap}>
                        <Text style={styles.paymentNoticeTitle}>
                            {awaitingPayment ? 'Additional payment approved' : 'Additional payment needed'}
                        </Text>
                        <Text style={styles.paymentNoticeReason}>{request.paymentReason}</Text>
                    </View>
                    <View style={styles.paymentNoticeAmountWrap}>
                        <Text style={styles.paymentNoticeAmount}>{formatPesoSpaced(request.paymentAmount)}</Text>
                        <Text style={styles.paymentNoticeCaption}>{awaitingPayment ? 'awaiting payment' : 'due for approval'}</Text>
                    </View>
                </View>
                {renderNegotiationNote(request)}

                <View style={styles.paymentActionRow}>
                    {awaitingPayment ? (
                        <>
                            <TouchableOpacity
                                style={[styles.paymentActionButton, styles.paymentActionApprove, isBusy && styles.actionButtonDisabled]}
                                disabled={isBusy}
                                onPress={() => handlePayAdditionalNow(asApprovedPayment(request))}
                            >
                                    <LinearGradient colors={['#0057B8', '#00897B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
                                <Text style={styles.paymentActionText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Pay Now</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.paymentActionButton, styles.paymentActionNegotiate, isBusy && styles.actionButtonDisabled]}
                                disabled={isBusy}
                                onPress={() => handlePayAdditionalLater(asApprovedPayment(request))}
                            >
                                <Text style={[styles.paymentActionText, styles.neutralText]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Pay Later</Text>
                            </TouchableOpacity>
                        </>
                    ) : (
                        <>
                            <TouchableOpacity
                                style={[styles.paymentActionButton, styles.paymentActionApprove, isBusy && styles.actionButtonDisabled]}
                                disabled={isBusy}
                                onPress={() => handleApprovePayment(request)}
                            >
                                    <LinearGradient colors={['#0057B8', '#00897B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
                                <Text style={styles.paymentActionText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Approve</Text>
                            </TouchableOpacity>
                            {request.canNegotiate !== false && !isNegotiationAnswered(request) && (
                                <TouchableOpacity
                                    style={[styles.paymentActionButton, styles.paymentActionNegotiate, isBusy && styles.actionButtonDisabled]}
                                    disabled={isBusy}
                                    onPress={() => handleNegotiatePayment(request)}
                                >
                                    <Text style={[styles.paymentActionText, styles.amberText]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Negotiate</Text>
                                </TouchableOpacity>
                            )}
                            <TouchableOpacity
                                style={[styles.paymentActionButton, styles.paymentActionDecline, isBusy && styles.actionButtonDisabled]}
                                disabled={isBusy}
                                onPress={() => handleRejectPayment(request)}
                            >
                                <Text style={[styles.paymentActionText, styles.dangerText]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Decline</Text>
                            </TouchableOpacity>
                        </>
                    )}
                </View>

                <View style={styles.cardDivider} />
                <TouchableOpacity onPress={() => handleMessageProvider(request)} style={styles.messageButton}>
                    <Text style={styles.messageButtonText}>Message {String(request.providerName || '').split(' ')[0]}</Text>
                </TouchableOpacity>
            </View>
        );
    };

    // "View" opens RepairDetails (the expanded tracking with the provider's notes and media).
    const handleViewRepairDetails = (request) =>
        navigation.navigate(ROUTES.REPAIR_DETAILS, {
            requestId: request.requestId ?? request.requestNumber,
            requestNumber: request.requestNumber,
        });

    const renderViewButton = (request) => (
        <TouchableOpacity style={styles.viewButton} onPress={() => handleViewRepairDetails(request)} activeOpacity={0.85} accessibilityRole="button">
            <LinearGradient colors={['#0057B8', '#00897B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
            <Text style={styles.viewButtonText}>View</Text>
        </TouchableOpacity>
    );

    const renderMessageButton = (request) => (
        <TouchableOpacity style={styles.footerButton} onPress={() => handleMessageProvider(request)} accessibilityRole="button">
            <Text style={styles.footerButtonText}>Message</Text>
        </TouchableOpacity>
    );

    // View + Message share one row when there is no payment button.
    const renderViewMessageButtons = (request) => (
        <View style={styles.footerButtonRow}>
            {renderViewButton(request)}
            {renderMessageButton(request)}
        </View>
    );

    const renderViewPaymentMessageButtons = (request) => (
        <View>
            <View style={styles.footerButtonRow}>
                {renderViewButton(request)}
                <TouchableOpacity
                    style={[styles.footerButton, styles.footerButtonWide]}
                    onPress={() => handleProceedToPayment(request)}
                    accessibilityRole="button"
                >
                    <Text style={styles.footerButtonText}>Proceed to Payment</Text>
                </TouchableOpacity>
            </View>
            <View style={[styles.footerButtonRow, styles.footerSecondRow]}>{renderMessageButton(request)}</View>
        </View>
    );

    // Outcome of the customer's price negotiation on an additional payment.
    const renderNegotiationNote = (request) => {
        if (!request.negotiationStatus) return null;
        let text = null;
        if (request.negotiationStatus === 'requested') {
            text = request.proposedAmount !== null && request.proposedAmount !== undefined
                ? `You suggested ${formatPesoSpaced(request.proposedAmount)}. Waiting for the service provider to answer.`
                : 'Your negotiation was sent. Waiting for the service provider to answer.';
        }
        return text ? <Text style={styles.negotiationNote}>{text}</Text> : null;
    };

    const renderTimelineCard = (request) => (
        <View key={request.id} style={[styles.requestCard, styles.ongoingCard]}>
            {renderCardHeader(request)}
            {renderDeferredNote(request)}
            {renderTimeline(getTimeline(request), isRequestPaid(request))}

            <View style={styles.timelineDivider} />
            {request.initialPaymentPaid === false ? renderViewPaymentMessageButtons(request) : renderViewMessageButtons(request)}
        </View>
    );

    const renderDeclinedCard = (request) => {
        const closed = getClosedInfo(request);
        return (
            <View key={request.id} style={styles.requestCard}>
                <View style={styles.cardTopRow}>
                    <Text style={styles.requestNumber}>Request #{request.requestNumber}</Text>
                    <View style={styles.badgeDeclined}>
                        <Text style={styles.badgeDeclinedText} numberOfLines={1}>{closed.label}</Text>
                    </View>
                </View>
                <Text style={styles.sentToLine}>{closed.summary}</Text>
                {!!request.reason && (
                    <>
                        <Text style={styles.reasonLabel}>Reason</Text>
                        <Text style={styles.reasonText}>{request.reason}</Text>
                    </>
                )}
                <View style={styles.footerButtonRow}>
                    <TouchableOpacity
                        style={styles.viewButton}
                        onPress={() => handleRequestPress(request)}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel={`View details for request ${request.requestNumber}`}
                    >
                        <LinearGradient colors={['#0057B8', '#00897B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
                        <Text style={styles.viewButtonText}>View</Text>
                    </TouchableOpacity>
                </View>
            </View>
        );
    };

    const renderCompletedCard = (request) => {
        const isPaid = isRequestPaid(request);
        return (
            <View key={request.id} style={[styles.requestCard, styles.ongoingCard]}>
                {renderCardHeader(request)}
                {!isPaid && renderDeferredNote(request)}
                {renderTimeline(getTimeline(request), isPaid)}

                <View style={styles.timelineDivider} />
                {isPaid ? renderViewMessageButtons(request) : renderViewPaymentMessageButtons(request)}
            </View>
        );
    };

    const renderRequestCard = (request, section) => {
        switch (request.cardType) {
            case 'quotation':
                return renderQuotationCard(request);
            case 'payment':
                return renderPaymentCard(request);
            case 'timeline':
                return renderTimelineCard(request);
            case 'declined':
                return renderDeclinedCard(request);
            case 'completed':
                return renderCompletedCard(request);
            case 'diagnosis':
            default:
                return renderDiagnosisCard(request);
        }
    };

    const renderBody = () => {
        if (isLoading) {
            return <ActivityIndicator color="#0057B8" style={styles.loadingIndicator} />;
        }
        if (errorMessage) {
            return (
                <TouchableOpacity style={styles.emptyState} onPress={() => loadTracking()}>
                    <Text style={styles.emptyStateText}>{errorMessage} Tap to retry.</Text>
                </TouchableOpacity>
            );
        }
        if (visibleRequests.length === 0) {
            const emptyLabel = isActiveTab
                ? activeSection === 'quotations'
                    ? 'No quotations'
                    : 'No on-going repairs'
                : `No ${selectedStatus.label.toLowerCase()} requests`;
            return (
                <View style={styles.emptyState}>
                    <Text style={styles.emptyStateText}>{emptyLabel}</Text>
                </View>
            );
        }
        return visibleRequests.map((request) => renderRequestCard(request, isActiveTab ? activeSection : null));
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => loadTracking({ refresh: true })} />}
            >
                <Text style={styles.headerTitle}>My Requests</Text>

                <View style={styles.searchBox}>
                    <SearchIcon />
                    <TextInput
                        style={styles.searchInput}
                        placeholder="Search request details"
                        placeholderTextColor="#727272"
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        returnKeyType="search"
                    />
                </View>

                <View style={styles.statusTabRow}>
                    {STATUS_FILTERS.map((status, index) => {
                        const isSelected = status.key === selectedStatus.key;
                        const count = badgeCounts[status.key] ?? 0;
                        return (
                            <View key={status.key} style={[styles.statusTabWrap, index > 0 && styles.statusTabWrapSpaced]}>
                                <TouchableOpacity
                                    style={[styles.statusTab, isSelected && styles.statusTabSelected]}
                                    onPress={() => handleSelectStatus(status)}
                                    accessibilityRole="button"
                                    accessibilityState={{ selected: isSelected }}
                                    accessibilityLabel={count ? `${status.label}, ${count} need attention` : status.label}
                                >
                                    <Text style={[styles.statusTabText, isSelected && styles.statusTabTextSelected]}>
                                        {status.label}
                                    </Text>
                                </TouchableOpacity>
                                <NotificationBadge count={count} />
                            </View>
                        );
                    })}
                </View>

                {isActiveTab && (
                    <SectionTabs
                        sections={ACTIVE_SECTIONS}
                        selectedKey={activeSection}
                        onSelect={setSectionChoice}
                    />
                )}

                {renderBody()}
            </ScrollView>

            {}
            <Modal visible={!!approvedPayment} transparent animationType="fade" onRequestClose={handleCloseApprovedPayment}>
                <View style={styles.modalOverlay}>
                    <View style={[styles.modalCard, styles.modalCardApproved]}>
                        <TouchableOpacity style={styles.modalCloseButton} onPress={handleCloseApprovedPayment}>
                            <CloseIcon width={20} height={20} color="#5B6475" />
                        </TouchableOpacity>
                        <Text style={styles.modalTitleApproved}>Confirm Additional Payment</Text>
                        <GradientButton
                            label="Proceed to Payment"
                            onPress={() => handlePayAdditionalNow(approvedPayment)}
                            disabled={busyCardId !== null}
                            loading={paymentChoiceInFlight === 'now'}
                            style={styles.gradientButtonSpaced}
                        />
                        <GradientButton
                            label="Pay Later"
                            onPress={() => handlePayAdditionalLater(approvedPayment)}
                            disabled={busyCardId !== null}
                            loading={paymentChoiceInFlight === 'later'}
                        />
                    </View>
                </View>
            </Modal>

            {}
            <Modal visible={!!rejectTarget} transparent animationType="fade" onRequestClose={handleCloseRejectModal}>
                <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                    <View style={styles.modalCard}>
                        <TouchableOpacity style={styles.modalCloseButton} onPress={handleCloseRejectModal}>
                            <CloseIcon width={20} height={20} color="#5B6475" />
                        </TouchableOpacity>
                        {rejectStep === REJECT_STEP.WARNING ? (
                            <View style={styles.warningBody}>
                                <Text style={styles.warningTitle}>Warning!</Text>
                                <Text style={styles.warningMessage}>
                                    By declining the request, the additional parts and payment will not be added to your repair.
                                </Text>
                                <GradientButton
                                    label="Confirm"
                                    onPress={handleConfirmDeclineWarning}
                                    style={styles.gradientButtonWarning}
                                />
                            </View>
                        ) : (
                            <>
                                <Text style={styles.formModalTitle}>Reason for Rejection</Text>
                                <Text style={styles.formModalLabel}>State a proper reason for rejection.</Text>
                                <TextInput
                                    style={styles.formModalTextArea}
                                    value={rejectReason}
                                    onChangeText={setRejectReason}
                                    maxLength={500}
                                    placeholder="Enter your reason here."
                                    placeholderTextColor="#A8A3A3"
                                    multiline
                                    textAlignVertical="top"
                                />
                                <GradientButton
                                    label="Send"
                                    onPress={handleConfirmRejectPayment}
                                    disabled={!rejectReason.trim() || busyCardId !== null}
                                    loading={busyCardId !== null}
                                    style={styles.gradientButtonWide}
                                />
                            </>
                        )}
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {}
            <Modal visible={!!negotiateTarget} transparent animationType="fade" onRequestClose={handleCloseNegotiateModal}>
                <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                    <View style={styles.modalCard}>
                        <TouchableOpacity style={styles.modalCloseButton} onPress={handleCloseNegotiateModal}>
                            <CloseIcon width={20} height={20} color="#5B6475" />
                        </TouchableOpacity>
                        <Text style={styles.formModalTitle}>Request a Price Negotiation</Text>

                        <Text style={styles.formModalLabel}>Suggest Amount</Text>
                        <TextInput
                            style={styles.formModalAmountInput}
                            value={negotiateAmount}
                            onChangeText={(text) => setNegotiateAmount(text.replace(/[^0-9.]/g, ''))}
                            keyboardType="decimal-pad"
                            placeholder="0.00"
                            placeholderTextColor="#A8A3A3"
                        />

                        <Text style={styles.formModalLabel}>State a proper reason for price negotiation.</Text>
                        <TextInput
                            style={styles.formModalTextArea}
                            value={negotiateMessage}
                            onChangeText={setNegotiateMessage}
                            placeholder="Enter your reason here."
                            placeholderTextColor="#A8A3A3"
                            multiline
                            textAlignVertical="top"
                        />

                        <GradientButton
                            label="Send"
                            onPress={handleConfirmNegotiation}
                            disabled={busyCardId !== null}
                            loading={busyCardId !== null}
                        />
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </SafeAreaView>
    );
};

// Shared pill shape for every status badge (Figma: 21px tall, 20px radius, grey outline).
const badgeShape = {
    flexShrink: 0, // never squeezed beside the request number; drops under it instead
    minHeight: 21,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E3E8F2',
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
};
const badgeTextBase = {
    fontFamily: FONTS.quicksand,
    fontSize: 11,
    fontWeight: '500',
    lineHeight: 16,
    color: '#FFFFFF',
};

const styles = StyleSheet.create({
    stepNote: { fontSize: 12, textAlign: 'center', marginTop: 8, color: '#5B6475' },
    stepLabelCurrent: { fontWeight: '700', color: '#0A1F7A' },
    stepLabel: { fontSize: 11, textAlign: 'center', marginTop: 6, color: '#5B6475' },
    stepNumberDone: { color: '#FFFFFF' },
    stepNumber: { fontSize: 12, fontWeight: '700', color: '#5B6475' },
    stepDotDone: { borderColor: '#0A1F7A', backgroundColor: '#0A1F7A' },
    stepDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: '#C9D1E0', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
    stepLineRight: { right: 0 },
    stepLineLeft: { left: 0 },
    stepLine: { position: 'absolute', top: 12, width: '50%', height: 2, backgroundColor: '#D9DFEB' },
    step: { flex: 1, alignItems: 'center' },
    stepRow: { flexDirection: 'row', marginTop: 18 },
    neutralText: { color: '#0A1F7A' },
    dangerText: { color: '#B3261E' },
    amberText: { color: '#8A5300' },
    paymentActionLater: { borderWidth: 1.5, borderColor: '#C9D1E0', backgroundColor: '#FFFFFF' },
    reviewLink: { fontSize: 14, fontWeight: '600', color: '#0057B8', marginTop: 12 },
    badgeActionText: { fontSize: 12, fontWeight: '600', color: '#8A5300' },
    badgeAction: { minHeight: 24, borderRadius: 999, paddingHorizontal: 10, justifyContent: 'center', backgroundColor: '#FFF1D6' },
    safeArea: {
        flex: 1,
        backgroundColor: '#F5F7FB',
    },
    scrollContent: {
        paddingHorizontal: 29,
        paddingTop: 46, // Figma: title starts 108px down, below the 62px status bar the SafeAreaView already covers
        paddingBottom: 120, // clears the floating tab bar
    },
    headerTitle: {
        fontFamily: FONTS.roboto,
        fontSize: 24,
        fontWeight: '700',
        lineHeight: 28,
        color: '#0A1F7A',
        marginBottom: 21,
    },
    searchBox: {
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#9E9898',
        borderRadius: 10,
        paddingHorizontal: 14,
        marginBottom: 21,
    },
    searchIcon: {
        width: 18,
        height: 18,
    },
    searchIconCircle: {
        width: 13,
        height: 13,
        borderRadius: 7,
        borderWidth: 1.6,
        borderColor: '#9A9A9A',
    },
    searchIconHandle: {
        position: 'absolute',
        right: 0,
        bottom: 1.5,
        width: 6,
        height: 1.8,
        borderRadius: 1,
        backgroundColor: '#9A9A9A',
        transform: [{ rotate: '45deg' }],
    },
    searchInput: {
        flex: 1,
        marginLeft: 12,
        paddingVertical: 0,
        fontFamily: FONTS.quicksand,
        fontSize: 13,
        fontWeight: '500',
        color: '#0B1B4D',
    },
    statusTabRow: {
        flexDirection: 'row',
        marginBottom: 20,
    },
    statusTabWrap: {
        flex: 1, // four equal pills across the 346px row (Figma)
    },
    statusTabWrapSpaced: {
        marginLeft: TAB_GAP,
    },
    statusTab: {
        height: 29,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 20,
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    statusTabSelected: {
        backgroundColor: '#0A1F7A',
    },
    statusTabText: {
        fontFamily: FONTS.quicksand,
        fontSize: 10,
        fontWeight: '500',
        lineHeight: 17,
        color: '#0B1B4D',
        includeFontPadding: false,
    },
    statusTabTextSelected: {
        color: '#FFFFFF',
    },
    tabBadge: {
        position: 'absolute',
        top: -6,
        right: -2,
        minWidth: 14,
        height: 14,
        borderRadius: 7,
        paddingHorizontal: 3,
        backgroundColor: '#C62828',
        alignItems: 'center',
        justifyContent: 'center',
    },
    tabBadgeText: {
        fontSize: 9,
        fontWeight: '700',
        lineHeight: 11,
        color: '#FFFFFF',
        includeFontPadding: false,
    },
    requestCard: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#E6EAF2',
        borderRadius: 20,
        paddingHorizontal: 14,
        paddingTop: 9,
        paddingBottom: 14,
        marginBottom: 16,
    },
    cardTopRow: {
        flexDirection: 'row',
        flexWrap: 'wrap', // a long badge drops under the request number instead of overflowing
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    requestNumber: {
        marginRight: 8, // breathing room before the pill, so a long pill wraps instead of clipping
        fontSize: 15,
        fontWeight: '700',
        lineHeight: 25,
        color: '#0B1B4D',
    },
    // On-going / payment cards: keep the pill on the same row as the request number.
    cardTopRowSingleLine: {
        flexWrap: 'nowrap',
    },
    // Only on the "Negotiation Approved / Declined" card, whose pill is the longest.
    requestNumberCompact: {
        fontSize: 14,
    },
    sentToLine: {
        fontSize: 13,
        lineHeight: 17,
        color: '#0B1B4D',
        marginTop: 2,
        marginBottom: 8,
    },
    providerName: {
        fontWeight: '700',
        color: '#0B1B4D',
    },
    providerNameLine: {
        fontSize: 13,
        lineHeight: 22,
        color: '#5B6475',
        marginTop: -4, // Figma: the name tucks under the request number's 22px line box
        marginBottom: 2,
    },
    // Figma on-going card: 10px side padding (9 + the 1px border) and 15px below the last button.
    ongoingCard: {
        paddingHorizontal: 10,
        paddingBottom: 16,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: '#E6EAF2',
        backgroundColor: '#FFFFFF',
    },
    headerRule: {
        height: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.4)',
        marginBottom: 7,
    },
    probableCauseLabel: {
        fontSize: 13,
        lineHeight: 17,
        color: '#0B1B4D',
        marginBottom: 5,
    },
    probableCauseText: {
        fontSize: 15,
        fontWeight: '700',
        lineHeight: 20,
        color: '#0B1B4D',
        marginBottom: 6,
    },
    concernText: {
        fontSize: 14,
        lineHeight: 21,
        color: '#0B1B4D',
        marginBottom: 12,
    },
    confidenceText: {
        fontSize: 12,
        fontWeight: '500',
        lineHeight: 16,
        color: '#0B1B4D',
    },
    progressCaption: {
        fontSize: 13,
        color: '#999999',
    },
    badgeOrange: {
        ...badgeShape,
        backgroundColor: '#BB8157',
    },
    badgeOrangeText: {
        ...badgeTextBase,
    },
    badgePending: {
        ...badgeShape,
        backgroundColor: '#DAC855',
    },
    badgePendingText: {
        ...badgeTextBase,
    },
    badgeDeclined: {
        ...badgeShape,
        backgroundColor: '#DA5555',
    },
    badgeDeclinedText: {
        ...badgeTextBase,
    },
    badgeBlue: {
        ...badgeShape,
        flexShrink: 1, // may shrink (text auto-fits) rather than wrap under the number
        backgroundColor: '#577FBB',
        minHeight: 21,
        paddingHorizontal: 10,
        maxWidth: '100%',
    },
    badgeBlueText: {
        ...badgeTextBase,
        fontSize: 10,
        lineHeight: 15,
        includeFontPadding: false,
        flexShrink: 1,
    },
    // Figma: "Negotiation Declined" / "Negotiation Accepted" pill (#BB8157), same 18px height as the blue badge.
    badgeNegotiation: {
        ...badgeShape,
        flexShrink: 1, // may shrink (text auto-fits) rather than wrap under the number
        backgroundColor: '#BB8157',
        minHeight: 21,
        paddingHorizontal: 10,
        maxWidth: '100%',
    },
    badgeNegotiationText: {
        ...badgeTextBase,
        fontSize: 10,
        lineHeight: 15,
        includeFontPadding: false,
        flexShrink: 1,
    },
    divider: {
        height: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.4)',
        marginTop: 6,
        marginBottom: 6,
    },
    cardDivider: {
        height: 1,
        backgroundColor: '#E3E8F2',
        marginTop: 12,
        marginBottom: 12,
    },
    lineItemRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    lineItemLabel: { fontSize: 14, lineHeight: 26, color: '#5B6475' },
    lineItemAmount: { fontSize: 14, lineHeight: 26, color: '#0B1B4D' },
    lineItemLabelBold: { fontSize: 16, fontWeight: '700', color: '#0B1B4D' },
    lineItemAmountBold: { fontSize: 16, fontWeight: '700', color: '#0B1B4D' },
    scheduleDateTime: {
        fontSize: 16,
        fontWeight: '700',
        color: '#0B1B4D',
        textAlign: 'center',
        marginVertical: 12,
    },
    reasonLabel: {
        fontSize: 14,
        fontWeight: '700',
        color: '#0B1B4D',
        marginBottom: 2,
    },
    reasonText: {
        fontSize: 14,
        color: '#777777',
        marginBottom: 16,
    },
    actionRow: {
        flexDirection: 'row',
        marginTop: 5,
    },
    actionButton: {
        flex: 1,
        marginHorizontal: 5,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        backgroundColor: '#FFFFFF',
        borderRadius: 22,
        paddingVertical: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    actionButtonText: {
        fontSize: 15,
        color: '#0B1B4D',
        fontWeight: '700',
    },
    actionButtonAccept: {
        backgroundColor: '#167713',
        borderColor: '#167713',
    },
    actionButtonReject: {
        backgroundColor: '#C62828',
        borderColor: '#C62828',
    },
    actionButtonTextLight: {
        color: '#FFFFFF',
    },
    paymentNotice: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        backgroundColor: '#FFFED3',
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 8,
        marginBottom: 8,
    },
    paymentNoticeTextWrap: {
        flex: 1,
        marginRight: 10,
    },
    paymentNoticeTitle: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', color: '#8A5300' },
    paymentNoticeReason: {
        fontSize: 11,
        lineHeight: 15,
        color: '#0B1B4D',
    },
    paymentNoticeAmountWrap: {
        alignItems: 'flex-end',
        flexShrink: 0,
    },
    paymentNoticeAmount: { fontSize: 24, fontWeight: '700', color: '#0B1B4D' },
    paymentNoticeCaption: {
        fontSize: 10,
        lineHeight: 14,
        color: '#0B1B4D',
    },
    paymentActionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    paymentActionButton: { flex: 1, minWidth: 0, height: 46, marginHorizontal: 4, borderRadius: 14, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
    paymentActionApprove: { flex: 1.3 },
    paymentActionNegotiate: { borderWidth: 1.5, borderColor: '#EBC77A', backgroundColor: '#FFF8E6' },
    paymentActionDecline: { borderWidth: 1.5, borderColor: '#F0C4C0', backgroundColor: '#FFFFFF' },
    paymentActionText: { fontSize: 14, fontWeight: '600', color: '#FFFFFF' },
    messageButton: { minHeight: 44, alignSelf: 'center', justifyContent: 'center' },
    messageButtonText: { fontSize: 14, fontWeight: '600', color: '#0057B8' },
    footerButtonRow: { flexDirection: 'row', flexWrap: 'wrap' },
    footerSecondRow: {
        marginTop: 14, // Figma: Message sits 12px under the View / Proceed row
    },
    footerButton: { flex: 1, height: 46, borderRadius: 14, borderWidth: 1, borderColor: '#C9D1E0', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginHorizontal: 5 },
    footerButtonWide: { flex: 1.4 },
    // Figma gradient button (90 x 30): the LinearGradient fills it, the label sits on top.
    viewButton: { flex: 1, height: 46, borderRadius: 14, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginHorizontal: 5 },
    viewButtonText: {
        fontSize: 13,
        fontWeight: '700',
        lineHeight: 22,
        color: '#FFFFFF',
    },
    negotiationNote: {
        fontSize: 12,
        lineHeight: 20,
        color: '#5B6475',
        marginTop: 9,
    },
    footerButtonText: {
        fontSize: 13,
        fontWeight: '700',
        lineHeight: 22,
        color: '#0B1B4D',
    },
    sectionTabRow: {
        flexDirection: 'row',
        marginTop: -4,
        marginBottom: 18,
    },
    sectionTab: {
        flex: 1,
        alignItems: 'stretch',
    },
    sectionTabLabelWrap: {
        alignSelf: 'center',
        marginBottom: 3,
    },
    sectionTabText: {
        fontFamily: FONTS.quicksand,
        fontSize: 13,
        fontWeight: '500',
        lineHeight: 22,
        color: '#0B1B4D',
        includeFontPadding: false,
    },
    sectionTabTextSelected: {
        fontWeight: '700',
    },
    sectionTabBar: {
        height: 3,
        borderRadius: 10,
        backgroundColor: '#D9D9D9',
    },
    sectionTabBarSelected: {
        backgroundColor: '#18315B',
    },
    timelineWrap: {
        position: 'relative',
    },
    // Figma: 1px #D9D9D9 line running behind the circles, centre of the first to centre of the last.
    timelineConnector: {
        position: 'absolute',
        left: TIMELINE_DOT_SIZE / 2 - 0.5,
        top: TIMELINE_DOT_SIZE / 2,
        bottom: TIMELINE_DOT_SIZE / 2,
        width: 1,
        backgroundColor: TIMELINE_LINE_COLOR,
    },
    timelineRow: {
        flexDirection: 'row',
        minHeight: TIMELINE_DOT_SIZE,
    },
    timelineRowSpaced: {
        marginBottom: TIMELINE_STEP_GAP,
    },
    timelineDot: {
        width: TIMELINE_DOT_SIZE,
        height: TIMELINE_DOT_SIZE,
        borderRadius: TIMELINE_DOT_SIZE / 2,
        backgroundColor: '#5B6475', // grey until the provider updates the status
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 9,
    },
    timelineDotDone: {
        backgroundColor: '#577FBB',
    },
    timelineDotCompletedPending: {
        backgroundColor: '#0B1B4D', // "Completed" dot is darker grey until fully paid
    },
    timelineCheckIcon: {
        width: 10,
        height: 9,
        resizeMode: 'contain',
        tintColor: '#FFEFEF',
    },
    timelineTextWrap: {
        flex: 1,
    },
    timelineLabel: {
        fontSize: 13,
        fontWeight: '700',
        lineHeight: 22,
        color: '#0B1B4D',
    },
    timelineSubtext: {
        fontSize: 12,
        lineHeight: 19,
        color: '#5B6475',
        marginTop: -5, // Figma: the date sits right under the label
    },
    // Figma: 1px rgba(0,0,0,0.4) rule, 12px above and below.
    timelineDivider: {
        height: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.4)',
        marginTop: 14,
        marginBottom: 13,
    },
    emptyState: {
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 10,
        padding: 28,
        alignItems: 'center',
    },
    emptyStateText: {
        fontSize: 15,
        color: '#999999',
    },
    loadingIndicator: {
        marginTop: 23,
    },
    actionButtonDisabled: {
        opacity: 0.5,
    },
    deferredNote: {
        fontSize: 13,
        color: '#8A7A4A',
        backgroundColor: '#FCF3C8',
        borderRadius: 8,
        padding: 9,
        marginBottom: 14,
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
        justifyContent: 'center',
        paddingHorizontal: 32,
    },
    modalCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 24,
        padding: 23,
    },
    modalCloseButton: {
        alignSelf: 'flex-end',
        marginBottom: 7,
    },
    modalCloseIcon: {
        width: 16,
        height: 16,
        resizeMode: 'contain',
    },
    modalTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: '#0B1B4D',
        textAlign: 'center',
        marginBottom: 9,
    },
    modalSubtitle: {
        fontSize: 14,
        color: '#5B6475',
        textAlign: 'center',
        lineHeight: 20,
        marginBottom: 18,
    },
    modalSectionLabel: {
        fontSize: 15,
        fontWeight: '700',
        color: '#0B1B4D',
        marginBottom: 9,
    },
    // "Additional Payment Approved" modal (Figma: 13px bold title, two 150x40 gradient buttons 23px apart).
    modalCardApproved: {
        alignItems: 'center',
        paddingHorizontal: 23,
        paddingBottom: 32,
        borderRadius: 24,
    },
    modalTitleApproved: {
        fontSize: 15,
        fontWeight: '700',
        lineHeight: 25,
        color: '#0B1B4D',
        textAlign: 'center',
        marginBottom: 23,
    },
    gradientButton: {
        minHeight: 47,
        alignSelf: 'center',
        width: 150,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 22,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
    },
    gradientButtonWide: {
        width: '77%',
        alignSelf: 'center',
    },
    // Shared by the rejection and negotiation modals (Figma).
    formModalTitle: {
        fontSize: 15,
        fontWeight: '700',
        lineHeight: 25,
        color: '#0B1B4D',
        marginBottom: 7,
    },
    formModalLabel: {
        fontSize: 13,
        lineHeight: 22,
        color: '#5B6475',
        marginBottom: 7,
    },
    formModalAmountInput: {
        minHeight: 35,
        width: 100,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 10,
        backgroundColor: '#FFFDFD',
        paddingHorizontal: 12,
        paddingVertical: 0,
        fontSize: 13,
        color: '#0B1B4D',
        marginBottom: 16,
    },
    formModalTextArea: {
        minHeight: 80,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 10,
        backgroundColor: '#FFFDFD',
        padding: 12,
        fontSize: 13,
        color: '#0B1B4D',
        marginBottom: 21,
    },
    gradientButtonSpaced: {
        marginBottom: 26,
    },
    // Decline "Warning!" step (Figma: 15px bold title, 11px centred message, 231x37 gradient Confirm button).
    warningBody: {
        alignItems: 'center',
        paddingHorizontal: 12,
        paddingBottom: 14,
    },
    warningTitle: {
        fontSize: 16,
        fontWeight: '700',
        lineHeight: 28,
        color: '#0B1B4D',
        textAlign: 'center',
        marginBottom: 7,
    },
    warningMessage: {
        fontSize: 13,
        lineHeight: 22,
        color: '#5B6475',
        textAlign: 'center',
        marginBottom: 32,
    },
    gradientButtonWarning: {
        width: '100%',
        maxWidth: 231,
        height: 37,
    },
    gradientButtonText: {
        fontSize: 14,
        fontWeight: '700',
        lineHeight: 23,
        color: '#FFFFFF',
    },
    modalPillButton: {
        alignSelf: 'center',
        minWidth: 160,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 22,
        paddingVertical: 12,
        paddingHorizontal: 28,
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
        marginBottom: 12,
    },
    modalPillButtonText: {
        fontSize: 15,
        fontWeight: '700',
        color: '#0B1B4D',
    },
    reasonInput: {
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 10,
        minHeight: 100,
        padding: 14,
        fontSize: 15,
        color: '#0B1B4D',
        marginBottom: 16,
    },
    negotiateTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: '#0B1B4D',
        marginBottom: 16,
    },
    negotiateLabel: {
        fontSize: 13,
        fontWeight: '700',
        color: '#0B1B4D',
        marginBottom: 7,
    },
    negotiateMessageInput: {
        minHeight: 110,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 10,
        backgroundColor: '#FFFDFD',
        padding: 12,
        fontSize: 14,
        color: '#0B1B4D',
        marginBottom: 16,
    },
    negotiateAmountInput: {
        minHeight: 42,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 10,
        backgroundColor: '#FFFDFD',
        paddingHorizontal: 12,
        paddingVertical: 0,
        fontSize: 14,
        color: '#0B1B4D',
        marginBottom: 21,
    },
    negotiateConfirmButton: {
        minHeight: 33,
        alignSelf: 'center',
        minWidth: 90,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 22,
        backgroundColor: '#FFFDFD',
        alignItems: 'center',
        justifyContent: 'center',
    },
    modalConfirmButton: {
        alignSelf: 'flex-end',
        minWidth: 90,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        borderRadius: 22,
        paddingVertical: 9,
        paddingHorizontal: 25,
        alignItems: 'center',
        backgroundColor: '#FFFFFF',
    },
});

export default Track;