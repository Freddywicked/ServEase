import React, { useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { getProviderHistoryDetails } from '../api/history_api';
import { normalizeHistoryDetails } from '../utils/historyHelpers';
import {
    BackHeader, PersonCard, AttachmentRow, TimelineSection, PaymentSection, ReviewSection,
    GradientButton, detailStyles as styles,
} from '../components/HistoryDetailParts';

// Route name from App.js (receipt of the final payment).
const RECEIPT_ROUTE = 'ReceiptView';

// Service provider side: one repair from "Request received" up to the customer's review.
// Opened from ServiceProviderHistory.js / the History container on ServiceProviderDashboard.js.
const ProviderHistoryDetails = ({ navigation, route }) => {
    const requestId = route?.params?.requestId ?? route?.params?.id;
    const [details, setDetails] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);

    const loadDetails = useCallback(async () => {
        try {
            const raw = await getProviderHistoryDetails(requestId);
            setDetails(normalizeHistoryDetails(raw, 'provider'));
            setLoadFailed(false);
        } catch (error) {
            setLoadFailed(true);
        } finally {
            setLoading(false);
        }
    }, [requestId]);

    useFocusEffect(
        useCallback(() => {
            loadDetails();
        }, [loadDetails]),
    );

    const handleBack = () => {
        if (navigation.canGoBack()) navigation.goBack();
        else navigation.navigate('ServiceProviderHistory');
    };

    const handleViewReceipt = () => navigation.navigate(RECEIPT_ROUTE, { requestId, receipt: details?.receipt, receiptOnly: true });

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

        return (
            <View>
                <Text style={styles.requestTitle}>Request #{details.id || requestId}</Text>

                <Text style={[styles.sectionLabel, styles.labelSpacing]}>Customer Information</Text>
                <PersonCard person={details.person} />

                <Text style={[styles.sectionLabel, styles.labelSpacing]}>Customer Concern</Text>
                {!!details.concern && <Text style={styles.concernText}>{details.concern}</Text>}
                <AttachmentRow attachments={details.attachments} />

                <TimelineSection steps={details.timeline} />
                <PaymentSection title="Earnings" rows={details.payments} />

                {/* Customer review: left blank until the customer submits a rating/review */}
                <ReviewSection review={details.review} />

                {!!details.receipt && (
                    <GradientButton label="View Receipt" onPress={handleViewReceipt} style={styles.buttonFull} />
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

export default ProviderHistoryDetails;