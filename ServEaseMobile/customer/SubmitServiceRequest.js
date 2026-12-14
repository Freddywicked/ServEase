import React, { useCallback, useEffect } from 'react';
import { View, Text, TouchableOpacity, ScrollView, BackHandler, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { ROUTES } from '../navigation/routes';
import { useServiceRequestDraftStore } from '../store/ServiceRequestDraftStore';
import ProgressBar from '../components/ProgressBar';
import CloseIcon from '../assets/icon_close.svg';
import CheckIcon from '../assets/icon_check.svg';

const CURRENT_STEP = 4;

// Colors are defined locally so this screen stays self-contained.
const COLORS = {
    background: '#F5F7FB',
    card: '#FFFFFF',
    cardBorder: '#E6EAF2',
    border: '#E3E8F2',
    divider: '#EEF1F6',
    text: '#0B1B4D',
    navy: '#0A1F7A',
    muted: '#5B6475',
    blueTint: '#E6EFFD',
    blueText: '#1A4FA3',
};
const GRADIENT = ['#0057B8', '#00897B'];

const MONTH_ABBREVIATIONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SERVICE_TYPE_LABELS = { home: 'Home-based', shop: 'Shop-based' };

// 'YYYY-MM-DD' + 'HH:mm' -> "Dec 29, 2026 · 11:00 AM". Returns '' when the draft has no appointment.
const formatAppointment = (isoDate, time24) => {
    if (!isoDate) return '';
    const [year, month, day] = isoDate.split('-').map(Number);
    if (!year || !month || !day) return '';
    const datePart = `${MONTH_ABBREVIATIONS[month - 1]} ${day}, ${year}`;
    if (!time24) return datePart;
    const hour = Number(time24.split(':')[0]);
    if (Number.isNaN(hour)) return datePart;
    const timePart = `${hour % 12 === 0 ? 12 : hour % 12}:00 ${hour >= 12 ? 'PM' : 'AM'}`;
    return `${datePart} · ${timePart}`;
};

const SubmitServiceRequest = ({ navigation }) => {
    const providerName = useServiceRequestDraftStore((state) => state.providerName);
    const requestId = useServiceRequestDraftStore((state) => state.submittedRequestId);
    const referenceCode = useServiceRequestDraftStore((state) => state.submittedReferenceCode);
    const preferredDate = useServiceRequestDraftStore((state) => state.preferredDate);
    const preferredTime = useServiceRequestDraftStore((state) => state.preferredTime);
    const serviceLocationType = useServiceRequestDraftStore((state) => state.serviceLocationType);
    const resetDraft = useServiceRequestDraftStore((state) => state.resetDraft);

    const displayReference = referenceCode || (requestId ? String(requestId).slice(-8).toUpperCase() : '');
    const summaryRows = [
        { label: 'Appointment', value: formatAppointment(preferredDate, preferredTime) },
        { label: 'Service type', value: SERVICE_TYPE_LABELS[serviceLocationType] || '' },
    ].filter((row) => !!row.value);

    const handleDone = useCallback(() => {
        navigation.reset({ index: 0, routes: [{ name: ROUTES.CUSTOMER_HOME }] });
        resetDraft();
    }, [navigation, resetDraft]);

    // The request is already sent, so Android Back must not return into the create flow;
    // it behaves exactly like Done.
    useEffect(() => {
        const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
            handleDone();
            return true;
        });
        return () => subscription.remove();
    }, [handleDone]);

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView contentContainerStyle={styles.scrollContent}>
                <View style={styles.headerRow}>
                    <Text style={styles.headerTitle} accessibilityRole="header">New Service Request</Text>
                    <TouchableOpacity
                        onPress={handleDone}
                        style={styles.closeButton}
                        accessibilityRole="button"
                        accessibilityLabel="Close"
                    >
                        <CloseIcon width={22} height={22} color={COLORS.navy} />
                    </TouchableOpacity>
                </View>

                <ProgressBar currentStep={CURRENT_STEP} />

                <View style={styles.successSection}>
                    <View style={styles.successHalo}>
                        <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.successCircle}>
                            <CheckIcon width={54} height={54} color="#FFFFFF" />
                        </LinearGradient>
                    </View>

                    <Text style={styles.successTitle}>
                        {providerName ? `Sent to ${providerName}!` : 'Sent to the Service Provider!'}
                    </Text>
                    <Text style={styles.successDescription}>
                        This service provider will review your request and send a pre-repair quotation. You'll be
                        notified the moment it arrives.
                    </Text>
                    {!!displayReference && (
                        <View style={styles.referenceChip}>
                            <Text style={styles.referenceText}>Reference: {displayReference}</Text>
                        </View>
                    )}
                </View>

                {summaryRows.length > 0 && (
                    <View style={styles.summaryCard}>
                        {summaryRows.map((row, index) => (
                            <View
                                key={row.label}
                                style={[styles.summaryRow, index < summaryRows.length - 1 && styles.summaryRowDivider]}
                            >
                                <Text style={styles.summaryLabel}>{row.label}</Text>
                                <Text style={styles.summaryValue}>{row.value}</Text>
                            </View>
                        ))}
                    </View>
                )}
            </ScrollView>

            <View style={styles.footer}>
                <TouchableOpacity onPress={handleDone} accessibilityRole="button">
                    <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.doneButton}>
                        <Text style={styles.doneButtonText}>Done</Text>
                    </LinearGradient>
                </TouchableOpacity>
            </View>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: COLORS.background,
    },
    scrollContent: {
        paddingHorizontal: 20,
        paddingTop: 20,
        paddingBottom: 24,
    },
    headerRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 14,
    },
    headerTitle: {
        fontSize: 22,
        fontWeight: '700',
        color: COLORS.navy,
        letterSpacing: -0.2,
    },
    closeButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: COLORS.card,
        borderWidth: 1,
        borderColor: COLORS.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    successSection: {
        alignItems: 'center',
        marginTop: 36,
    },
    // Soft halo ring around the check circle.
    successHalo: {
        width: 132,
        height: 132,
        borderRadius: 66,
        backgroundColor: 'rgba(0, 137, 123, 0.12)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    successCircle: {
        width: 104,
        height: 104,
        borderRadius: 52,
        alignItems: 'center',
        justifyContent: 'center',
    },
    successTitle: {
        fontSize: 24,
        fontWeight: '700',
        color: COLORS.text,
        textAlign: 'center',
        marginTop: 28,
        marginBottom: 8,
    },
    successDescription: {
        fontSize: 15,
        lineHeight: 22,
        color: COLORS.muted,
        textAlign: 'center',
        paddingHorizontal: 8,
    },
    referenceChip: {
        backgroundColor: COLORS.blueTint,
        borderRadius: 999,
        paddingHorizontal: 12,
        paddingVertical: 5,
        marginTop: 14,
    },
    referenceText: {
        fontSize: 12,
        fontWeight: '600',
        color: COLORS.blueText,
    },
    summaryCard: {
        backgroundColor: COLORS.card,
        borderWidth: 1,
        borderColor: COLORS.cardBorder,
        borderRadius: 20,
        paddingHorizontal: 16,
        paddingVertical: 6,
        marginTop: 24,
    },
    summaryRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 12,
    },
    summaryRowDivider: {
        borderBottomWidth: 1,
        borderBottomColor: COLORS.divider,
    },
    summaryLabel: {
        fontSize: 14,
        color: COLORS.muted,
    },
    summaryValue: {
        flexShrink: 1,
        fontSize: 14,
        fontWeight: '700',
        color: COLORS.text,
        textAlign: 'right',
        marginLeft: 12,
    },
    footer: {
        backgroundColor: COLORS.card,
        borderTopWidth: 1,
        borderTopColor: COLORS.cardBorder,
        paddingHorizontal: 20,
        paddingTop: 14,
        paddingBottom: 24,
    },
    doneButton: {
        height: 54,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    doneButtonText: {
        fontSize: 16,
        color: '#FFFFFF',
        fontWeight: '600',
    },
});

export default SubmitServiceRequest;