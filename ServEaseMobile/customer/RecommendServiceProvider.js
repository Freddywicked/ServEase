import React, { useState, useRef, useEffect, useCallback } from 'react';
import { View, Image, Text, TouchableOpacity, ScrollView, Modal, ActivityIndicator, Alert, StyleSheet, Animated, Easing } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { ROUTES } from '../navigation/routes';
import { useServiceRequestDraftStore } from '../store/ServiceRequestDraftStore';
import ProgressBar from '../components/ProgressBar';
import ExitRequestModal, { useExitServiceRequest } from '../components/ExitRequestModal';
import RadiusSlider, { DEFAULT_CUSTOMER_RADIUS_KM } from '../components/RadiusSlider';
import { getRecommendedProviders, createServiceRequest } from '../api/servicerequest_api';
import CloseIcon from '../assets/icon_close.svg';
import CheckIcon from '../assets/icon_check.svg';
import CheckCircleIcon from '../assets/icon_check_circle.svg';
import StarIcon from '../assets/icon_star.svg';
import PinIcon from '../assets/icon_pin.svg';
import ClockIcon from '../assets/icon_clock.svg';
import SearchIcon from '../assets/icon_search.svg';
import ChevronRightIcon from '../assets/icon_chevron_right.svg';
import ChevronLeftIcon from '../assets/icon_chevron_left.svg';

// Colors are defined locally so this screen stays self-contained.
const COLORS = {
    background: '#F5F7FB',
    card: '#FFFFFF',
    cardBorder: '#E6EAF2',
    border: '#E3E8F2',
    inputBorder: '#CBD3E3',
    text: '#0B1B4D',
    body: '#3B4557',
    navy: '#0A1F7A',
    navyDark: '#0A1F7A',
    muted: '#5B6475',
    label: '#4A5368',
    blue: '#0057B8',
    blueTint: '#EAF1FB',
    teal: '#00A99D',
    star: '#B7791F',
    disabledText: '#B5BCCB',
};
const GRADIENT = ['#0057B8', '#00897B'];

const CURRENT_STEP = 3;

//Preferred-appointment picker
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const APPOINTMENT_START_HOUR = 9;
const APPOINTMENT_END_HOUR = 16;
const formatSlotLabel = (hour24) => `${hour24 % 12 === 0 ? 12 : hour24 % 12}:00 ${hour24 >= 12 ? 'PM' : 'AM'}`;
const APPOINTMENT_TIME_SLOTS = Array.from(
    { length: APPOINTMENT_END_HOUR - APPOINTMENT_START_HOUR + 1 },
    (_, index) => {
        const hour = APPOINTMENT_START_HOUR + index;
        return { value: `${String(hour).padStart(2, '0')}:00`, label: formatSlotLabel(hour), hour };
    },
);

const getCalendarDays = (year, monthIndex) => {
    const startWeekday = new Date(year, monthIndex, 1).getDay();
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const days = [];
    for (let i = 0; i < startWeekday; i += 1) days.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) days.push(day);
    return days;
};

// The draft stores the preferred date as 'YYYY-MM-DD' (what the backend wants).
const toIsoDate = (year, monthIndex, day) =>
    `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

const parseIsoDate = (iso) => {
    if (!iso) return null;
    const [year, month, day] = iso.split('-').map(Number);
    return { year, monthIndex: month - 1, day };
};

const formatLocation = (provider) =>
    [
        provider.locationName,
        provider.distanceKm !== null && provider.distanceKm !== undefined
            ? `${Number(provider.distanceKm).toFixed(1)} km away`
            : null,
    ]
        .filter(Boolean)
        .join(' · ');

const normalizeKey = (value) =>
    String(value ?? '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

const getProviderCategoryKeys = (provider) => {
    const raw = provider.categoryKeys ?? provider.categories ?? provider.categoryKey ?? provider.category;
    if (raw === undefined || raw === null) return null;
    return []
        .concat(raw)
        .map((entry) =>
            normalizeKey(entry && typeof entry === 'object' ? entry.key ?? entry.categoryKey ?? entry.name : entry),
        )
        .filter(Boolean);
};

const matchesRequestCategory = (provider, categoryKey) => {
    if (provider.matchesCategory === false) return false;
    const keys = getProviderCategoryKeys(provider);
    if (keys === null) return provider.matchesCategory === true;
    return keys.includes(normalizeKey(categoryKey));
};

const offersRequestedService = (provider, serviceLocationType) =>
    serviceLocationType !== 'home' || provider.offersHomeServices === true;

const RecommendServiceProvider = ({ navigation }) => {
    const setDraft = useServiceRequestDraftStore((state) => state.setDraft);
    const { isExitModalVisible, requestExit, continueRequest, cancelRequest } = useExitServiceRequest(navigation);

    const [providers, setProviders] = useState([]);
    const [selectedProviderId, setSelectedProviderId] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [notice, setNotice] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [searchRadiusKm, setSearchRadiusKm] = useState(
        useServiceRequestDraftStore.getState().searchRadiusKm ?? DEFAULT_CUSTOMER_RADIUS_KM,
    );
    const today = new Date();
    const [isAppointmentModalVisible, setIsAppointmentModalVisible] = useState(false);
    const [viewedAppointmentYear, setViewedAppointmentYear] = useState(today.getFullYear());
    const [viewedAppointmentMonth, setViewedAppointmentMonth] = useState(today.getMonth());
    const [draftAppointmentDay, setDraftAppointmentDay] = useState(null);
    const [draftAppointmentTime, setDraftAppointmentTime] = useState(null);
    const appointmentCalendarDays = getCalendarDays(viewedAppointmentYear, viewedAppointmentMonth);
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const spinValue = useRef(new Animated.Value(0)).current;
    const seenProviderIdsRef = useRef(new Set());
    const isMountedRef = useRef(true);
    const radiusDebounceRef = useRef(null);
    const providersRef = useRef([]);
    const isLoadingRef = useRef(true);
    const widenIdRef = useRef(0);
    const [isWidening, setIsWidening] = useState(false);
    const [radiusMessage, setRadiusMessage] = useState('');
    const latestLoadIdRef = useRef(0);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            if (radiusDebounceRef.current) clearTimeout(radiusDebounceRef.current);
        };
    }, []);

    useEffect(() => {
        providersRef.current = providers;
    }, [providers]);

    useEffect(() => {
        isLoadingRef.current = isLoading;
    }, [isLoading]);

    useEffect(() => {
        if (!isLoading) {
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
    }, [isLoading, spinValue]);

    const fetchMatchedProviders = useCallback(async (exclude) => {
        const draft = useServiceRequestDraftStore.getState();
        const list = await getRecommendedProviders({
            categoryKey: draft.categoryKey,
            latitude: draft.location?.latitude,
            longitude: draft.location?.longitude,
            preferredDate: draft.preferredDate,
            preferredTime: draft.preferredTime,
            radiusKm: draft.searchRadiusKm ?? DEFAULT_CUSTOMER_RADIUS_KM,
            serviceLocationType: draft.serviceLocationType,
            exclude,
        });
        list.forEach((provider) => seenProviderIdsRef.current.add(provider.id));
        return list.filter(
            (provider) =>
                provider.available !== false &&
                matchesRequestCategory(provider, draft.categoryKey) &&
                offersRequestedService(provider, draft.serviceLocationType),
        );
    }, []);

    const loadProviders = useCallback(async ({ findAnother = false } = {}) => {
        setIsLoading(true);
        setLoadError('');
        setNotice('');
        setRadiusMessage('');
        setIsWidening(false);
        const loadId = ++latestLoadIdRef.current;
        try {
            if (!findAnother) seenProviderIdsRef.current.clear();
            let matches = await fetchMatchedProviders(findAnother ? Array.from(seenProviderIdsRef.current) : []);
            let restarted = false;

            if (findAnother && matches.length === 0) {
                seenProviderIdsRef.current.clear();
                matches = await fetchMatchedProviders([]);
                restarted = matches.length > 0;
            }
            if (!isMountedRef.current || loadId !== latestLoadIdRef.current) return;

            setProviders(matches);
            setSelectedProviderId((current) =>
                matches.some((provider) => provider.id === current)
                    ? current
                    : matches.length > 0
                        ? matches[0].id
                        : null,
            );
            if (restarted) {
                setNotice("You've seen every matching service provider — showing the best matches again.");
            }
        } catch (error) {
            if (isMountedRef.current && loadId === latestLoadIdRef.current) setLoadError(error.message);
        } finally {
            if (isMountedRef.current && loadId === latestLoadIdRef.current) setIsLoading(false);
        }
    }, [fetchMatchedProviders]);

    useEffect(() => {
        loadProviders();
    }, [loadProviders]);

    const spin = spinValue.interpolate({
        inputRange: [0, 1],
        outputRange: ['0deg', '360deg'],
    });

    const handleClose = () => {
        if (isSubmitting) return;
        requestExit();
    };

    const handleSelectProvider = (id) => {
        setSelectedProviderId(id);
    };

    const handleFindAnother = () => {
        loadProviders({ findAnother: true });
    };

    const applyRadius = useCallback(async (km) => {
        if (isLoadingRef.current) {
            loadProviders();
            return;
        }
        const loadId = latestLoadIdRef.current; // a newer full search invalidates this merge
        const widenId = ++widenIdRef.current; // a newer slider change invalidates this merge
        const previousProviders = providersRef.current;
        const isCurrent = () =>
            isMountedRef.current && loadId === latestLoadIdRef.current && widenId === widenIdRef.current;
        const kept = previousProviders.filter((provider) => {
            const distance = Number(provider.distanceKm);
            return provider.distanceKm === null || provider.distanceKm === undefined || Number.isNaN(distance) || distance <= km;
        });
        setIsWidening(true);
        setRadiusMessage('');
        try {
            const incoming = await fetchMatchedProviders(kept.map((provider) => provider.id));
            if (!isCurrent()) return;

            const keptIds = new Set(kept.map((provider) => provider.id));
            const added = incoming.filter((provider) => !keptIds.has(provider.id));
            const merged = [...kept, ...added];

            setProviders(merged);
            setSelectedProviderId((current) =>
                merged.some((provider) => provider.id === current) ? current : merged.length > 0 ? merged[0].id : null,
            );
            if (merged.length === 0) {
                setRadiusMessage(`No service providers within ${km} km. Increase the radius to see more.`);
            } else if (added.length > 0) {
                setRadiusMessage(`Added ${added.length} service provider${added.length === 1 ? '' : 's'} within ${km} km.`);
            } else if (merged.length < previousProviders.length) {
                setRadiusMessage(`Showing service providers within ${km} km.`);
            } else {
                setRadiusMessage(`No additional service providers within ${km} km.`);
            }
        } catch (error) {
            if (isCurrent()) setRadiusMessage('Could not search the wider area. Please try again.');
        } finally {
            if (isCurrent()) setIsWidening(false);
        }
    }, [fetchMatchedProviders, loadProviders]);

    // Radius slider
    const handleRadiusChange = (km) => {
        setSearchRadiusKm(km);
        setDraft({ searchRadiusKm: km });
        if (radiusDebounceRef.current) clearTimeout(radiusDebounceRef.current);
        radiusDebounceRef.current = setTimeout(() => applyRadius(km), 500);
    };

    //preferred appointment picker
    const handleOpenAppointmentPicker = () => {
        const { preferredDate, preferredTime } = useServiceRequestDraftStore.getState();
        const saved = parseIsoDate(preferredDate);
        if (saved) {
            setViewedAppointmentYear(saved.year);
            setViewedAppointmentMonth(saved.monthIndex);
            setDraftAppointmentDay(saved.day);
            setDraftAppointmentTime(preferredTime ?? null);
        } else {
            setViewedAppointmentYear(today.getFullYear());
            setViewedAppointmentMonth(today.getMonth());
            setDraftAppointmentDay(null);
            setDraftAppointmentTime(null);
        }
        setIsAppointmentModalVisible(true);
    };

    const handleCloseAppointmentPicker = () => {
        setIsAppointmentModalVisible(false);
    };

    const handlePrevAppointmentMonth = () => {
        setViewedAppointmentMonth((month) => {
            if (month === 0) {
                setViewedAppointmentYear((year) => year - 1);
                return 11;
            }
            return month - 1;
        });
    };

    const handleNextAppointmentMonth = () => {
        setViewedAppointmentMonth((month) => {
            if (month === 11) {
                setViewedAppointmentYear((year) => year + 1);
                return 0;
            }
            return month + 1;
        });
    };

    const isPastDay = (day) => new Date(viewedAppointmentYear, viewedAppointmentMonth, day) < startOfToday;

    // On today's date, slots whose hour has already started can't be picked.
    const todayIso = toIsoDate(today.getFullYear(), today.getMonth(), today.getDate());
    const isSlotPast = (slot, day = draftAppointmentDay) =>
        day !== null &&
        toIsoDate(viewedAppointmentYear, viewedAppointmentMonth, day) === todayIso &&
        slot.hour <= today.getHours();

    const handleSelectAppointmentDay = (day) => {
        setDraftAppointmentDay(day);
        const pickedSlot = APPOINTMENT_TIME_SLOTS.find((slot) => slot.value === draftAppointmentTime);
        if (pickedSlot && isSlotPast(pickedSlot, day)) setDraftAppointmentTime(null);
    };

    const handleConfirmAppointment = () => {
        setDraft({
            preferredDate: toIsoDate(viewedAppointmentYear, viewedAppointmentMonth, draftAppointmentDay),
            preferredTime: draftAppointmentTime,
        });
        setIsAppointmentModalVisible(false);
        loadProviders();
    };

    const handleRequestQuotation = async () => {
        if (!selectedProviderId || isSubmitting) return;
        const selectedProvider = providers.find((provider) => provider.id === selectedProviderId);
        setIsSubmitting(true);
        setDraft({ providerId: selectedProviderId, providerName: selectedProvider?.name ?? null });

        try {
            const created = await createServiceRequest(useServiceRequestDraftStore.getState(), {
                providerId: selectedProviderId,
            });
            setDraft({
                submittedRequestId: created.requestId,
                submittedReferenceCode: created.referenceCode ?? null,
            });
            navigation.replace(ROUTES.SUBMIT_SERVICE_REQUEST);
        } catch (error) {
            setIsSubmitting(false);
            if (error.status === 409) {
                Alert.alert('Provider unavailable', 'This service provider can no longer take your request. Please pick another.');
                loadProviders({ findAnother: true });
            } else {
                Alert.alert('Could not send your request', error.message);
            }
        }
    };

    const getInitials = (name) =>
        String(name || '')
            .split(' ')
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0].toUpperCase())
            .join('');

    const renderProviderCard = (provider) => {
        const isSelected = provider.id === selectedProviderId;
        const specialties = Array.isArray(provider.specialties) ? provider.specialties.join(', ') : provider.specialties;
        return (
            <TouchableOpacity
                key={provider.id}
                style={[styles.providerCard, isSelected && styles.providerCardSelected]}
                onPress={() => handleSelectProvider(provider.id)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${provider.name}, ${provider.specialty || ''}`}
            >
                {isSelected ? (
                    <LinearGradient
                        colors={GRADIENT}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.selectedCheck}
                    >
                        <CheckIcon width={15} height={15} color="#FFFFFF" />
                    </LinearGradient>
                ) : null}

                <View style={styles.providerHeaderRow}>
                    {provider.photoUrl ? (
                        <Image source={{ uri: provider.photoUrl }} style={styles.providerPhoto} />
                    ) : (
                        <LinearGradient
                            colors={GRADIENT}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={styles.providerPhoto}
                        >
                            <Text style={styles.providerInitials}>{getInitials(provider.name)}</Text>
                        </LinearGradient>
                    )}
                    <View style={styles.providerNameWrap}>
                        <Text style={styles.providerName}>{provider.name}</Text>
                        <Text style={styles.providerSpecialty}>{provider.specialty}</Text>
                    </View>
                </View>

                <View style={styles.badgeRow}>
                    {provider.verified && (
                        <View style={styles.verifiedBadge}>
                            <CheckCircleIcon width={14} height={14} color={COLORS.blue} />
                            <Text style={styles.verifiedText}>Verified</Text>
                        </View>
                    )}
                    {provider.available && (
                        <View style={styles.availableBadge}>
                            <Text style={styles.availableText}>Available</Text>
                        </View>
                    )}
                </View>

                <View style={styles.ratingRow}>
                    <StarIcon width={16} height={16} color={COLORS.star} />
                    <Text style={styles.ratingText}>
                        {provider.rating !== null && provider.rating !== undefined ? Number(provider.rating).toFixed(1) : 'New'}
                    </Text>
                    <Text style={styles.ratingDetail}>· {provider.reviewCount ?? 0} reviews</Text>
                    {provider.experienceYears !== null && provider.experienceYears !== undefined && (
                        <Text style={styles.ratingDetail}>· {provider.experienceYears} years experience</Text>
                    )}
                </View>

                {!!specialties && (
                    <Text style={styles.detailLine}>
                        <Text style={styles.detailLabel}>Specialities: </Text>
                        {specialties}
                    </Text>
                )}
                {!!formatLocation(provider) && (
                    <View style={styles.detailRow}>
                        <PinIcon width={15} height={15} color={COLORS.muted} style={styles.detailIcon} />
                        <Text style={styles.detailText}>{formatLocation(provider)}</Text>
                    </View>
                )}
                {!!provider.availabilitySchedule && (
                    <View style={styles.detailRow}>
                        <ClockIcon width={15} height={15} color={COLORS.muted} style={styles.detailIcon} />
                        <Text style={styles.detailText}>{provider.availabilitySchedule}</Text>
                    </View>
                )}
            </TouchableOpacity>
        );
    };

    const renderBody = () => {
        if (isLoading) {
            return (
                <View style={styles.reloadingSection}>
                    <Animated.Image
                        source={require('../assets/icon_loading.png')}
                        style={[styles.reloadingIcon, { transform: [{ rotate: spin }] }]}
                    />
                    <Text style={styles.reloadingText}>Finding service providers…</Text>
                </View>
            );
        }

        if (loadError) {
            return (
                <View style={styles.reloadingSection}>
                    <Text style={styles.reloadingText}>{loadError}</Text>
                    <TouchableOpacity onPress={() => loadProviders()} style={styles.findAnotherWrap} accessibilityRole="button">
                        <Text style={styles.findAnotherText}>Try again</Text>
                    </TouchableOpacity>
                </View>
            );
        }

        if (providers.length === 0) {
            return (
                <>
                    <View style={styles.emptySection}>
                        <View style={styles.emptyIconWrap}>
                            <SearchIcon width={34} height={34} color={COLORS.muted} />
                        </View>
                        <Text style={styles.emptyText}>There are no available service providers at this time.</Text>
                        <TouchableOpacity
                            onPress={handleOpenAppointmentPicker}
                            style={styles.emptyLinkWrap}
                            accessibilityRole="button"
                        >
                            <Text style={styles.emptyLinkText}>Please choose another date and time.</Text>
                        </TouchableOpacity>
                    </View>

                    <TouchableOpacity disabled accessibilityRole="button" accessibilityState={{ disabled: true }}>
                        <LinearGradient
                            colors={GRADIENT}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={[styles.requestButton, styles.requestButtonDisabled]}
                        >
                            <Text style={styles.requestButtonText}>Request Quotation</Text>
                        </LinearGradient>
                    </TouchableOpacity>

                    <TouchableOpacity onPress={handleFindAnother} style={styles.findAnotherWrap} accessibilityRole="button">
                        <Text style={styles.findAnotherText}>Find another Service Provider</Text>
                    </TouchableOpacity>
                </>
            );
        }

        return (
            <>
                {providers.map(renderProviderCard)}

                {!!notice && <Text style={styles.noticeText}>{notice}</Text>}

                <TouchableOpacity
                    onPress={handleRequestQuotation}
                    disabled={isSubmitting || !selectedProviderId}
                    accessibilityRole="button"
                    style={styles.requestButtonWrap}
                >
                    <LinearGradient
                        colors={GRADIENT}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={[styles.requestButton, !selectedProviderId && !isSubmitting && styles.requestButtonDisabled]}
                    >
                        {isSubmitting ? (
                            <ActivityIndicator color="#FFFFFF" />
                        ) : (
                            <Text style={styles.requestButtonText}>Request Quotation</Text>
                        )}
                    </LinearGradient>
                </TouchableOpacity>

                <TouchableOpacity
                    onPress={handleFindAnother}
                    disabled={isSubmitting}
                    style={styles.findAnotherWrap}
                    accessibilityRole="button"
                >
                    <Text style={styles.findAnotherText}>Find another Service Provider</Text>
                </TouchableOpacity>
            </>
        );
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView contentContainerStyle={styles.scrollContent}>
                <View style={styles.headerRow}>
                    <Text style={styles.headerTitle} accessibilityRole="header">New Service Request</Text>
                    <TouchableOpacity
                        onPress={handleClose}
                        style={styles.closeButton}
                        accessibilityRole="button"
                        accessibilityLabel="Close"
                    >
                        <CloseIcon width={22} height={22} color={COLORS.navy} />
                    </TouchableOpacity>
                </View>

                <ProgressBar currentStep={CURRENT_STEP} />

                <Text style={styles.questionTitle}>Recommended service providers</Text>
                <Text style={styles.questionSubtitle}>
                    Matched by specialization, customer satisfaction sentiments, ratings and distance from you.
                </Text>

                {renderBody()}

                <View style={styles.radiusSection} pointerEvents={isSubmitting ? 'none' : 'auto'}>
                    <RadiusSlider label="Search radius" value={searchRadiusKm} onChange={handleRadiusChange} />
                    <Text style={styles.radiusHint}>
                        Want more choices? Increase the radius to include service providers farther away.
                    </Text>
                    {isWidening ? (
                        <Text style={styles.radiusStatus}>Searching within {searchRadiusKm} km…</Text>
                    ) : !!radiusMessage ? (
                        <Text style={styles.radiusStatus}>{radiusMessage}</Text>
                    ) : null}
                </View>
            </ScrollView>

            <Modal
                visible={isAppointmentModalVisible}
                transparent
                animationType="slide"
                onRequestClose={handleCloseAppointmentPicker}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <View style={styles.sheetHandle} />
                        <View style={styles.sheetHeaderRow}>
                            <Text style={styles.modalTitle}>Preferred appointment</Text>
                            <TouchableOpacity
                                onPress={handleCloseAppointmentPicker}
                                style={styles.closeButton}
                                accessibilityRole="button"
                                accessibilityLabel="Close"
                            >
                                <CloseIcon width={22} height={22} color={COLORS.navy} />
                            </TouchableOpacity>
                        </View>

                        <ScrollView showsVerticalScrollIndicator={false}>
                            <View style={styles.calendarHeaderRow}>
                                <TouchableOpacity
                                    onPress={handlePrevAppointmentMonth}
                                    style={styles.closeButton}
                                    accessibilityRole="button"
                                    accessibilityLabel="Previous month"
                                >
                                    <ChevronLeftIcon width={20} height={20} color={COLORS.navy} />
                                </TouchableOpacity>
                                <Text style={styles.calendarMonthYear}>
                                    {MONTH_NAMES[viewedAppointmentMonth]} {viewedAppointmentYear}
                                </Text>
                                <TouchableOpacity
                                    onPress={handleNextAppointmentMonth}
                                    style={styles.closeButton}
                                    accessibilityRole="button"
                                    accessibilityLabel="Next month"
                                >
                                    <ChevronRightIcon width={20} height={20} color={COLORS.navy} />
                                </TouchableOpacity>
                            </View>

                            <View style={styles.weekdayRow}>
                                {WEEKDAY_LABELS.map((label) => (
                                    <Text key={label} style={styles.weekdayLabel}>{label}</Text>
                                ))}
                            </View>

                            <View style={styles.daysGrid}>
                                {appointmentCalendarDays.map((day, index) => {
                                    const isSelected = day !== null && day === draftAppointmentDay;
                                    const isDisabled = day === null || isPastDay(day);
                                    return (
                                        <TouchableOpacity
                                            key={`${index}-${day}`}
                                            disabled={isDisabled}
                                            style={[styles.dayCell, isSelected && styles.dayCellSelected]}
                                            onPress={() => handleSelectAppointmentDay(day)}
                                        >
                                            {day !== null && (
                                                <Text
                                                    style={[
                                                        styles.dayCellText,
                                                        isSelected && styles.dayCellTextSelected,
                                                        isDisabled && styles.dayCellTextDisabled,
                                                    ]}
                                                >
                                                    {day}
                                                </Text>
                                            )}
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            <Text style={styles.modalSectionLabel}>Select time</Text>
                            <View style={styles.timeSlotRow}>
                                {APPOINTMENT_TIME_SLOTS.map((slot) => {
                                    const isSelected = slot.value === draftAppointmentTime;
                                    const isDisabled = isSlotPast(slot);
                                    return (
                                        <TouchableOpacity
                                            key={slot.value}
                                            disabled={isDisabled}
                                            onPress={() => setDraftAppointmentTime(slot.value)}
                                        >
                                            {isSelected ? (
                                                <LinearGradient
                                                    colors={GRADIENT}
                                                    start={{ x: 0, y: 0 }}
                                                    end={{ x: 1, y: 0 }}
                                                    style={styles.timeSlotPill}
                                                >
                                                    <Text style={styles.timeSlotTextSelected}>{slot.label}</Text>
                                                </LinearGradient>
                                            ) : (
                                                <View style={[styles.timeSlotPill, styles.timeSlotPillInactive, isDisabled && styles.timeSlotPillDisabled]}>
                                                    <Text style={[styles.timeSlotText, isDisabled && styles.timeSlotTextDisabled]}>{slot.label}</Text>
                                                </View>
                                            )}
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            <TouchableOpacity
                                onPress={handleConfirmAppointment}
                                disabled={draftAppointmentDay === null || draftAppointmentTime === null}
                                style={styles.confirmButtonWrap}
                                accessibilityRole="button"
                            >
                                <LinearGradient
                                    colors={GRADIENT}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 0 }}
                                    style={[
                                        styles.confirmButton,
                                        (draftAppointmentDay === null || draftAppointmentTime === null) && styles.confirmButtonDisabled,
                                    ]}
                                >
                                    <Text style={styles.confirmButtonText}>Confirm</Text>
                                </LinearGradient>
                            </TouchableOpacity>
                        </ScrollView>
                    </View>
                </View>
            </Modal>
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
    questionTitle: {
        fontSize: 17,
        fontWeight: '700',
        color: COLORS.navy,
        marginTop: 18,
        marginBottom: 6,
    },
    questionSubtitle: {
        fontSize: 14,
        color: COLORS.muted,
        lineHeight: 20,
        marginBottom: 18,
    },
    reloadingSection: {
        alignItems: 'center',
        paddingVertical: 40,
    },
    reloadingIcon: {
        width: 48,
        height: 48,
        resizeMode: 'contain',
        marginBottom: 16,
    },
    reloadingText: {
        fontSize: 14,
        color: COLORS.muted,
        textAlign: 'center',
    },
    emptySection: {
        alignItems: 'center',
        paddingVertical: 28,
    },
    emptyIconWrap: {
        width: 76,
        height: 76,
        borderRadius: 38,
        backgroundColor: '#EEF1F6',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 16,
    },
    emptyText: {
        fontSize: 16,
        fontWeight: '600',
        color: COLORS.text,
        textAlign: 'center',
        lineHeight: 22,
    },
    emptyLinkWrap: {
        minHeight: 44,
        justifyContent: 'center',
    },
    emptyLinkText: {
        fontSize: 14,
        fontWeight: '600',
        color: COLORS.blue,
        textAlign: 'center',
        textDecorationLine: 'underline',
    },
    providerCard: {
        backgroundColor: COLORS.card,
        borderWidth: 1,
        borderColor: COLORS.cardBorder,
        borderRadius: 20,
        padding: 16,
        marginBottom: 12,
        shadowColor: COLORS.navyDark,
        shadowOpacity: 0.05,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
        elevation: 1,
    },
    providerCardSelected: {
        borderWidth: 2,
        borderColor: COLORS.teal,
        padding: 15,
        shadowColor: COLORS.teal,
        shadowOpacity: 0.18,
        shadowRadius: 14,
        elevation: 4,
    },
    selectedCheck: {
        position: 'absolute',
        top: 14,
        right: 14,
        width: 24,
        height: 24,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1,
    },
    providerHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingRight: 32,
    },
    providerPhoto: {
        width: 52,
        height: 52,
        borderRadius: 26,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    providerInitials: {
        color: '#FFFFFF',
        fontSize: 17,
        fontWeight: '700',
    },
    providerNameWrap: {
        flex: 1,
        marginLeft: 12,
    },
    providerName: {
        fontSize: 17,
        fontWeight: '600',
        color: COLORS.text,
    },
    providerSpecialty: {
        fontSize: 13,
        color: COLORS.muted,
        marginTop: 2,
    },
    badgeRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginTop: 12,
        marginBottom: 4,
    },
    verifiedBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#E6EFFD',
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 4,
        marginRight: 6,
        marginBottom: 4,
    },
    verifiedText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#1A4FA3',
        marginLeft: 4,
    },
    availableBadge: {
        backgroundColor: '#E3F6EA',
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 4,
        marginRight: 6,
        marginBottom: 4,
        justifyContent: 'center',
    },
    availableText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#176B3A',
    },
    ratingRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        marginTop: 4,
    },
    ratingText: {
        fontSize: 13,
        fontWeight: '700',
        color: COLORS.text,
        marginLeft: 6,
        marginRight: 6,
    },
    ratingDetail: {
        fontSize: 13,
        color: COLORS.muted,
        marginRight: 6,
    },
    detailLine: {
        fontSize: 13,
        lineHeight: 18,
        color: COLORS.body,
        marginTop: 6,
    },
    detailLabel: {
        fontWeight: '700',
        color: COLORS.text,
    },
    detailRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        marginTop: 6,
    },
    detailIcon: {
        marginTop: 2,
        marginRight: 8,
    },
    detailText: {
        flex: 1,
        fontSize: 13,
        lineHeight: 18,
        color: COLORS.body,
    },
    requestButtonWrap: {
        marginTop: 4,
    },
    requestButton: {
        height: 54,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    requestButtonDisabled: {
        opacity: 0.45,
    },
    requestButtonText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '600',
    },
    findAnotherWrap: {
        alignSelf: 'center',
        minHeight: 44,
        justifyContent: 'center',
        paddingHorizontal: 8,
        marginTop: 4,
    },
    findAnotherText: {
        fontSize: 14,
        fontWeight: '600',
        color: COLORS.blue,
    },
    noticeText: {
        fontSize: 13,
        lineHeight: 18,
        color: COLORS.muted,
        textAlign: 'center',
        marginBottom: 12,
    },
    radiusSection: {
        backgroundColor: COLORS.card,
        borderWidth: 1,
        borderColor: COLORS.cardBorder,
        borderRadius: 20,
        padding: 16,
        marginTop: 12,
    },
    radiusHint: {
        fontSize: 13,
        lineHeight: 18,
        color: COLORS.muted,
        marginTop: 10,
    },
    radiusStatus: {
        backgroundColor: COLORS.blueTint,
        color: '#1A4FA3',
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 13,
        fontWeight: '600',
        marginTop: 10,
        overflow: 'hidden',
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(11, 27, 77, 0.5)',
        justifyContent: 'flex-end',
    },
    modalCard: {
        maxHeight: '92%',
        width: '100%',
        backgroundColor: COLORS.card,
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        paddingHorizontal: 20,
        paddingTop: 10,
        paddingBottom: 24,
    },
    sheetHandle: {
        width: 40,
        height: 4,
        borderRadius: 2,
        backgroundColor: COLORS.inputBorder,
        alignSelf: 'center',
        marginBottom: 12,
    },
    sheetHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 8,
    },
    modalTitle: {
        fontSize: 20,
        fontWeight: '700',
        color: COLORS.text,
    },
    modalSectionLabel: {
        fontSize: 12,
        fontWeight: '600',
        letterSpacing: 1,
        textTransform: 'uppercase',
        color: COLORS.label,
        marginTop: 12,
        marginBottom: 8,
    },
    calendarHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginVertical: 8,
    },
    calendarMonthYear: {
        fontSize: 16,
        fontWeight: '700',
        color: COLORS.text,
    },
    weekdayRow: {
        flexDirection: 'row',
        marginBottom: 4,
    },
    weekdayLabel: {
        flex: 1,
        textAlign: 'center',
        fontSize: 12,
        color: COLORS.muted,
        paddingVertical: 4,
    },
    daysGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    dayCell: {
        width: `${100 / 7}%`,
        aspectRatio: 1,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 999,
    },
    dayCellSelected: {
        backgroundColor: COLORS.blue,
    },
    dayCellText: {
        fontSize: 15,
        color: COLORS.text,
    },
    dayCellTextSelected: {
        color: '#FFFFFF',
        fontWeight: '700',
    },
    dayCellTextDisabled: {
        color: COLORS.disabledText,
    },
    timeSlotRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginBottom: 16,
    },
    timeSlotPill: {
        height: 44,
        borderRadius: 22,
        paddingHorizontal: 18,
        marginRight: 8,
        marginBottom: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    timeSlotPillInactive: {
        borderWidth: 1.5,
        borderColor: COLORS.inputBorder,
        backgroundColor: COLORS.card,
    },
    timeSlotPillDisabled: {
        backgroundColor: '#F4F5F8',
        borderColor: '#ECEFF5',
    },
    timeSlotText: {
        fontSize: 14,
        fontWeight: '600',
        color: COLORS.text,
    },
    timeSlotTextDisabled: {
        color: COLORS.disabledText,
    },
    timeSlotTextSelected: {
        fontSize: 14,
        fontWeight: '600',
        color: '#FFFFFF',
    },
    confirmButtonWrap: {
        alignSelf: 'stretch',
    },
    confirmButton: {
        height: 54,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    confirmButtonDisabled: {
        opacity: 0.45,
    },
    confirmButtonText: {
        fontSize: 16,
        color: '#FFFFFF',
        fontWeight: '600',
    },
});

export default RecommendServiceProvider;