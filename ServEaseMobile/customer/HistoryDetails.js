import React, { useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { getCustomerHistoryDetails } from '../api/history_api';
import { normalizeHistoryDetails } from '../utils/historyHelpers';
import {
    BackHeader, PersonCard, AttachmentRow, TimelineSection, PaymentSection,
    GradientButton, GoldButton, detailStyles as styles,
} from '../components/HistoryDetailParts';

// Route names from App.js.
const RECEIPT_ROUTE = 'ReceiptView';
const RATE_REVIEW_ROUTE = 'Ratings';

// Customer side: everything that happened to one service request, from "Request received"
// to the last payment. Opened from History.js / the History container on CustomerDashboard.js.
const HistoryDetails = ({ navigation, route }) => {
    const requestId = route?.params?.requestId ?? route?.params?.id;
    const [details, setDetails] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);

    const loadDetails = useCallback(async () => {
        try {
            const raw = await getCustomerHistoryDetails(requestId);
            setDetails(normalizeHistoryDetails(raw, 'customer'));
            setLoadFailed(false);
        } catch (error) {
            setLoadFailed(true);
        } finally {
            setLoading(false);
        }
    }, [requestId]);

    // Reload on focus so the Rate and Review button disappears right after the customer reviews.
    useFocusEffect(
        useCallback(() => {
            loadDetails();
        }, [loadDetails]),
    );

    const handleBack = () => {
        if (navigation.canGoBack()) navigation.goBack();
        else navigation.navigate('History');
    };

    // Receipt of the final payment, straight from the backend (history response).
    const handleViewReceipt = () =>
        navigation.navigate(RECEIPT_ROUTE, { requestId, receipt: details?.receipt, receiptOnly: true });
    // Ratings.js reads requestId + requestNumber.
    const handleRateAndReview = () =>
        navigation.navigate(RATE_REVIEW_ROUTE, { requestId: details?.id || requestId, requestNumber: details?.id || requestId });

    const renderBody = () => {
        if (loading) return <ActivityIndicator color="#021E79" style={{ marginTop: 32 }} />;
        if (!details) {
            return (
                <TouchableOpacity onPress={loadDetails}>
                    <Text style={styles.centerMessage}>
                        {loadFailed ? "Couldn't load the details. Tap to retry." : 'No details available.'}
                    </Text>
                </TouchableOpacity>
            );
        }

        const hasReceipt = Boolean(details.receipt);
        return (
            <View>
                <Text style={styles.requestTitle}>Request #{details.id || requestId}</Text>

                <Text style={[styles.sectionLabel, styles.labelSpacing]}>Service Provider Information</Text>
                <PersonCard person={details.person} />

                <Text style={[styles.sectionLabel, styles.labelSpacing]}>Your Concern</Text>
                {!!details.concern && <Text style={styles.concernText}>{details.concern}</Text>}
                <AttachmentRow attachments={details.attachments} />

                <TimelineSection steps={details.timeline} />
                <PaymentSection title="Payment" rows={details.payments} />

                {(hasReceipt || details.canReview) && (
                    hasReceipt && details.canReview ? (
                        <View style={styles.buttonRow}>
                            <GradientButton label="View Receipt" onPress={handleViewReceipt} style={styles.buttonRowItem} />
                            <GoldButton label="Rate and Review" onPress={handleRateAndReview} style={styles.buttonRowItem} />
                        </View>
                    ) : hasReceipt ? (
                        <GradientButton label="View Receipt" onPress={handleViewReceipt} style={styles.buttonFull} />
                    ) : (
                        <GoldButton label="Rate and Review" onPress={handleRateAndReview} style={styles.buttonFull} />
                    )
                )}
            </View>
        );
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
                <BackHeader onBack={handleBack} title="History Details" />
                {renderBody()}
            </ScrollView>
        </SafeAreaView>
    );
};

export default HistoryDetails;