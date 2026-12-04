import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Image, Text, TouchableOpacity, ScrollView, ActivityIndicator, Alert, StyleSheet, Animated, Easing } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { ROUTES } from '../navigation/routes';
import ProgressBar from '../components/ProgressBar';
import ExitRequestModal, { useExitServiceRequest } from '../components/ExitRequestModal';
import { useServiceRequestDraftStore } from '../store/ServiceRequestDraftStore';
import { diagnoseServiceRequest } from '../api/servicerequest_api';
import { submitServiceRequestToProvider } from '../utils/submitServiceRequestToProvider';

/* ============================================================================
 * AIDiagnosis (step 2 of 4 — choice, then runs the AI call)
 * ----------------------------------------------------------------------------
 * Three states on one screen, matching the Figma "Step 2" / "Step 2.1":
 *
 *   'choice'  -> initial state. The customer picks:
 *                  "Use AI Diagnosis" -> starts the AI call (-> 'loading').
 *                  Skip AI -> submits directly when a provider was selected on ProviderDetails;
 *                           otherwise opens RecommendServiceProvider. aiDiagnosis stays null.
 *   'loading' -> calls POST /service-requests/diagnose (AI language-model endpoint, so
 *                expect higher latency than plain CRUD — the API layer allows 30s).
 *                  success -> diagnosis saved to the draft (draft.aiDiagnosis), then
 *                             AIResult is shown. `replace` is used so Back from the
 *                             result goes to step 1, not to this loading screen.
 *                             A LOW-confidence result still goes to AIResult (shown with
 *                             a note) — it is a real answer, not a failure.
 *                  failure / timeout -> 'failed'
 *   'failed'  -> no dead end: the customer can retry, or skip straight to
 *                RecommendServiceProvider without a diagnosis.
 *
 * Opening this screen and running a diagnosis do not create a SERVICE_REQUEST row.
 * Skipping AI with a preselected provider is itself a submit action and creates that row.
 * ========================================================================== */

const CURRENT_STEP = 2;

const AIDiagnosis = ({ navigation }) => {
    const setDraft = useServiceRequestDraftStore((state) => state.setDraft);
    const providerId = useServiceRequestDraftStore((state) => state.providerId);
    const providerName = useServiceRequestDraftStore((state) => state.providerName);
    const { isExitModalVisible, requestExit, continueRequest, cancelRequest } = useExitServiceRequest(navigation);
    const [status, setStatus] = useState('choice'); // 'choice' | 'loading' | 'failed'
    const [failureMessage, setFailureMessage] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const spinValue = useRef(new Animated.Value(0)).current;
    const abortRef = useRef(null);

    // Cancel any in-flight AI call when the screen goes away (close button, navigating on, unmount).
    useEffect(() => () => {
        if (abortRef.current) abortRef.current.abort();
    }, []);

    useEffect(() => {
        if (status !== 'loading') {
            return undefined;
        }
        spinValue.setValue(0);
        const spinAnimation = Animated.loop(
            Animated.timing(spinValue, {
                toValue: 1,
                duration: 1000,
                easing: Easing.linear,
                useNativeDriver: true,
            })
        );
        spinAnimation.start();
        return () => spinAnimation.stop();
    }, [status, spinValue]);

    // The AI call is started ONLY from a button press (never from an effect), so opening this
    // screen — or a Fast Refresh / re-render — can never start a diagnosis by itself.
    const runDiagnosis = useCallback(async () => {
        if (abortRef.current) abortRef.current.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        setFailureMessage('');
        setStatus('loading');

        try {
            // getState() reads the latest draft without subscribing this screen to every change.
            const draft = useServiceRequestDraftStore.getState();
            const diagnosis = await diagnoseServiceRequest(draft, { signal: controller.signal });
            if (controller.signal.aborted) return;

            // A low-confidence diagnosis is still a diagnosis — show it (AIResult
            // displays a "low confidence" note) instead of dead-ending the customer
            // on an error screen. Only a missing/empty result counts as a failure.
            if (!diagnosis || !diagnosis.probableCause) {
                setDraft({ aiDiagnosis: null });
                setFailureMessage("We couldn't reach a confident diagnosis for this one.");
                setStatus('failed');
                return;
            }
            setDraft({ aiDiagnosis: diagnosis });
            navigation.replace(ROUTES.AI_RESULT);
        } catch (error) {
            if (controller.signal.aborted) return;
            setDraft({ aiDiagnosis: null });
            setFailureMessage(error.message);
            setStatus('failed');
        }
    }, [navigation, setDraft]);

    const spin = spinValue.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '360deg'],
    });

    // X button: ask "Do you still want to continue?" first. Cancelling (No) wipes the draft and
    // returns to the dashboard; leaving also unmounts this screen, which aborts any in-flight AI call.
    const handleClose = () => {
        if (!isSubmitting) requestExit();
    };

    // Starts a run (first time from the choice screen, or again after a failure).
    const handleUseAI = () => {
        if (!isSubmitting) runDiagnosis();
    };

    const skipButtonLabel = providerId
        ? `Skip AI and Submit request to ${providerName || 'selected service provider'}`
        : 'Skip AI and Find Service Providers';

    // A provider selected on ProviderDetails receives the request immediately. The original
    // recommendation flow remains unchanged for requests started from the customer dashboard.
    const handleSkipAI = async () => {
        if (isSubmitting) return;
        setDraft({ aiDiagnosis: null });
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

    // From the failed state: replace, so Back doesn't land on a dead error screen.
    const handleSkipToProviders = () => {
        if (providerId) return handleSkipAI();
        navigation.replace(ROUTES.RECOMMEND_SERVICE_PROVIDER);
        return undefined;
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView contentContainerStyle={styles.scrollContent}>
                <View style={styles.headerRow}>
                    <Text style={styles.headerTitle}>Creating Service Request</Text>
                    <TouchableOpacity onPress={handleClose} style={styles.closeButton} disabled={isSubmitting}>
                        <Image source={require('../assets/icon_close.png')} style={styles.closeIcon} />
                    </TouchableOpacity>
                </View>

                <ProgressBar currentStep={CURRENT_STEP} />

                <Text style={styles.questionTitle}>
                    To enhance your service request details, we offer AI Diagnosis.
                </Text>
                <Text style={styles.questionSubtitle}>Let AI analyze your problem before booking.</Text>

                {status === 'choice' ? (
                    <View style={styles.choiceSection}>
                        <TouchableOpacity onPress={handleUseAI} disabled={isSubmitting}>
                            <LinearGradient colors={['#0255AF', '#04A5A5']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.actionButton}>
                                <Text style={styles.actionButtonText}>Use AI Diagnosis</Text>
                            </LinearGradient>
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={handleSkipAI}
                            style={styles.skipButton}
                            disabled={isSubmitting}
                            accessibilityRole="button"
                            accessibilityLabel={skipButtonLabel}
                        >
                            <LinearGradient colors={['#0255AF', '#04A5A5']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.actionButton}>
                                {isSubmitting ? (
                                    <ActivityIndicator color="#FFFFFF" />
                                ) : (
                                    <Text style={styles.actionButtonTextSmall} numberOfLines={2} adjustsFontSizeToFit>
                                        {skipButtonLabel}
                                    </Text>
                                )}
                            </LinearGradient>
                        </TouchableOpacity>
                    </View>
                ) : status === 'loading' ? (
                    <View style={styles.loadingSection}>
                        <Animated.Image
                            source={require('../assets/icon_loading.png')}
                            style={[styles.loadingIcon, { transform: [{ rotate: spin }] }]}
                        />
                        <Text style={styles.loadingText}>
                            Reading your description and running AI diagnosis…
                        </Text>
                    </View>
                ) : (
                    <View style={styles.loadingSection}>
                        <Text style={styles.resultTitle}>AI diagnosis isn't available right now</Text>
                        <Text style={styles.loadingText}>{failureMessage}</Text>
                        <View style={[styles.actionRow, styles.failedActionRow]}>
                            <TouchableOpacity style={styles.actionButtonHalf} onPress={handleUseAI} disabled={isSubmitting}>
                                <LinearGradient colors={['#0255AF', '#04A5A5']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.actionButton}>
                                    <Text style={styles.actionButtonTextSmall}>Try again</Text>
                                </LinearGradient>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.actionButtonHalf} onPress={handleSkipToProviders} disabled={isSubmitting}>
                                <LinearGradient colors={['#0255AF', '#04A5A5']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.actionButton}>
                                    {isSubmitting ? (
                                        <ActivityIndicator color="#FFFFFF" />
                                    ) : (
                                        <Text style={styles.actionButtonTextSmall} numberOfLines={2} adjustsFontSizeToFit>
                                            {providerId ? `Submit request to ${providerName || 'selected service provider'}` : 'Find Service Providers'}
                                        </Text>
                                    )}
                                </LinearGradient>
                            </TouchableOpacity>
                        </View>
                    </View>
                )}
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
        marginBottom: 36,
    },
    choiceSection: {
        marginHorizontal: 11,
    },
    skipButton: {
        marginTop: 11,
    },
    loadingSection: {
        alignItems: 'center',
        paddingBottom: 30,
    },
    loadingIcon: {
        width: 48,
        height: 48,
        resizeMode: 'contain',
        marginBottom: 16,
    },
    loadingText: {
        fontSize: 13,
        color: '#666666',
        textAlign: 'center',
    },
    resultTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: '#111111',
        marginBottom: 6,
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
        height: 46,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: 'rgba(0, 0, 0, 0.3)',
        paddingHorizontal: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    actionButtonText: {
        fontFamily: 'Quicksand-Bold',
        fontSize: 16,
        lineHeight: 23,
        color: '#FFFFFF',
        fontWeight: '700',
        textAlign: 'center',
    },
    actionButtonTextSmall: {
        fontFamily: 'Quicksand-Bold',
        fontSize: 13,
        lineHeight: 18,
        color: '#FFFFFF',
        fontWeight: '700',
        textAlign: 'center',
    },
    failedActionRow: {
        alignSelf: 'stretch',
        marginTop: 20,
    },
});

export default AIDiagnosis;