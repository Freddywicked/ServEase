import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, TouchableOpacity, ScrollView, ActivityIndicator, Alert, StyleSheet, Animated, Easing } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { ROUTES } from '../navigation/routes';
import ProgressBar from '../components/ProgressBar';
import ExitRequestModal, { useExitServiceRequest } from '../components/ExitRequestModal';
import { useServiceRequestDraftStore } from '../store/ServiceRequestDraftStore';
import { diagnoseServiceRequest } from '../api/servicerequest_api';
import { submitServiceRequestToProvider } from '../utils/submitServiceRequestToProvider';
import CloseIcon from '../assets/icon_close.svg';
import SparkleIcon from '../assets/icon_sparkle.svg';
import SearchIcon from '../assets/icon_search.svg';
import CheckCircleIcon from '../assets/icon_check_circle.svg';
import ShieldIcon from '../assets/icon_shield.svg';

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
};
const GRADIENT = ['#0057B8', '#00897B'];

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

    const runDiagnosis = useCallback(async () => {
        if (abortRef.current) abortRef.current.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        setFailureMessage('');
        setStatus('loading');

        try {
            const draft = useServiceRequestDraftStore.getState();
            const diagnosis = await diagnoseServiceRequest(draft, { signal: controller.signal });
            if (controller.signal.aborted) return;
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

    const handleSkipToProviders = () => {
        if (providerId) return handleSkipAI();
        navigation.replace(ROUTES.RECOMMEND_SERVICE_PROVIDER);
        return undefined;
    };

    const renderBenefit = (Icon, title, description, isLast) => (
        <View style={[styles.benefitRow, !isLast && styles.benefitRowDivider]}>
            <View style={styles.iconBubble}>
                <Icon width={20} height={20} color={COLORS.blue} />
            </View>
            <View style={styles.benefitTextWrap}>
                <Text style={styles.benefitTitle}>{title}</Text>
                <Text style={styles.benefitDescription}>{description}</Text>
            </View>
        </View>
    );

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView contentContainerStyle={styles.scrollContent}>
                <View style={styles.headerRow}>
                    <Text style={styles.headerTitle} accessibilityRole="header">New Service Request</Text>
                    <TouchableOpacity
                        onPress={handleClose}
                        style={styles.closeButton}
                        disabled={isSubmitting}
                        accessibilityRole="button"
                        accessibilityLabel="Close"
                    >
                        <CloseIcon width={22} height={22} color={COLORS.navy} />
                    </TouchableOpacity>
                </View>

                <ProgressBar currentStep={CURRENT_STEP} />

                <View style={styles.hero}>
                    <View style={styles.heroHalo}>
                        <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.heroIcon}>
                            <SparkleIcon width={36} height={36} color="#FFFFFF" />
                        </LinearGradient>
                    </View>
                    <Text style={styles.heroTitle}>Try AI Diagnosis</Text>
                    <Text style={styles.heroSubtitle}>Let AI analyze your problem before booking.</Text>
                </View>

                {status === 'choice' ? (
                    <View>
                        <View style={styles.card}>
                            {renderBenefit(SearchIcon, 'Find the likely cause', 'Based on similar reported cases.', false)}
                            {renderBenefit(CheckCircleIcon, 'Get quick troubleshooting tips', 'Things you can safely try right now.', true)}
                        </View>

                        <TouchableOpacity onPress={handleUseAI} disabled={isSubmitting} style={styles.primaryWrap} accessibilityRole="button">
                            <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.primaryButton}>
                                <Text style={styles.primaryButtonText}>Use AI Diagnosis</Text>
                            </LinearGradient>
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={handleSkipAI}
                            style={styles.secondaryButton}
                            disabled={isSubmitting}
                            accessibilityRole="button"
                            accessibilityLabel={skipButtonLabel}
                        >
                            {isSubmitting ? (
                                <ActivityIndicator color={COLORS.navy} />
                            ) : (
                                <Text style={styles.secondaryButtonText} numberOfLines={2} adjustsFontSizeToFit>
                                    {skipButtonLabel}
                                </Text>
                            )}
                        </TouchableOpacity>

                        <View style={styles.disclaimerRow}>
                            <ShieldIcon width={16} height={16} color={COLORS.muted} />
                            <Text style={styles.disclaimerText}>AI results are suggestions, not a professional inspection.</Text>
                        </View>
                    </View>
                ) : status === 'loading' ? (
                    <View style={styles.statusSection}>
                        <Animated.Image
                            source={require('../assets/icon_loading.png')}
                            style={[styles.loadingIcon, { transform: [{ rotate: spin }] }]}
                        />
                        <Text style={styles.statusText}>
                            Reading your description and running AI diagnosis…
                        </Text>
                    </View>
                ) : (
                    <View style={styles.statusSection}>
                        <Text style={styles.statusTitle}>AI diagnosis isn't available right now</Text>
                        <Text style={styles.statusText}>{failureMessage}</Text>
                        <View style={styles.actionRow}>
                            <TouchableOpacity
                                style={styles.actionHalf}
                                onPress={handleUseAI}
                                disabled={isSubmitting}
                                accessibilityRole="button"
                            >
                                <View style={[styles.secondaryButton, styles.secondaryButtonFlush]}>
                                    <Text style={styles.secondaryButtonText}>Try again</Text>
                                </View>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={styles.actionHalf}
                                onPress={handleSkipToProviders}
                                disabled={isSubmitting}
                                accessibilityRole="button"
                            >
                                <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.primaryButton}>
                                    {isSubmitting ? (
                                        <ActivityIndicator color="#FFFFFF" />
                                    ) : (
                                        <Text style={styles.primaryButtonTextSmall} numberOfLines={2} adjustsFontSizeToFit>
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
        backgroundColor: COLORS.background,
    },
    scrollContent: {
        paddingHorizontal: 20,
        paddingTop: 20,
        paddingBottom: 28,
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
    hero: {
        alignItems: 'center',
        marginTop: 34,
    },
    // Soft halo ring around the icon.
    heroHalo: {
        width: 96,
        height: 96,
        borderRadius: 48,
        backgroundColor: 'rgba(0, 137, 123, 0.12)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    heroIcon: {
        width: 76,
        height: 76,
        borderRadius: 38,
        alignItems: 'center',
        justifyContent: 'center',
    },
    heroTitle: {
        fontSize: 22,
        fontWeight: '700',
        color: COLORS.navy,
        marginTop: 22,
        marginBottom: 6,
    },
    heroSubtitle: {
        fontSize: 15,
        color: COLORS.muted,
        textAlign: 'center',
    },
    card: {
        backgroundColor: COLORS.card,
        borderWidth: 1,
        borderColor: COLORS.cardBorder,
        borderRadius: 20,
        padding: 16,
        marginTop: 24,
        shadowColor: COLORS.navy,
        shadowOpacity: 0.05,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
        elevation: 1,
    },
    benefitRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
    },
    benefitRowDivider: {
        paddingBottom: 12,
        marginBottom: 12,
        borderBottomWidth: 1,
        borderBottomColor: COLORS.divider,
    },
    iconBubble: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: COLORS.blueTint,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },
    benefitTextWrap: {
        flex: 1,
    },
    benefitTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: COLORS.text,
        lineHeight: 20,
    },
    benefitDescription: {
        fontSize: 13,
        color: COLORS.muted,
        lineHeight: 18,
    },
    primaryWrap: {
        marginTop: 28,
    },
    primaryButton: {
        minHeight: 54,
        borderRadius: 16,
        paddingHorizontal: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    primaryButtonText: {
        fontFamily: 'Quicksand-Bold',
        fontSize: 16,
        color: '#FFFFFF',
        fontWeight: '700',
        textAlign: 'center',
    },
    primaryButtonTextSmall: {
        fontFamily: 'Quicksand-Bold',
        fontSize: 13,
        lineHeight: 18,
        color: '#FFFFFF',
        fontWeight: '700',
        textAlign: 'center',
    },
    secondaryButton: {
        minHeight: 54,
        marginTop: 12,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: COLORS.inputBorder,
        backgroundColor: COLORS.card,
        paddingHorizontal: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    secondaryButtonFlush: {
        marginTop: 0,
    },
    secondaryButtonText: {
        fontFamily: 'Quicksand-Bold',
        fontSize: 14,
        lineHeight: 18,
        color: COLORS.navy,
        fontWeight: '700',
        textAlign: 'center',
    },
    disclaimerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 18,
    },
    disclaimerText: {
        flexShrink: 1,
        fontSize: 13,
        color: COLORS.muted,
        marginLeft: 8,
    },
    statusSection: {
        alignItems: 'center',
        marginTop: 24,
        paddingBottom: 30,
    },
    loadingIcon: {
        width: 48,
        height: 48,
        resizeMode: 'contain',
        marginBottom: 16,
    },
    statusTitle: {
        fontSize: 17,
        fontWeight: '700',
        color: COLORS.text,
        textAlign: 'center',
        marginBottom: 6,
    },
    statusText: {
        fontSize: 14,
        lineHeight: 20,
        color: COLORS.muted,
        textAlign: 'center',
    },
    actionRow: {
        flexDirection: 'row',
        alignSelf: 'stretch',
        marginTop: 20,
    },
    actionHalf: {
        flex: 1,
        marginHorizontal: 4,
    },
});

export default AIDiagnosis;