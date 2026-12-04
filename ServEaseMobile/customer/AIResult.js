import React, { useState, useEffect } from 'react';
import { View, Image, Text, TouchableOpacity, ScrollView, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { ROUTES } from '../navigation/routes';
import ProgressBar from '../components/ProgressBar';
import ExitRequestModal, { useExitServiceRequest } from '../components/ExitRequestModal';
import { useServiceRequestDraftStore } from '../store/ServiceRequestDraftStore';
import { createServiceRequest } from '../api/servicerequest_api';
import { submitServiceRequestToProvider } from '../utils/submitServiceRequestToProvider';

/* ============================================================================
 * AIResult (step 2 of 4 — shows the diagnosis)
 * ----------------------------------------------------------------------------
 * Displays draft.aiDiagnosis, which AIDiagnosis.js stored after calling the AI
 * endpoint. Two ways out:
 *
 * The confidence is shown as plain text ("82% AI Confidence based on similar reported
 * cases") — there is no confidence progress bar on this screen.
 *
 *   "Yes, solved"            -> POST /service-requests with resolvedByAi: true.
 *                               The backend stores it as 'resolved_self_ai' with no
 *                               provider, so AI-handled requests can be tracked. Then the
 *                               draft is cleared and the customer returns home.
 *   "Find Service Providers" -> RecommendServiceProvider when no provider was preselected.
 *   "Submit request to ..."  -> otherwise sends directly to the provider chosen on
 *                               ProviderDetails. Either path keeps the diagnosis in the draft
 *                               so it is saved on SERVICE_REQUEST.ai_diagnosis and visible to
 *                               the provider.
 *
 * The diagnosis is sent as an object — store it as jsonb in the single
 * SERVICE_REQUEST.ai_diagnosis column (or split it out later if providers need to query it).
 * ========================================================================== */

const CURRENT_STEP = 2;

const AIResult = ({ navigation }) => {
    const diagnosis = useServiceRequestDraftStore((state) => state.aiDiagnosis);
    const providerId = useServiceRequestDraftStore((state) => state.providerId);
    const providerName = useServiceRequestDraftStore((state) => state.providerName);
    const resetDraft = useServiceRequestDraftStore((state) => state.resetDraft);
    const { isExitModalVisible, requestExit, continueRequest, cancelRequest } = useExitServiceRequest(navigation);
    const [isSaving, setIsSaving] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const isBusy = isSaving || isSubmitting;

    useEffect(() => {
        // Landed here without a diagnosis (e.g. restored navigation state): nothing to show,
        // so continue to the provider step instead of rendering an empty screen.
        // Only while this screen is FOCUSED — it stays mounted under SubmitServiceRequest,
        // and without this guard the draft reset on Done/problem-solved made this effect
        // fire and steal the navigation back to RecommendServiceProvider.
        if (!diagnosis && navigation.isFocused()) {
            navigation.replace(providerId ? ROUTES.AI_DIAGNOSIS : ROUTES.RECOMMEND_SERVICE_PROVIDER);
        }
    }, [diagnosis, navigation, providerId]);

    // Do not leave while either submission path is waiting for the backend.
    const handleClose = () => {
        if (isBusy) return;
        requestExit();
    };

    const handleProblemSolved = async () => {
        if (isBusy) return;
        setIsSaving(true);
        try {
            await createServiceRequest(useServiceRequestDraftStore.getState(), { resolvedByAi: true });
            resetDraft();
            // reset (not navigate): land on the dashboard with a clean stack, so the
            // whole create-request flow is gone and Back can't return to it.
            navigation.reset({ index: 0, routes: [{ name: ROUTES.CUSTOMER_HOME }] });
        } catch (error) {
            setIsSaving(false);
            Alert.alert('Could not save your request', error.message);
        }
    };

    const handleSubmitOrFindProvider = async () => {
        if (isBusy) return;
        if (!providerId) {
            navigation.navigate(ROUTES.RECOMMEND_SERVICE_PROVIDER);
            return;
        }

        setIsSubmitting(true);
        try {
            await submitServiceRequestToProvider();
            navigation.replace(ROUTES.SUBMIT_SERVICE_REQUEST);
        } catch (error) {
            setIsSubmitting(false);
            Alert.alert('Could not send your request', error.message || 'Please try again.');
        }
    };

    const providerActionLabel = providerId
        ? `Submit request to ${providerName || 'selected service provider'}`
        : 'Find Service Providers';

    if (!diagnosis) {
        return null;
    }

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView contentContainerStyle={styles.scrollContent}>
                <View style={styles.headerRow}>
                    <Text style={styles.headerTitle}>Creating Service Request</Text>
                    <TouchableOpacity onPress={handleClose} style={styles.closeButton} disabled={isBusy}>
                        <Image source={require('../assets/icon_close.png')} style={styles.closeIcon} />
                    </TouchableOpacity>
                </View>

                <ProgressBar currentStep={CURRENT_STEP} />

                <Text style={styles.questionTitle}>
                    To enhance your service request details, we offer AI Diagnosis.
                </Text>
                <Text style={styles.questionSubtitle}>Let AI analyze your problem before booking.</Text>

                <View>
                    <Text style={styles.resultTitle}>Here's what we found</Text>
                    <Text style={styles.resultSubtitle}>
                        This is a suggestion — you'll always choose your own service provider if you'd rather not use it.
                    </Text>

                    <View style={styles.resultCard}>
                        <Text style={styles.cardLabel}>Probable Cause</Text>
                        <Text style={styles.probableCauseText}>{diagnosis.probableCause}</Text>
                        <Text style={styles.confidenceText}>
                            {diagnosis.confidence}% AI Confidence based on similar reported cases
                        </Text>
                        {diagnosis.lowConfidence ? (
                            <Text style={styles.lowConfidenceNote}>
                                Low confidence — add more detail or a clearer photo for a sharper diagnosis.
                            </Text>
                        ) : null}
                        <View style={styles.tagRow}>
                            {(diagnosis.tags || []).map((tag) => (
                                <View key={tag} style={styles.tagPill}>
                                    <Text style={styles.tagText}>{tag}</Text>
                                </View>
                            ))}
                        </View>
                    </View>

                    <Text style={styles.sectionLabel}>Troubleshooting Suggestions</Text>
                    {(diagnosis.troubleshootingSteps || []).map((step) => (
                        <View key={step.title} style={styles.stepCard}>
                            <Text style={styles.stepTitle}>{step.title}</Text>
                            <Text style={styles.stepDescription}>{step.description}</Text>
                        </View>
                    ))}

                    <Text style={styles.sectionLabel}>Is the problem solved?</Text>
                    <View style={styles.actionRow}>
                        <TouchableOpacity style={styles.actionButtonHalf} onPress={handleProblemSolved} disabled={isBusy}>
                            <LinearGradient colors={['#0255AF', '#04A5A5']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.actionButton}>
                                {isSaving ? (
                                    <ActivityIndicator color="#FFFFFF" />
                                ) : (
                                    <Text style={styles.actionButtonText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                                        Yes, solved
                                    </Text>
                                )}
                            </LinearGradient>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={styles.actionButtonHalf}
                            onPress={handleSubmitOrFindProvider}
                            disabled={isBusy}
                            accessibilityRole="button"
                            accessibilityLabel={providerActionLabel}
                        >
                            <LinearGradient colors={['#0255AF', '#04A5A5']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.actionButton}>
                                {isSubmitting ? (
                                    <ActivityIndicator color="#FFFFFF" />
                                ) : (
                                    <Text style={styles.actionButtonText} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
                                        {providerActionLabel}
                                    </Text>
                                )}
                            </LinearGradient>
                        </TouchableOpacity>
                    </View>
                </View>
            </ScrollView>
            <ExitRequestModal visible={isExitModalVisible} onYes={continueRequest} onNo={cancelRequest} />
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: '#FFFFFF',
    },
    scrollContent: {
        paddingHorizontal: 18,
        paddingTop: 18,
        paddingBottom: 24,
    },
    headerRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 27,
    },
    headerTitle: {
        fontSize: 20,
        fontWeight: '700',
        lineHeight: 23,
        color: '#021E79',
    },
    closeButton: {
        width: 25,
        height: 25,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#414141',
        borderRadius: 5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    closeIcon: {
        width: 11,
        height: 11,
        resizeMode: 'contain',
    },
    questionTitle: {
        fontSize: 16,
        fontWeight: '600',
        lineHeight: 19,
        color: '#292727',
        marginRight: 10,
        marginBottom: 11,
    },
    questionSubtitle: {
        fontSize: 14,
        lineHeight: 16,
        color: '#414141',
        marginLeft: 2,
        marginBottom: 24,
    },
    resultTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: '#111111',
        marginBottom: 6,
    },
    resultSubtitle: {
        fontSize: 12,
        color: '#666666',
        lineHeight: 17,
        marginBottom: 16,
    },
    resultCard: {
        borderWidth: 1,
        borderColor: '#E0E0E0',
        borderRadius: 12,
        padding: 16,
        marginBottom: 20,
    },
    cardLabel: {
        fontSize: 11,
        fontWeight: '600',
        color: '#888888',
        letterSpacing: 0.5,
        marginBottom: 4,
    },
    probableCauseText: {
        fontSize: 16,
        fontWeight: '700',
        color: '#111111',
        marginBottom: 12,
    },
    confidenceText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#333333',
        marginBottom: 12,
    },
    lowConfidenceNote: {
        fontSize: 11,
        color: '#B26A00',
        marginBottom: 12,
    },
    tagRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    tagPill: {
        borderWidth: 1,
        borderColor: '#DDDDDD',
        borderRadius: 16,
        paddingHorizontal: 12,
        paddingVertical: 6,
        marginRight: 8,
        marginBottom: 8,
    },
    tagText: {
        fontSize: 12,
        color: '#333333',
    },
    sectionLabel: {
        fontSize: 14,
        fontWeight: '700',
        color: '#111111',
        marginBottom: 10,
        marginTop: 4,
    },
    stepCard: {
        borderWidth: 1,
        borderColor: '#E0E0E0',
        borderRadius: 10,
        padding: 14,
        marginBottom: 10,
    },
    stepTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: '#111111',
        marginBottom: 4,
    },
    stepDescription: {
        fontSize: 12,
        color: '#666666',
    },
    actionRow: {
        flexDirection: 'row',
        marginTop: 4,
    },
    actionButtonHalf: {
        flex: 1,
        marginHorizontal: 4,
    },
    actionButton: {
        // Fixed height + single-line text: both buttons are always the same size.
        height: 48,
        borderRadius: 12,
        paddingHorizontal: 6,
        alignItems: 'center',
        justifyContent: 'center',
    },
    actionButtonText: {
        fontSize: 12,
        color: '#FFFFFF',
        fontWeight: '700',
        textAlign: 'center',
    },
});

export default AIResult;