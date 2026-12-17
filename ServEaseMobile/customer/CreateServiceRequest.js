import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Image, Text, TouchableOpacity, Pressable, ScrollView, TextInput, Modal, ActivityIndicator, Alert, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { launchImageLibrary } from 'react-native-image-picker';
import { ROUTES } from '../navigation/routes';
import { useServiceRequestDraftStore } from '../store/ServiceRequestDraftStore';
import ProgressBar from '../components/ProgressBar';
import ExitRequestModal, { useExitServiceRequest } from '../components/ExitRequestModal';
import RadiusSlider, { DEFAULT_CUSTOMER_RADIUS_KM } from '../components/RadiusSlider';
import {
    getCategories,
    uploadServiceRequestPhoto,
    uploadServiceRequestVideo,
    reverseGeocode,
    getRadiusMap,
} from '../api/servicerequest_api';
import { getCurrentCoordinates } from '../utils/deviceLocation';
import { CalendarIcon, CheckIcon, ChevronLeftIcon, ChevronRightIcon, CloseIcon, HomeIcon, ImageIcon, LaptopIcon, LocateIcon, UploadIcon, WrenchIcon } from '../assets/icons';

// Colors are defined locally so this screen stays self-contained.
const COLORS = {
    background: '#F5F7FB',
    card: '#FFFFFF',
    cardBorder: '#E6EAF2',
    border: '#E3E8F2',
    inputBorder: '#CBD3E3',
    dashed: '#9AA7C2',
    text: '#0B1B4D',
    navy: '#0A1F7A',
    navyDark: '#0A1F7A',
    muted: '#5B6475',
    label: '#4A5368',
    placeholder: '#6B7385',
    blue: '#0057B8',
    blueTint: '#EAF1FB',
    chevron: '#8A93A6',
    segmentTrack: '#E6EBF4',
    disabledText: '#B5BCCB',
    error: '#B00020',
};
const GRADIENT = ['#0057B8', '#00897B'];

// Picks the icon for a category from its key/label (categories come from the backend).
const getCategoryIcon = (category) => {
    const text = `${category.key ?? ''} ${category.label ?? ''}`.toLowerCase();
    if (/\bit\b|computer|laptop|device|phone/.test(text)) return LaptopIcon;
    if (text.includes('home')) return HomeIcon;
    return WrenchIcon;
};


const CURRENT_STEP = 1;

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const MAX_PHOTOS = 4;
const MAX_VIDEOS = 1;
const MAX_MEDIA = MAX_PHOTOS + MAX_VIDEOS;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // keep in step with the server's video limit

// Preferred-appointment slots: hourly from 9:00 AM to 4:00 PM. Working hours end at 5:00 PM,
// so the last slot starts at 4:00 PM. Keep in step with TIME_SLOTS in ServiceProviderDashboard.js.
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

// Where the repair takes place. `value` is what travels in the draft / to the backend.
const SERVICE_LOCATION_TYPES = [
    { value: 'home', label: 'Home-based' },
    { value: 'shop', label: 'Shop-based' },
];

// 75 -> "1:15"
const formatDuration = (seconds) => {
    if (!seconds) return '';
    const total = Math.round(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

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

const formatAppointmentDate = ({ year, monthIndex, day }) => `${MONTH_NAMES[monthIndex].slice(0, 3)} ${day}, ${year}`;

const CreateServiceRequest = ({ navigation }) => {
    const draft = useServiceRequestDraftStore((state) => state);
    const setDraft = useServiceRequestDraftStore((state) => state.setDraft);
    const { isExitModalVisible, requestExit, continueRequest, cancelRequest } = useExitServiceRequest(navigation);
    const [showErrors, setShowErrors] = useState(false);
    const scrollRef = useRef(null);
    const sectionYRef = useRef({}); // y offset of each required section, used to scroll to the first error
    const locationAreaYRef = useRef(0);
    const [isRadiusModalVisible, setIsRadiusModalVisible] = useState(false);
    const [radiusPreviewKm, setRadiusPreviewKm] = useState(DEFAULT_CUSTOMER_RADIUS_KM);
    const [radiusMapUri, setRadiusMapUri] = useState(null);
    const [isRadiusMapLoading, setIsRadiusMapLoading] = useState(false);
    const radiusMapRequestRef = useRef(0);
    const searchRadiusKm = draft.searchRadiusKm ?? DEFAULT_CUSTOMER_RADIUS_KM;
    const [categories, setCategories] = useState([]);
    const [optionsStatus, setOptionsStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
    const [optionsError, setOptionsError] = useState(''); // why loading failed (shown under the retry hint)
    const [isLocating, setIsLocating] = useState(false);
    const today = new Date();
    const [isAppointmentModalVisible, setIsAppointmentModalVisible] = useState(false);
    const [viewedAppointmentYear, setViewedAppointmentYear] = useState(today.getFullYear());
    const [viewedAppointmentMonth, setViewedAppointmentMonth] = useState(today.getMonth());
    const [draftAppointmentDay, setDraftAppointmentDay] = useState(null);
    const [draftAppointmentTime, setDraftAppointmentTime] = useState(null);

    const confirmedDate = parseIsoDate(draft.preferredDate);
    const confirmedTimeLabel = APPOINTMENT_TIME_SLOTS.find((slot) => slot.value === draft.preferredTime)?.label ?? draft.preferredTime;
    const providerCategoryKeys = draft.providerCategoryKeys || [];
    const categoryOptions = draft.providerId
        ? categories.filter((category) => providerCategoryKeys.includes(category.key))
        : categories;
    const mediaItems = draft.mediaItems ?? [];
    const photoCount = mediaItems.filter((item) => item.type === 'photo').length;
    const videoCount = mediaItems.filter((item) => item.type === 'video').length;
    const isUploadingMedia = mediaItems.some((item) => item.status === 'uploading');
    const appointmentCalendarDays = getCalendarDays(viewedAppointmentYear, viewedAppointmentMonth);
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());

    const loadOptions = useCallback(async () => {
        setOptionsStatus('loading');
        setOptionsError('');
        try {
            setCategories(await getCategories());
            setOptionsStatus('ready');
        } catch (error) {
            setOptionsError(error?.message || String(error));
            setOptionsStatus('error');
        }
    }, []);

    useEffect(() => {
        loadOptions();
    }, [loadOptions]);

    // X button: ask "Do you still want to continue?" first (No = cancel the request and go home).
    const handleClose = () => {
        requestExit();
    };

    const handleSelectCategory = (categoryKey) => {
        setDraft({ categoryKey });
    };

    const handleSelectLocationType = (value) => {
        setDraft({ serviceLocationType: value });
    };

    //photos and videos
    const getMediaItems = () => useServiceRequestDraftStore.getState().mediaItems ?? [];

    const commitMedia = (items) => {
        const firstPhoto = items.find((item) => item.type === 'photo');
        setDraft({
            mediaItems: items,
            photoUri: firstPhoto?.uri ?? null,
            photoPath: firstPhoto?.path ?? null,
        });
    };

    const patchMedia = (id, changes) =>
        commitMedia(getMediaItems().map((item) => (item.id === id ? { ...item, ...changes } : item)));

    const handleRemoveMedia = (id) => {
        commitMedia(getMediaItems().filter((item) => item.id !== id));
    };

    const handleAddMedia = async () => {
        const current = getMediaItems();
        const currentPhotos = current.filter((item) => item.type === 'photo').length;
        const currentVideos = current.filter((item) => item.type === 'video').length;
        if (currentPhotos >= MAX_PHOTOS && currentVideos >= MAX_VIDEOS) {
            Alert.alert('Limit reached', `You can add up to ${MAX_PHOTOS} photos and ${MAX_VIDEOS} video.`);
            return;
        }

        // Only offer what still has room, so the picker doesn't show things we'd have to reject.
        const canAddPhoto = currentPhotos < MAX_PHOTOS;
        const canAddVideo = currentVideos < MAX_VIDEOS;
        const result = await launchImageLibrary({
            mediaType: canAddPhoto && canAddVideo ? 'mixed' : canAddPhoto ? 'photo' : 'video',
            selectionLimit: MAX_MEDIA - current.length,
            quality: 0.8,
            maxWidth: 1600,
            maxHeight: 1600,
        });
        if (result.didCancel) return;
        if (result.errorCode) {
            Alert.alert('Could not open your gallery', result.errorMessage || 'Please check permissions and try again.');
            return;
        }

        let photosLeft = MAX_PHOTOS - currentPhotos;
        let videosLeft = MAX_VIDEOS - currentVideos;
        let overLimit = 0;
        let tooLarge = 0;
        const accepted = [];
        (result.assets ?? []).forEach((asset) => {
            if (!asset?.uri) return;
            const isVideo = (asset.type || '').startsWith('video');
            if (isVideo) {
                if (videosLeft <= 0) { overLimit += 1; return; }
                if (asset.fileSize && asset.fileSize > MAX_VIDEO_BYTES) { tooLarge += 1; return; }
                videosLeft -= 1;
            } else {
                if (photosLeft <= 0) { overLimit += 1; return; }
                photosLeft -= 1;
            }
            accepted.push({ asset, isVideo });
        });

        if (overLimit > 0 || tooLarge > 0) {
            Alert.alert(
                'Some files were skipped',
                [
                    overLimit > 0 ? `You can add up to ${MAX_PHOTOS} photos and ${MAX_VIDEOS} video.` : null,
                    tooLarge > 0 ? `Videos must be under ${Math.round(MAX_VIDEO_BYTES / (1024 * 1024))} MB.` : null,
                ].filter(Boolean).join(' '),
            );
        }
        if (accepted.length === 0) return;

        const stamp = Date.now();
        const newItems = accepted.map(({ asset, isVideo }, index) => ({
            id: `${stamp}-${index}`,
            type: isVideo ? 'video' : 'photo',
            uri: asset.uri,
            duration: asset.duration ?? null,
            path: null,
            status: 'uploading',
        }));
        commitMedia([...getMediaItems(), ...newItems]);

        await Promise.all(
            accepted.map(async ({ asset, isVideo }, index) => {
                const { id } = newItems[index];
                try {
                    const { path } = await (isVideo ? uploadServiceRequestVideo(asset) : uploadServiceRequestPhoto(asset));
                    patchMedia(id, { path, status: 'ready' });
                } catch (error) {
                    handleRemoveMedia(id);
                    Alert.alert(isVideo ? 'Video upload failed' : 'Photo upload failed', error.message);
                }
            }),
        );
    };

    const loadRadiusMap = async (km) => {
        if (!draft.location) return;
        radiusMapRequestRef.current += 1;
        const requestId = radiusMapRequestRef.current;
        setIsRadiusMapLoading(true);
        try {
            const uri = await getRadiusMap({
                latitude: draft.location.latitude,
                longitude: draft.location.longitude,
                radiusKm: km,
            });
            if (requestId === radiusMapRequestRef.current) setRadiusMapUri(uri);
        } catch (error) {
            // Non-fatal: the slider still works; the circle just doesn't redraw.
        } finally {
            if (requestId === radiusMapRequestRef.current) setIsRadiusMapLoading(false);
        }
    };

    const handleOpenRadiusModal = () => {
        if (!draft.location) return;
        setRadiusPreviewKm(searchRadiusKm);
        setRadiusMapUri(null);
        setIsRadiusModalVisible(true);
        loadRadiusMap(searchRadiusKm);
    };

    const handleRadiusPreviewChange = (km) => {
        setRadiusPreviewKm(km);
        loadRadiusMap(km);
    };

    const handleConfirmRadius = () => {
        setDraft({ searchRadiusKm: radiusPreviewKm });
        setIsRadiusModalVisible(false);
    };

    const handleTurnOnLocation = async () => {
        if (isLocating) return;
        setIsLocating(true);
        try {
            const { latitude, longitude } = await getCurrentCoordinates();
            let address = null;
            let mapImageUri = null;
            try {
                ({ address, mapImageUri } = await reverseGeocode({ latitude, longitude }));
            } catch (geocodeError) {
            }
            setDraft({ location: { latitude, longitude, address, mapImageUri } });
        } catch (error) {
            if (error.message === 'LOCATION_PERMISSION_DENIED') {
                Alert.alert('Location permission needed', 'Allow location access so we can find service providers near you.');
            } else {
                Alert.alert('Could not get your location', 'Make sure location services are on and try again.');
            }
        } finally {
            setIsLocating(false);
        }
    };

    const handleOpenAppointmentPicker = () => {
        if (confirmedDate) {
            setViewedAppointmentYear(confirmedDate.year);
            setViewedAppointmentMonth(confirmedDate.monthIndex);
            setDraftAppointmentDay(confirmedDate.day);
            setDraftAppointmentTime(draft.preferredTime);
        } else {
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
    };

    const getFieldErrors = () => {
        const found = {};
        if (!draft.categoryKey) found.category = 'Please choose a category.';
        else if (draft.providerId && !providerCategoryKeys.includes(draft.categoryKey)) {
            found.category = 'Please choose one of this service provider\'s categories.';
        }
        if (!draft.description?.trim()) found.description = 'Please describe the problem.';
        if (isUploadingMedia) found.media = 'Please wait, your photos or video are still uploading.';
        if (!draft.preferredDate || !draft.preferredTime) found.appointment = 'Please choose a preferred date and time.';
        if (!draft.serviceLocationType) found.locationType = 'Please choose a service location type.';
        if (!draft.location) found.location = 'Please turn on your location so we can find providers near you.';
        return found;
    };
    const errors = showErrors ? getFieldErrors() : {};
    const hasErrors = Object.keys(errors).length > 0;

    // Top-to-bottom order of the sections, so the screen scrolls to the first one that needs attention.
    const SECTION_ORDER = ['category', 'description', 'media', 'appointment', 'locationType', 'location'];
    const getSectionY = (key) => {
        if (key === 'appointment' || key === 'locationType') return locationAreaYRef.current;
        if (key === 'location') return locationAreaYRef.current + (sectionYRef.current.location ?? 0);
        return sectionYRef.current[key];
    };
    const markSectionY = (key) => (event) => {
        sectionYRef.current[key] = event.nativeEvent.layout.y;
    };

    const handleNext = () => {
        const found = getFieldErrors();
        const firstInvalid = SECTION_ORDER.find((key) => found[key]);
        if (firstInvalid) {
            setShowErrors(true);
            const y = getSectionY(firstInvalid);
            if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(y - 12, 0), animated: true });
            return;
        }
        navigation.navigate(ROUTES.AI_DIAGNOSIS);
    };

    const renderCategoryButton = (category, containerStyle) => {
        const isSelected = category.key === draft.categoryKey;
        const CategoryIcon = getCategoryIcon(category);

        return (
            <Pressable
                key={category.key}
                style={[containerStyle, styles.categoryTile, isSelected && styles.categoryTileSelected]}
                onPress={() => handleSelectCategory(category.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
            >
                <CategoryIcon width={26} height={26} color={COLORS.blue} />
                <Text style={styles.categoryLabel} numberOfLines={2}>
                    {category.label}
                </Text>
                {isSelected ? (
                    <LinearGradient
                        colors={GRADIENT}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.categoryCheck}
                    >
                        <CheckIcon width={14} height={14} color="#FFFFFF" />
                    </LinearGradient>
                ) : null}
            </Pressable>
        );
    };

    const renderCategoryRows = () => {
        const rows = [];
        for (let i = 0; i < categoryOptions.length; i += 2) {
            const pair = categoryOptions.slice(i, i + 2);
            rows.push(
                pair.length === 2 ? (
                    <View key={pair[0].key} style={styles.categoryRow}>
                        {pair.map((category) => renderCategoryButton(category, styles.categoryHalf))}
                    </View>
                ) : (
                    renderCategoryButton(pair[0], styles.categoryFull)
                ),
            );
        }
        return rows;
    };

    const renderCategorySection = () => {
        if (optionsStatus === 'loading') {
            return <ActivityIndicator color={COLORS.blue} style={styles.optionsLoading} />;
        }
        if (optionsStatus === 'error') {
            return (
                <TouchableOpacity onPress={loadOptions} style={styles.optionsLoading}>
                    <Text style={styles.turnOnLocationText}>Couldn't load categories. Tap to retry.</Text>
                    {optionsError ? (
                        <Text style={styles.optionsErrorText}>{optionsError}</Text>
                    ) : null}
                </TouchableOpacity>
            );
        }
        if (draft.providerId && categoryOptions.length === 0) {
            return (
                <Text style={styles.providerCategoryNote}>
                    This service provider's categories could not be loaded. Go back and reopen their profile.
                </Text>
            );
        }
        return renderCategoryRows();
    };

    const renderMediaTile = (item) => (
        <View key={item.id} style={styles.mediaTile}>
            {item.type === 'photo' ? (
                <Image source={{ uri: item.uri }} style={styles.mediaThumb} />
            ) : (
                <View style={[styles.mediaThumb, styles.videoThumb]}>
                    <View style={styles.playTriangle} />
                    <Text style={styles.videoBadge}>
                        VIDEO{item.duration ? ` · ${formatDuration(item.duration)}` : ''}
                    </Text>
                </View>
            )}
            {item.status === 'uploading' && (
                <View style={styles.uploadOverlay}>
                    <ActivityIndicator color="#FFFFFF" />
                </View>
            )}
            <TouchableOpacity
                style={styles.mediaRemove}
                onPress={() => handleRemoveMedia(item.id)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
                <Text style={styles.mediaRemoveText}>×</Text>
            </TouchableOpacity>
        </View>
    );

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <ScrollView ref={scrollRef} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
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

                <Text style={styles.questionTitle}>What needs fixing?</Text>
                <Text style={styles.questionSubtitle}>
                    Pick a category and tell us what is going on. More detail means a better diagnosis.
                </Text>

                <Text style={styles.sectionLabel} onLayout={markSectionY('category')}>Category *</Text>
                {draft.providerId && providerCategoryKeys.length > 1 ? (
                    <Text style={styles.providerCategoryNote}>
                        The service provider you selected has {providerCategoryKeys.length} service categories. Please select one.
                    </Text>
                ) : null}
                <View style={styles.categoryList}>
                    {renderCategorySection()}
                    {errors.category ? <Text style={styles.errorText}>{errors.category}</Text> : null}
                </View>

                <Text style={styles.sectionLabel} onLayout={markSectionY('description')}>Describe the problem *</Text>
                <TextInput
                    style={[styles.problemInput, errors.description && styles.fieldInvalid]}
                    placeholder="e.g. Screen cracked"
                    placeholderTextColor={COLORS.placeholder}
                    value={draft.description}
                    onChangeText={(description) => setDraft({ description })}
                    accessibilityLabel="Describe the problem"
                    multiline
                />
                {errors.description ? <Text style={[styles.errorText, styles.errorTextAfterInput]}>{errors.description}</Text> : null}

                <Text style={styles.sectionLabel} onLayout={markSectionY('media')}>Photos & video (optional)</Text>
                {mediaItems.length === 0 ? (
                    <TouchableOpacity style={styles.uploadBox} onPress={handleAddMedia} activeOpacity={0.85}>
                        <View style={styles.iconBubble}>
                            <ImageIcon width={22} height={22} color={COLORS.blue} />
                        </View>
                        <View style={styles.uploadTextWrap}>
                            <Text style={styles.uploadText}>Upload photos or video</Text>
                            <Text style={styles.uploadHint}>
                                Up to {MAX_PHOTOS} photos and {MAX_VIDEOS} video
                            </Text>
                        </View>
                        <UploadIcon width={22} height={22} color={COLORS.blue} />
                    </TouchableOpacity>
                ) : (
                    <View style={styles.mediaSection}>
                        <View style={styles.mediaGrid}>
                            {mediaItems.map(renderMediaTile)}
                            {mediaItems.length < MAX_MEDIA && (
                                <TouchableOpacity style={styles.addTile} onPress={handleAddMedia} activeOpacity={0.85}>
                                    <UploadIcon width={22} height={22} color={COLORS.blue} />
                                    <Text style={styles.addTileText}>Add</Text>
                                </TouchableOpacity>
                            )}
                        </View>
                        <Text style={styles.uploadHint}>
                            {photoCount}/{MAX_PHOTOS} photos · {videoCount}/{MAX_VIDEOS} video
                        </Text>
                    </View>
                )}

                {errors.media ? <Text style={[styles.errorText, styles.errorTextAfterInput]}>{errors.media}</Text> : null}

                <Text style={styles.sectionTitle}>When and where</Text>
                <View
                    style={styles.locationAreaWrap}
                    onLayout={(event) => { locationAreaYRef.current = event.nativeEvent.layout.y; }}
                >
                    <TouchableOpacity
                        style={[styles.appointmentCard, errors.appointment && styles.fieldInvalid]}
                        onPress={handleOpenAppointmentPicker}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel="Preferred appointment"
                    >
                        <View style={styles.iconBubble}>
                            <CalendarIcon width={22} height={22} color={COLORS.blue} />
                        </View>
                        <View style={styles.appointmentTextWrap}>
                            <Text style={styles.appointmentTitle}>Preferred appointment *</Text>
                            <Text style={styles.appointmentSubtitle}>
                                {confirmedDate && draft.preferredTime
                                    ? `${formatAppointmentDate(confirmedDate)} · ${confirmedTimeLabel}`
                                    : 'Choose a date and time'}
                            </Text>
                        </View>
                        <ChevronRightIcon width={20} height={20} color={COLORS.chevron} />
                    </TouchableOpacity>
                    {errors.appointment ? <Text style={[styles.errorText, styles.errorTextAfterCard]}>{errors.appointment}</Text> : null}

                    <Text style={[styles.sectionLabel, styles.sectionLabelSpaced]}>Service location type *</Text>
                    <View style={[styles.segmented, errors.locationType && styles.fieldInvalid]} accessibilityRole="radiogroup">
                        {SERVICE_LOCATION_TYPES.map((type) => {
                            const isActive = type.value === draft.serviceLocationType;
                            return (
                                <TouchableOpacity
                                    key={type.value}
                                    style={[styles.segmentedOption, isActive && styles.segmentedOptionActive]}
                                    onPress={() => handleSelectLocationType(type.value)}
                                    accessibilityRole="radio"
                                    accessibilityState={{ selected: isActive }}
                                >
                                    <Text style={[styles.segmentedText, isActive && styles.segmentedTextActive]}>{type.label}</Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>
                    {errors.locationType ? <Text style={[styles.errorText, styles.errorTextAfterCard]}>{errors.locationType}</Text> : null}

                    <Text
                        style={[styles.sectionLabel, styles.sectionLabelSpaced]}
                        onLayout={markSectionY('location')}
                    >
                        Location *
                    </Text>
                    {draft.location ? (
                        <View>
                            <TouchableOpacity
                                activeOpacity={0.85}
                                onPress={handleOpenRadiusModal}
                                accessibilityRole="button"
                                accessibilityLabel="Set search radius on the map"
                            >
                                {draft.location.mapImageUri ? (
                                    <Image source={{ uri: draft.location.mapImageUri }} style={styles.locationImage} />
                                ) : (
                                    <View style={[styles.locationImage, styles.locationImagePlaceholder]}>
                                        <Text style={styles.locationImagePlaceholderText}>Tap to set your search area</Text>
                                    </View>
                                )}
                                <View style={styles.radiusBadge}>
                                    <Text style={styles.radiusBadgeText}>Search radius: {searchRadiusKm} km · Tap to change</Text>
                                </View>
                            </TouchableOpacity>
                            {draft.location.address ? (
                                <Text style={styles.locationAddressText}>{draft.location.address}</Text>
                            ) : null}
                            <TouchableOpacity
                                style={styles.linkButton}
                                onPress={handleTurnOnLocation}
                                disabled={isLocating}
                                accessibilityRole="button"
                            >
                                <LocateIcon width={18} height={18} color={COLORS.blue} />
                                <Text style={styles.linkButtonText}>{isLocating ? 'Updating…' : 'Update location'}</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <TouchableOpacity
                            style={styles.linkButton}
                            onPress={handleTurnOnLocation}
                            disabled={isLocating}
                            accessibilityRole="button"
                        >
                            {isLocating ? (
                                <ActivityIndicator color={COLORS.blue} />
                            ) : (
                                <>
                                    <LocateIcon width={18} height={18} color={COLORS.blue} />
                                    <Text style={styles.linkButtonText}>Turn on location</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    )}
                    {errors.location ? <Text style={[styles.errorText, styles.errorTextAfterLocation]}>{errors.location}</Text> : null}
                </View>
            </ScrollView>

            <View style={styles.footer}>
                {hasErrors ? (
                    <Text style={styles.footerErrorText}>Please fill in the required fields marked in red.</Text>
                ) : null}
                <TouchableOpacity onPress={handleNext} accessibilityRole="button">
                    <LinearGradient
                        colors={GRADIENT}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.nextButton}
                    >
                        <Text style={styles.nextButtonText}>Next</Text>
                    </LinearGradient>
                </TouchableOpacity>
            </View>

            <Modal
                visible={isRadiusModalVisible}
                transparent
                animationType="slide"
                onRequestClose={() => setIsRadiusModalVisible(false)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <View style={styles.sheetHandle} />
                        <View style={styles.sheetHeaderRow}>
                            <Text style={styles.modalTitle}>Search area</Text>
                            <TouchableOpacity
                                onPress={() => setIsRadiusModalVisible(false)}
                                style={styles.closeButton}
                                accessibilityRole="button"
                                accessibilityLabel="Close"
                            >
                                <CloseIcon width={22} height={22} color={COLORS.navy} />
                            </TouchableOpacity>
                        </View>
                        <Text style={styles.radiusModalHint}>
                            We'll recommend service providers within this distance from your location.
                        </Text>

                        <View style={styles.radiusMapWrap}>
                            {radiusMapUri || draft.location?.mapImageUri ? (
                                <Image
                                    source={{ uri: radiusMapUri || draft.location?.mapImageUri }}
                                    style={styles.radiusMapImage}
                                />
                            ) : (
                                <View style={[styles.radiusMapImage, styles.locationImagePlaceholder]}>
                                    <Text style={styles.locationImagePlaceholderText}>Map preview unavailable</Text>
                                </View>
                            )}
                            {isRadiusMapLoading ? (
                                <View style={styles.radiusMapLoading}>
                                    <ActivityIndicator color={COLORS.blue} />
                                </View>
                            ) : null}
                        </View>

                        <RadiusSlider label="Search radius" value={radiusPreviewKm} onChange={handleRadiusPreviewChange} />

                        <TouchableOpacity onPress={handleConfirmRadius} style={styles.confirmButtonWrap} accessibilityRole="button">
                            <LinearGradient
                                colors={GRADIENT}
                                start={{ x: 0, y: 0 }}
                                end={{ x: 1, y: 0 }}
                                style={styles.confirmButton}
                            >
                                <Text style={styles.confirmButtonText}>Confirm</Text>
                            </LinearGradient>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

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
                                    style={styles.monthArrow}
                                    accessibilityRole="button"
                                    accessibilityLabel="Previous month"
                                >
                                    <ChevronLeftIcon width={22} height={22} color={COLORS.navy} />
                                </TouchableOpacity>
                                <Text style={styles.calendarMonthYear}>
                                    {MONTH_NAMES[viewedAppointmentMonth]} {viewedAppointmentYear}
                                </Text>
                                <TouchableOpacity
                                    onPress={handleNextAppointmentMonth}
                                    style={styles.monthArrow}
                                    accessibilityRole="button"
                                    accessibilityLabel="Next month"
                                >
                                    <ChevronRightIcon width={22} height={22} color={COLORS.navy} />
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
                                    const isToday = day !== null
                                        && toIsoDate(viewedAppointmentYear, viewedAppointmentMonth, day) === todayIso;
                                    return (
                                        <TouchableOpacity
                                            key={`${index}-${day}`}
                                            disabled={isDisabled}
                                            style={styles.dayCell}
                                            onPress={() => handleSelectAppointmentDay(day)}
                                            accessibilityRole="button"
                                            accessibilityState={{ selected: isSelected, disabled: isDisabled }}
                                        >
                                            {isSelected ? (
                                                <LinearGradient
                                                    colors={GRADIENT}
                                                    start={{ x: 0, y: 0 }}
                                                    end={{ x: 1, y: 0 }}
                                                    style={styles.dayCircle}
                                                >
                                                    <Text style={[styles.dayCellText, styles.dayCellTextSelected]}>{day}</Text>
                                                </LinearGradient>
                                            ) : day !== null ? (
                                                <View style={[styles.dayCircle, isToday && styles.dayCircleToday]}>
                                                    <Text style={[styles.dayCellText, isDisabled && styles.dayCellTextDisabled]}>{day}</Text>
                                                </View>
                                            ) : null}
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            <View style={styles.timeHeader}>
                                <Text style={styles.selectTimeTitle}>
                                    {draftAppointmentDay === null
                                        ? 'Select a date'
                                        : new Date(viewedAppointmentYear, viewedAppointmentMonth, draftAppointmentDay)
                                            .toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                                </Text>
                            </View>
                            <View style={styles.timeSlotRow}>
                                {APPOINTMENT_TIME_SLOTS.map((slot) => {
                                    const isSelected = slot.value === draftAppointmentTime;
                                    const isDisabled = isSlotPast(slot);
                                    return (
                                        <TouchableOpacity
                                            key={slot.value}
                                            disabled={isDisabled}
                                            onPress={() => setDraftAppointmentTime(slot.value)}
                                            style={[styles.timeChip, isSelected && styles.timeChipSelected, isDisabled && styles.timeChipDisabled]}
                                            accessibilityRole="button"
                                            accessibilityState={{ selected: isSelected, disabled: isDisabled }}
                                        >
                                            <Text style={[styles.timeChipText, isSelected && styles.timeChipTextSelected]}>{slot.label}</Text>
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
    // 44px round icon button (meets the touch-target minimum).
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
    sectionTitle: {
        fontSize: 17,
        fontWeight: '700',
        color: COLORS.navy,
        marginTop: 22,
        marginBottom: 10,
    },
    sectionLabel: {
        fontSize: 12,
        fontWeight: '600',
        letterSpacing: 1,
        textTransform: 'uppercase',
        color: COLORS.label,
        marginBottom: 8,
    },
    sectionLabelSpaced: {
        marginTop: 18,
    },
    providerCategoryNote: {
        fontSize: 13,
        lineHeight: 18,
        color: COLORS.navy,
        marginBottom: 12,
    },
    categoryList: {
        marginBottom: 20,
    },
    categoryRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 10,
    },
    categoryHalf: {
        width: '48.5%',
    },
    categoryFull: {
        width: '100%',
        marginBottom: 10,
    },
    categoryTile: {
        minHeight: 84,
        padding: 12,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: COLORS.inputBorder,
        backgroundColor: COLORS.card,
        justifyContent: 'space-between',
    },
    categoryTileSelected: {
        borderColor: COLORS.blue,
        backgroundColor: COLORS.blueTint,
    },
    categoryLabel: {
        marginTop: 8,
        fontSize: 14,
        fontWeight: '600',
        color: COLORS.text,
    },
    categoryCheck: {
        position: 'absolute',
        top: 10,
        right: 10,
        width: 22,
        height: 22,
        borderRadius: 11,
        alignItems: 'center',
        justifyContent: 'center',
    },
    problemInput: {
        backgroundColor: COLORS.card,
        borderWidth: 1.5,
        borderColor: COLORS.inputBorder,
        borderRadius: 14,
        paddingHorizontal: 14,
        paddingVertical: 12,
        fontSize: 15,
        color: COLORS.text,
        minHeight: 96,
        textAlignVertical: 'top',
        marginBottom: 20,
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
    uploadBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.card,
        borderWidth: 1.5,
        borderStyle: 'dashed',
        borderColor: COLORS.dashed,
        borderRadius: 20,
        padding: 16,
        marginBottom: 20,
    },
    uploadTextWrap: {
        flex: 1,
    },
    uploadText: {
        fontSize: 15,
        fontWeight: '600',
        color: COLORS.text,
    },
    uploadHint: {
        fontSize: 13,
        color: COLORS.muted,
        marginTop: 2,
    },
    mediaSection: {
        marginBottom: 20,
    },
    mediaGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    mediaTile: {
        width: 92,
        height: 92,
        marginRight: 8,
        marginBottom: 8,
    },
    mediaThumb: {
        width: '100%',
        height: '100%',
        borderRadius: 14,
        resizeMode: 'cover',
    },
    videoThumb: {
        backgroundColor: '#1F2937',
        alignItems: 'center',
        justifyContent: 'center',
    },
    playTriangle: {
        width: 0,
        height: 0,
        borderTopWidth: 9,
        borderBottomWidth: 9,
        borderLeftWidth: 15,
        borderTopColor: 'transparent',
        borderBottomColor: 'transparent',
        borderLeftColor: '#FFFFFF',
        marginLeft: 4,
    },
    videoBadge: {
        position: 'absolute',
        left: 6,
        bottom: 5,
        fontSize: 10,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    mediaRemove: {
        position: 'absolute',
        top: 4,
        right: 4,
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: 'rgba(11, 27, 77, 0.75)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    mediaRemoveText: {
        color: '#FFFFFF',
        fontSize: 16,
        lineHeight: 18,
        fontWeight: '700',
    },
    addTile: {
        width: 92,
        height: 92,
        marginRight: 8,
        marginBottom: 8,
        borderWidth: 1.5,
        borderColor: COLORS.dashed,
        borderStyle: 'dashed',
        borderRadius: 14,
        backgroundColor: COLORS.card,
        alignItems: 'center',
        justifyContent: 'center',
    },
    addTileText: {
        fontSize: 13,
        fontWeight: '600',
        color: COLORS.blue,
        marginTop: 4,
    },
    uploadOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(0, 0, 0, 0.35)',
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
    },
    locationAreaWrap: {
        position: 'relative',
    },
    appointmentCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: COLORS.card,
        borderWidth: 1,
        borderColor: COLORS.cardBorder,
        borderRadius: 20,
        padding: 16,
        shadowColor: COLORS.navyDark,
        shadowOpacity: 0.05,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
        elevation: 1,
    },
    appointmentTextWrap: {
        flex: 1,
    },
    appointmentTitle: {
        fontSize: 13,
        color: COLORS.muted,
        marginBottom: 2,
    },
    appointmentSubtitle: {
        fontSize: 15,
        fontWeight: '600',
        color: COLORS.text,
    },
    segmented: {
        flexDirection: 'row',
        backgroundColor: COLORS.segmentTrack,
        borderRadius: 14,
        padding: 4,
        borderWidth: 1.5,
        borderColor: 'transparent',
    },
    segmentedOption: {
        flex: 1,
        height: 44,
        borderRadius: 11,
        alignItems: 'center',
        justifyContent: 'center',
    },
    segmentedOptionActive: {
        backgroundColor: COLORS.card,
        shadowColor: COLORS.navyDark,
        shadowOpacity: 0.15,
        shadowRadius: 4,
        shadowOffset: { width: 0, height: 1 },
        elevation: 2,
    },
    segmentedText: {
        fontSize: 14,
        fontWeight: '600',
        color: COLORS.label,
    },
    segmentedTextActive: {
        color: COLORS.navy,
    },
    locationImage: {
        width: '100%',
        height: 150,
        borderRadius: 16,
        resizeMode: 'cover',
    },
    locationImagePlaceholder: {
        backgroundColor: '#E4ECF2',
        alignItems: 'center',
        justifyContent: 'center',
    },
    locationImagePlaceholderText: {
        fontSize: 13,
        color: COLORS.muted,
    },
    radiusBadge: {
        position: 'absolute',
        left: 10,
        bottom: 10,
        backgroundColor: '#FFFFFF',
        borderRadius: 999,
        paddingHorizontal: 12,
        paddingVertical: 5,
        shadowColor: COLORS.navyDark,
        shadowOpacity: 0.18,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
        elevation: 3,
    },
    radiusBadgeText: {
        fontSize: 12,
        fontWeight: '600',
        color: COLORS.navy,
    },
    locationAddressText: {
        fontSize: 13,
        color: COLORS.muted,
        marginTop: 8,
    },
    linkButton: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        minHeight: 44,
    },
    linkButtonText: {
        fontSize: 14,
        color: COLORS.blue,
        fontWeight: '600',
        marginLeft: 6,
    },
    turnOnLocationText: {
        fontSize: 14,
        color: COLORS.blue,
        fontWeight: '600',
        textDecorationLine: 'underline',
    },
    optionsLoading: {
        paddingVertical: 16,
        alignItems: 'center',
    },
    optionsErrorText: {
        marginTop: 6,
        fontSize: 12,
        color: COLORS.error,
        textAlign: 'center',
        paddingHorizontal: 24,
    },
    fieldInvalid: {
        borderColor: COLORS.error,
    },
    errorText: {
        fontSize: 12,
        lineHeight: 16,
        color: COLORS.error,
    },
    // problemInput / uploads already carry a 20px bottom margin; pull the message up under the field.
    errorTextAfterInput: {
        marginTop: -14,
        marginBottom: 18,
    },
    errorTextAfterCard: {
        marginTop: 6,
    },
    errorTextAfterLocation: {
        marginTop: 6,
    },
    footer: {
        paddingHorizontal: 20,
        paddingTop: 14,
        paddingBottom: 24,
        borderTopWidth: 1,
        borderTopColor: COLORS.cardBorder,
        backgroundColor: COLORS.card,
    },
    footerErrorText: {
        fontSize: 13,
        color: COLORS.error,
        textAlign: 'center',
        marginBottom: 10,
    },
    nextButton: {
        height: 54,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    nextButtonText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '600',
    },
    // Bottom sheets (search area + appointment picker).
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
    radiusModalHint: {
        fontSize: 14,
        color: COLORS.muted,
        lineHeight: 20,
        marginBottom: 12,
    },
    radiusMapWrap: {
        marginBottom: 12,
    },
    radiusMapImage: {
        width: '100%',
        height: 220,
        borderRadius: 16,
        resizeMode: 'cover',
    },
    radiusMapLoading: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        borderRadius: 16,
        backgroundColor: 'rgba(255, 255, 255, 0.45)',
        alignItems: 'center',
        justifyContent: 'center',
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
        width: '14.28%',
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
        width: '14.28%',
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
    },
    dayCircle: {
        width: 38,
        height: 38,
        borderRadius: 19,
        alignItems: 'center',
        justifyContent: 'center',
    },
    dayCircleToday: {
        borderWidth: 2,
        borderColor: COLORS.blue,
    },
    dayCellText: {
        fontSize: 14,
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
        justifyContent: 'space-between',
        marginTop: 8,
        marginBottom: 8,
    },
    monthArrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    timeHeader: { marginTop: 14 },
    selectTimeTitle: { fontSize: 15, fontWeight: '700', color: COLORS.text },
    timeChip: {
        width: '23.5%',
        height: 44,
        marginBottom: 8,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    timeChipSelected: { borderWidth: 2, borderColor: COLORS.navy, backgroundColor: COLORS.blueTint },
    timeChipDisabled: { opacity: 0.4 },
    timeChipText: { fontSize: 12, fontWeight: '600', color: COLORS.text },
    timeChipTextSelected: { color: COLORS.navy },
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

export default CreateServiceRequest;