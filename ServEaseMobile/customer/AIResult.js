import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, ScrollView, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { ROUTES } from '../navigation/routes';
import ProgressBar from '../components/ProgressBar';
import ExitRequestModal, { useExitServiceRequest } from '../components/ExitRequestModal';
import { useServiceRequestDraftStore } from '../store/ServiceRequestDraftStore';
import { createServiceRequest } from '../api/servicerequest_api';
import { submitServiceRequestToProvider } from '../utils/submitServiceRequestToProvider';
import CloseIcon from '../assets/icon_close.svg';

const CURRENT_STEP = 2;

// Colors are defined locally so this screen stays self-contained.
const COLORS = {
    background: '#F5F7FB',
    card: '#FFFFFF',
    cardBorder: '#E6EAF2',
    border: '#E3E8F2',
    divider: '#EEF1F6',
    inputBorder: '#C9D1E0',
    text: '#0B1B4D',
    navy: '#0A1F7A',
    muted: '#5B6475',
    blue: '#0057B8',
    blueTint: '#EAF1FB',
    amberBg: '#FFF1D6',
    amberText: '#8A5300',
    warning: '#8A5300',
};
const GRADIENT = ['#0057B8', '#00897B'];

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
                    <Text style={styles.headerTitle} accessibilityRole="header">New Service Request</Text>
                    <TouchableOpacity
                        onPress={handleClose}
                        style={styles.closeButton}
                        disabled={isBusy}
                        accessibilityRole="button"
                        accessibilityLabel="Close"
                    >
                        <CloseIcon width={22} height={22} color={COLORS.navy} />
                    </TouchableOpacity>
                </View>

                <ProgressBar currentStep={CURRENT_STEP} />

                <Text style={styles.resultTitle}>Here's what we found</Text>
                <Text style={styles.resultSubtitle}>
                    This is a suggestion. You will always choose your own service provider if you'd rather not use it.
                </Text>

                <View style={styles.resultCard}>
                    <View style={styles.causeChip}>
                        <Text style={styles.causeChipText}>Probable cause</Text>
                    </View>
                    <Text style={styles.probableCauseText}>{diagnosis.probableCause}</Text>
                    <Text style={styles.confidenceText}>
                        {diagnosis.confidence}% AI Confidence based on similar reported cases
                    </Text>
                    {diagnosis.lowConfidence ? (
                        <Text style={styles.lowConfidenceNote}>
                            Low confidence — add more detail or a clearer photo for a sharper diagnosis.
                        </Text>
                    ) : null}
                    {(diagnosis.tags || []).length > 0 ? (
                        <View style={styles.tagRow}>
                            {(diagnosis.tags || []).map((tag) => (
                                <View key={tag} style={styles.tagPill}>
                                    <Text style={styles.tagText}>{tag}</Text>
                                </View>
                            ))}
                        </View>
                    ) : null}
                </View>

                <Text style={styles.sectionTitle}>Troubleshooting suggestions</Text>
                {(diagnosis.troubleshootingSteps || []).map((step, index) => (
                    <View key={step.title} style={styles.stepCard}>
                        <View style={styles.stepNumber}>
                            <Text style={styles.stepNumberText}>{index + 1}</Text>
                        </View>
                        <View style={styles.stepTextWrap}>
                            <Text style={styles.stepTitle}>{step.title}</Text>
                            <Text style={styles.stepDescription}>{step.description}</Text>
                        </View>
                    </View>
                ))}
            </ScrollView>

            <View style={styles.footer}>
                <Text style={styles.footerTitle}>Is the problem solved?</Text>
                <View style={styles.actionRow}>
                    <TouchableOpacity
                        style={styles.actionHalf}
                        onPress={handleProblemSolved}
                        disabled={isBusy}
                        accessibilityRole="button"
                    >
                        <View style={styles.outlineButton}>
                            {isSaving ? (
                                <ActivityIndicator color={COLORS.navy} />
                            ) : (
                                <Text style={styles.outlineButtonText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                                    Yes, solved
                                </Text>
                            )}
                        </View>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={styles.actionHalf}
                        onPress={handleSubmitOrFindProvider}
                        disabled={isBusy}
                        accessibilityRole="button"
                        accessibilityLabel={providerActionLabel}
                    >
                        <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.gradientButton}>
                            {isSubmitting ? (
                                <ActivityIndicator color="#FFFFFF" />
                            ) : (
                                <Text style={styles.gradientButtonText} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
                                    {providerActionLabel}
                                </Text>
                            )}
                        </LinearGradient>
                    </TouchableOpacity>
                </View>
            </View>
            <ExitRequestModal visible={isExitModalVisible} onYes={continueRequest} onNo={cancelRequest} />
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
    resultTitle: {
        fontSize: 17,
        fontWeight: '700',
        color: COLORS.navy,
        marginTop: 18,
        marginBottom: 6,
    },
    resultSubtitle: {
        fontSize: 14,
        color: COLORS.muted,
        lineHeight: 20,
        marginBottom: 14,
    },
    resultCard: {
        backgroundColor: COLORS.card,
        borderWidth: 1,
        borderColor: COLORS.cardBorder,
        borderRadius: 20,
        padding: 16,
        marginBottom: 8,
        shadowColor: COLORS.navy,
        shadowOpacity: 0.05,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
        elevation: 1,
    },
    causeChip: {
        alignSelf: 'flex-start',
        backgroundColor: COLORS.amberBg,
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 4,
    },
    causeChipText: {
        fontSize: 12,
        fontWeight: '600',
        color: COLORS.amberText,
    },
    probableCauseText: {
        fontSize: 19,
        fontWeight: '700',
        color: COLORS.text,
        marginTop: 10,
        marginBottom: 10,
    },
    confidenceText: {
        fontSize: 13,
        fontWeight: '600',
        color: COLORS.muted,
        lineHeight: 18,
    },
    lowConfidenceNote: {
        fontSize: 13,
        lineHeight: 18,
        color: COLORS.warning,
        marginTop: 8,
    },
    tagRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginTop: 14,
    },
    tagPill: {
        backgroundColor: COLORS.blueTint,
        borderRadius: 999,
        paddingHorizontal: 12,
        paddingVertical: 6,
        marginRight: 8,
        marginBottom: 8,
    },
    tagText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#1A4FA3',
    },
    sectionTitle: {
        fontSize: 17,
        fontWeight: '700',
        color: COLORS.navy,
        marginTop: 18,
        marginBottom: 2,
    },
    stepCard: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        backgroundColor: COLORS.card,
        borderWidth: 1,
        borderColor: COLORS.cardBorder,
        borderRadius: 20,
        padding: 16,
        marginTop: 10,
    },
    stepNumber: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: COLORS.blueTint,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },
    stepNumberText: {
        fontSize: 15,
        fontWeight: '700',
        color: COLORS.blue,
    },
    stepTextWrap: {
        flex: 1,
    },
    stepTitle: {
        fontSize: 15,
        fontWeight: '600',
        color: COLORS.text,
    },
    stepDescription: {
        fontSize: 13,
        lineHeight: 18,
        color: COLORS.muted,
        marginTop: 2,
    },
    footer: {
        backgroundColor: COLORS.card,
        borderTopWidth: 1,
        borderTopColor: COLORS.cardBorder,
        paddingHorizontal: 20,
        paddingTop: 14,
        paddingBottom: 24,
    },
    footerTitle: {
        fontSize: 15,
        fontWeight: '700',
        color: COLORS.text,
        marginBottom: 10,
    },
    actionRow: {
        flexDirection: 'row',
    },
    actionHalf: {
        flex: 1,
        marginHorizontal: 5,
    },
    // Fixed height: both buttons are always the same size, and the longer label wraps to two lines.
    outlineButton: {
        height: 54,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: COLORS.inputBorder,
        backgroundColor: COLORS.card,
        paddingHorizontal: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    outlineButtonText: {
        fontSize: 14,
        color: COLORS.navy,
        fontWeight: '700',
        textAlign: 'center',
    },
    gradientButton: {
        height: 54,
        borderRadius: 16,
        paddingHorizontal: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    gradientButtonText: {
        fontSize: 14,
        color: '#FFFFFF',
        fontWeight: '700',
        textAlign: 'center',
    },
});

export default AIResult;