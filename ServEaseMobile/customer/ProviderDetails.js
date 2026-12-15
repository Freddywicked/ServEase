import React, { useState, useEffect, useCallback } from 'react';
import { View, Image, Text, TouchableOpacity, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { ROUTES } from '../navigation/routes';
import { useServiceRequestDraftStore } from '../store/ServiceRequestDraftStore';
import { getServiceProviderDetails } from '../api/servicerequest_api';
import {
    ChevronLeftIcon, StarIcon, ShieldIcon, WrenchIcon, PinIcon, LocateIcon, ClockIcon, HomeIcon, SparkleIcon,
} from '../assets/icons';

// Local palette (this screen is self-contained on purpose).
const C = {
    bg: '#F5F7FB',
    ink: '#0B1B4D',
    navy: '#0A1F7A',
    blue: '#0057B8',
    teal: '#00897B',
    muted: '#5B6475',
    border: '#E3E8F2',
    cardBorder: '#E6EAF2',
    divider: '#EEF1F6',
    tile: '#EAF1FB',
    star: '#B7791F',
    availableBg: '#E3F6EA',
    availableFg: '#176B3A',
    unavailableBg: '#FDECEA',
    unavailableFg: '#C62828',
    chipBg: '#E6EFFD',
    chipFg: '#1A4FA3',
};

const getInitials = (name) => {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return ((parts[0][0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
};

const renderStars = (count, size, keyPrefix) =>
    Array.from({ length: Math.max(0, Math.round(count ?? 0)) }, (_, index) => (
        <StarIcon key={`${keyPrefix}-${index}`} width={size} height={size} color={C.star} />
    ));

const ProviderDetails = ({ navigation, route }) => {
    const { providerId, provider: initialProvider } = route.params ?? {};
    const startProviderDraft = useServiceRequestDraftStore((state) => state.startProviderDraft);

    const [provider, setProvider] = useState(initialProvider ?? null);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState('');

    const loadProvider = useCallback(async () => {
        setIsLoading(true);
        setLoadError('');
        try {
            setProvider(await getServiceProviderDetails(providerId));
        } catch (error) {
            setLoadError(error.message || 'Could not load this service provider.');
        } finally {
            setIsLoading(false);
        }
    }, [providerId]);

    useEffect(() => {
        loadProvider();
    }, [loadProvider]);

    const handleBack = () => {
        if (navigation.canGoBack()) navigation.goBack();
        else navigation.navigate('FindServiceProvider');
    };

    const handleChooseProvider = () => {
        if (!provider?.available) return;
        startProviderDraft(provider);
        navigation.navigate(ROUTES.CREATE_SERVICE_REQUEST);
    };

    const renderInfoRow = (Icon, label, value, isLast) =>
        value ? (
            <View key={label} style={[styles.infoRow, !isLast && styles.infoRowDivider]}>
                <View style={styles.infoIcon}>
                    <Icon width={20} height={20} color={C.blue} />
                </View>
                <View style={styles.infoText}>
                    <Text style={styles.infoLabel}>{label}</Text>
                    <Text style={styles.infoValue}>{value}</Text>
                </View>
            </View>
        ) : null;

    const renderReview = (review, index) => (
        <View key={review.id ?? index} style={styles.reviewCard}>
            <View style={styles.reviewTop}>
                <Text style={styles.reviewerName} numberOfLines={1}>{review.reviewerName}</Text>
                <View style={styles.reviewStars}>{renderStars(review.rating, 14, `review-${index}`)}</View>
            </View>
            {!!review.serviceAvailed && <Text style={styles.reviewService}>Service availed: {review.serviceAvailed}</Text>}
            {!!review.comment && <Text style={styles.reviewComment}>{review.comment}</Text>}
        </View>
    );

    const renderContent = () => {
        if (!provider) {
            return isLoading ? (
                <ActivityIndicator color={C.blue} style={styles.loader} />
            ) : (
                <TouchableOpacity onPress={loadProvider}>
                    <Text style={styles.stateText}>Couldn't load this provider. Tap to retry.{'\n'}{loadError}</Text>
                </TouchableOpacity>
            );
        }

        const locationText = [
            provider.locationName,
            provider.distanceKm != null ? `${provider.distanceKm} km away` : null,
        ].filter(Boolean).join(' · ');
        const headline = provider.headline || (provider.specialty ? `${provider.specialty} Service Provider` : 'Service Provider');
        const reviews = Array.isArray(provider.reviews) ? provider.reviews : [];
        const reviewCount = provider.reviewCount ?? reviews.length;
        const infoRows = [
            [WrenchIcon, 'Specialities', provider.specialities || provider.specialty],
            [PinIcon, 'Location', locationText],
            [LocateIcon, 'Home service', provider.homeServiceRadiusKm ? `Up to ${provider.homeServiceRadiusKm} km` : null],
            [ClockIcon, 'Available', provider.availabilitySchedule],
            [HomeIcon, 'Workplace', provider.workplace],
        ].filter((row) => row[2]);

        return (
            <>
                <View style={styles.hero}>
                    {provider.photoUrl ? (
                        <Image source={{ uri: provider.photoUrl }} style={styles.avatar} />
                    ) : (
                        <LinearGradient
                            colors={[C.blue, C.teal]}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={[styles.avatar, styles.avatarFallback]}
                        >
                            <Text style={styles.avatarText}>{getInitials(provider.name)}</Text>
                        </LinearGradient>
                    )}

                    <Text style={styles.name}>{provider.name}</Text>
                    <Text style={styles.headline}>{headline}</Text>

                    <View style={styles.pillRow}>
                        <View style={[styles.pill, { backgroundColor: C.chipBg }]}>
                            <ShieldIcon width={14} height={14} color={C.chipFg} />
                            <Text style={[styles.pillText, { color: C.chipFg }]}>Verified</Text>
                        </View>
                        <View style={[styles.pill, { backgroundColor: provider.available ? C.availableBg : C.unavailableBg }]}>
                            <Text style={[styles.pillText, { color: provider.available ? C.availableFg : C.unavailableFg, marginLeft: 0 }]}>
                                {provider.available ? 'Available' : 'Unavailable'}
                            </Text>
                        </View>
                    </View>
                </View>

                <View style={styles.statsRow}>
                    <View style={styles.statCard}>
                        <View style={styles.statValueRow}>
                            <StarIcon width={18} height={18} color={C.star} />
                            <Text style={styles.statValue}>{provider.rating ?? '—'}</Text>
                        </View>
                        <Text style={styles.statLabel}>{reviewCount} {reviewCount === 1 ? 'review' : 'reviews'}</Text>
                    </View>
                    <View style={styles.statCard}>
                        <Text style={styles.statValue}>
                            {provider.experienceYears != null ? `${provider.experienceYears} yrs` : '—'}
                        </Text>
                        <Text style={styles.statLabel}>Experience</Text>
                    </View>
                    <View style={styles.statCard}>
                        <Text style={styles.statValue}>
                            {provider.positiveFeedbackPercent != null ? `${provider.positiveFeedbackPercent}%` : '—'}
                        </Text>
                        <Text style={styles.statLabel}>Positive feedback</Text>
                    </View>
                </View>

                {infoRows.length > 0 && (
                    <View style={styles.infoCard}>
                        {infoRows.map((row, index) => renderInfoRow(row[0], row[1], row[2], index === infoRows.length - 1))}
                    </View>
                )}

                {(provider.aiSummaryTags ?? []).length > 0 && (
                    <>
                        <View style={styles.sectionTitleRow}>
                            <SparkleIcon width={18} height={18} color={C.blue} />
                            <Text style={styles.sectionTitle}>AI summary insights</Text>
                        </View>
                        <View style={styles.tagRow}>
                            {provider.aiSummaryTags.map((tag) => (
                                <View key={tag} style={styles.tag}>
                                    <Text style={styles.tagText}>{tag}</Text>
                                </View>
                            ))}
                        </View>
                    </>
                )}

                {reviews.length > 0 && (
                    <>
                        <Text style={[styles.sectionTitle, styles.sectionTitleSolo]}>Reviews</Text>
                        {reviews.slice(0, 2).map(renderReview)}
                    </>
                )}

                {isLoading && <ActivityIndicator color={C.blue} style={styles.inlineLoader} />}
                {!!loadError && (
                    <TouchableOpacity onPress={loadProvider}>
                        <Text style={styles.stateText}>Couldn't load the full profile. Tap to retry.</Text>
                    </TouchableOpacity>
                )}
            </>
        );
    };

    const canChoose = !!provider?.available;

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
                <TouchableOpacity
                    style={styles.backButton}
                    onPress={handleBack}
                    accessibilityRole="button"
                    accessibilityLabel="Back to Find Service Providers"
                >
                    <ChevronLeftIcon width={22} height={22} color={C.navy} />
                </TouchableOpacity>
                <Text style={styles.screenTitle} accessibilityRole="header">Provider details</Text>

                {renderContent()}
            </ScrollView>

            {!!provider && (
                <View style={styles.footer}>
                    <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={handleChooseProvider}
                        style={[styles.ctaWrap, !canChoose && styles.ctaDisabled]}
                        disabled={!canChoose}
                        accessibilityRole="button"
                        accessibilityLabel="Choose this Service Provider"
                        accessibilityState={{ disabled: !canChoose }}
                    >
                        <LinearGradient
                            colors={canChoose ? [C.blue, C.teal] : ['#9E9E9E', '#BDBDBD']}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={styles.cta}
                        >
                            <Text style={styles.ctaText}>Choose this Service Provider</Text>
                        </LinearGradient>
                    </TouchableOpacity>
                </View>
            )}
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: {
        flex: 1,
        backgroundColor: C.bg,
    },
    scrollContent: {
        paddingHorizontal: 20,
        paddingTop: 28,
        paddingBottom: 24,
    },
    backButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: C.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    screenTitle: {
        fontSize: 28,
        lineHeight: 34,
        fontWeight: '700',
        color: C.navy,
        marginTop: 12,
        marginBottom: 4,
    },
    loader: {
        marginTop: 80,
    },
    inlineLoader: {
        marginTop: 12,
    },
    stateText: {
        fontSize: 14,
        color: C.muted,
        textAlign: 'center',
        marginTop: 24,
        lineHeight: 20,
    },
    hero: {
        alignItems: 'center',
        marginTop: 8,
    },
    avatar: {
        width: 96,
        height: 96,
        borderRadius: 48,
        backgroundColor: '#D9D9D9',
    },
    avatarFallback: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    avatarText: {
        fontSize: 32,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    name: {
        fontSize: 22,
        lineHeight: 28,
        fontWeight: '700',
        color: C.ink,
        textAlign: 'center',
        marginTop: 12,
    },
    headline: {
        fontSize: 14,
        lineHeight: 20,
        color: C.muted,
        textAlign: 'center',
        marginTop: 2,
    },
    pillRow: {
        flexDirection: 'row',
        justifyContent: 'center',
        marginTop: 10,
    },
    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 4,
        marginHorizontal: 4,
    },
    pillText: {
        fontSize: 12,
        lineHeight: 16,
        fontWeight: '600',
        marginLeft: 4,
    },
    statsRow: {
        flexDirection: 'row',
        marginTop: 18,
        marginBottom: 12,
    },
    statCard: {
        flex: 1,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: C.cardBorder,
        borderRadius: 16,
        paddingVertical: 12,
        paddingHorizontal: 6,
        marginHorizontal: 5,
        alignItems: 'center',
    },
    statValueRow: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    statValue: {
        fontSize: 18,
        lineHeight: 24,
        fontWeight: '700',
        color: C.ink,
        marginLeft: 0,
        textAlign: 'center',
    },
    statLabel: {
        fontSize: 12,
        lineHeight: 16,
        color: C.muted,
        marginTop: 2,
        textAlign: 'center',
    },
    infoCard: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: C.cardBorder,
        borderRadius: 20,
        paddingHorizontal: 16,
    },
    infoRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        paddingVertical: 12,
    },
    infoRowDivider: {
        borderBottomWidth: 1,
        borderBottomColor: C.divider,
    },
    infoIcon: {
        width: 36,
        height: 36,
        borderRadius: 10,
        backgroundColor: C.tile,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },
    infoText: {
        flex: 1,
    },
    infoLabel: {
        fontSize: 13,
        lineHeight: 18,
        color: C.muted,
    },
    infoValue: {
        fontSize: 15,
        lineHeight: 21,
        fontWeight: '700',
        color: C.ink,
    },
    sectionTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 18,
        marginBottom: 8,
    },
    sectionTitle: {
        fontSize: 16,
        lineHeight: 22,
        fontWeight: '700',
        color: C.navy,
        marginLeft: 6,
    },
    sectionTitleSolo: {
        marginLeft: 0,
        marginTop: 18,
        marginBottom: 8,
    },
    tagRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    tag: {
        backgroundColor: C.chipBg,
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 4,
        marginRight: 8,
        marginBottom: 8,
    },
    tagText: {
        fontSize: 12,
        lineHeight: 16,
        fontWeight: '600',
        color: C.chipFg,
    },
    reviewCard: {
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: C.cardBorder,
        borderRadius: 20,
        padding: 16,
        marginBottom: 10,
    },
    reviewTop: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    reviewerName: {
        flex: 1,
        fontSize: 15,
        fontWeight: '700',
        color: C.ink,
        marginRight: 8,
    },
    reviewStars: {
        flexDirection: 'row',
    },
    reviewService: {
        fontSize: 13,
        lineHeight: 18,
        color: C.muted,
        marginTop: 2,
    },
    reviewComment: {
        fontSize: 14,
        lineHeight: 20,
        color: C.ink,
        marginTop: 6,
    },
    footer: {
        backgroundColor: '#FFFFFF',
        borderTopWidth: 1,
        borderTopColor: C.cardBorder,
        paddingHorizontal: 20,
        paddingTop: 14,
        paddingBottom: 14,
    },
    ctaWrap: {
        borderRadius: 16,
    },
    ctaDisabled: {
        opacity: 0.65,
    },
    cta: {
        height: 52,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    ctaText: {
        fontSize: 16,
        fontWeight: '600',
        color: '#FFFFFF',
    },
});

export default ProviderDetails;