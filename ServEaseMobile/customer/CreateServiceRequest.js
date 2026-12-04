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

/* ============================================================================
 * CreateServiceRequest (step 1 of 4)
 * ----------------------------------------------------------------------------
 * Collects the request details into the shared draft store
 * (store/serviceRequestDraftStore.js) so every later screen —
 * AIDiagnosis -> AIResult -> RecommendServiceProvider -> SubmitServiceRequest —
 * can read them. Nothing is written to SERVICE_REQUEST yet; that happens once
 * the customer picks a provider (RecommendServiceProvider) or marks the problem
 * solved by the AI suggestions (AIResult).
 *
 * Backend data used here:
 *   GET  /categories                  -> category buttons
 *   POST /service-requests/photos     -> uploads each chosen photo, returns its storage path
 *   POST /service-requests/videos     -> uploads the chosen video, returns its storage path
 *   GET  /location/reverse-geocode    -> address + map thumbnail for the coordinates
 *
 * Media: up to MAX_PHOTOS photos and MAX_VIDEOS video. They live in draft.mediaItems
 * ([{ id, type: 'photo'|'video', uri, path, duration, status }]); the first uploaded photo is
 * also mirrored to draft.photoUri / draft.photoPath so existing consumers keep working.
 *
 * Preferred-time pills are built locally (hourly, 9:00 AM - 4:00 PM).
 *
 * Service Location Type (Home-based / Shop-based) is picked from a dropdown next to the
 * Preferred Appointment box and stored in draft.serviceLocationType ('home' | 'shop').
 * The backend field it should map to is up to you (e.g. SERVICE_REQUEST.service_location_type).
 *
 * Preferred Appointment is the customer's stated preference
 * (SERVICE_REQUEST.preferred_date / preferred_time). It is distinct from the
 * submission timestamp and from the appointment confirmed later in RequestDetails.js.
 * ========================================================================== */

const CURRENT_STEP = 1;

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAY_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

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
const LOCATION_OPTION_HEIGHT = 44;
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

// Pads the leading cells with `null` so day 1 lands under the correct weekday
// column. Worth extracting into one shared `CalendarPicker` along with
// RequestDetails.js's calendar.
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

// "Sep 24, 2026" — for display in the field once a date is picked.
const formatAppointmentDate = ({ year, monthIndex, day }) => `${MONTH_NAMES[monthIndex].slice(0, 3)} ${day}, ${year}`;

const CreateServiceRequest = ({ navigation }) => {
    // The draft lives in the shared store, so going back from a later step keeps what was typed.
    const draft = useServiceRequestDraftStore((state) => state);
    const setDraft = useServiceRequestDraftStore((state) => state.setDraft);
    const { isExitModalVisible, requestExit, continueRequest, cancelRequest } = useExitServiceRequest(navigation);

    // Required-field validation. Nothing is shown until the customer taps Next once; after that the
    // errors are re-derived from the draft on every render, so each one clears as soon as it is fixed.
    const [showErrors, setShowErrors] = useState(false);
    const scrollRef = useRef(null);
    const sectionYRef = useRef({}); // y offset of each required section, used to scroll to the first error
    const locationAreaYRef = useRef(0);

    // Search area: tapping the map opens a modal where the customer slides how far (km) from
    // their location to look for providers. The map redraws the circle on release, and the
    // choice is saved on the draft (draft.searchRadiusKm) when they confirm.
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
    const [isLocationTypeOpen, setIsLocationTypeOpen] = useState(false);
    // Measured sizes of the row and the dropdown box, so the menu can float right under the box.
    const [typeRowLayout, setTypeRowLayout] = useState(null);
    const [typeBoxLayout, setTypeBoxLayout] = useState(null);

    // Preferred appointment picker.
    // `viewed*` is which month the grid is showing (moves as the customer taps ‹ ›).
    // The committed appointment is draft.preferredDate / draft.preferredTime.
    // `draftAppointment*` holds the in-progress pick while the modal is open, so
    // closing without confirming never overwrites an already-confirmed appointment.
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
    // Room the floating menu needs below the row (option height x options + gap). Only applied while
    // it is open, and only matters when there is no map yet (the map already makes the area taller).
    const dropdownMinHeight = (typeRowLayout?.height ?? 62) + 4 + SERVICE_LOCATION_TYPES.length * LOCATION_OPTION_HEIGHT + 4;
    const selectedLocationType = SERVICE_LOCATION_TYPES.find((type) => type.value === draft.serviceLocationType) ?? null;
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
            // Kept on screen (not just the console) so connection problems can be
            // diagnosed on a physical device without a logcat setup.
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
        setIsLocationTypeOpen(false);
    };

    // --- Media (photos + video) -------------------------------------------------------------
    // Always read/write through the store so overlapping uploads never clobber each other.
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
            // The server rejects images over 5 MB; resizing on the device keeps phone photos under that.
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

        // Show local previews right away, then upload. The uploaded storage path (not the local
        // URI) is what travels to SERVICE_REQUEST_ATTACHMENT.file_url.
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
        // Ignore a slow response if the slider has moved on since.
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
            // Raw latitude/longitude are kept — they map to SERVICE_REQUEST.latitude/longitude
            // and RecommendServiceProvider needs them to sort providers by distance.
            const { latitude, longitude } = await getCurrentCoordinates();
            let address = null;
            let mapImageUri = null;
            try {
                ({ address, mapImageUri } = await reverseGeocode({ latitude, longitude }));
            } catch (geocodeError) {
                // Non-fatal: coordinates alone are enough to continue.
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
        // Re-open on whatever was last confirmed (or the current month if nothing is picked).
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
        // This is the customer's PREFERRED slot, not a confirmed one — it travels with the
        // draft and lands in SERVICE_REQUEST.preferred_date / preferred_time on submit.
        setDraft({
            preferredDate: toIsoDate(viewedAppointmentYear, viewedAppointmentMonth, draftAppointmentDay),
            preferredTime: draftAppointmentTime,
        });
        setIsAppointmentModalVisible(false);
    };

    // Every required field of this step. Photos & video are optional, but uploads still in progress
    // block Next so a half-uploaded attachment is never lost.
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
        // Everything collected here is already in the draft store; AIDiagnosis reads it from there.
        navigation.navigate(ROUTES.AI_DIAGNOSIS);
    };

    const renderCategoryButton = (category, containerStyle) => {
        // Every category is a gradient pill (matches the design). The selected one is
        // marked with a navy ring around it; the ring is always reserved (transparent
        // when not selected) so selecting never shifts the layout.
        const isSelected = category.key === draft.categoryKey;

        return (
            <Pressable
                key={category.key}
                style={[containerStyle, styles.categoryRing, isSelected && styles.categoryRingSelected]}
                onPress={() => handleSelectCategory(category.key)}
            >
                <LinearGradient
                    colors={['#0255AF', '#04A5A5']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.categoryButton}
                >
                    <Text
                        style={styles.categoryButtonText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.8}
                    >
                        {category.label}
                    </Text>
                </LinearGradient>
            </Pressable>
        );
    };

    // Two half-width buttons per row; a leftover odd one gets a full-width row.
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
            return <ActivityIndicator color="#0255AF" style={styles.optionsLoading} />;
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
            <ScrollView ref={scrollRef} contentContainerStyle={styles.scrollContent}>
                <View style={styles.headerRow}>
                    <Text style={styles.headerTitle}>Creating Service Request</Text>
                    <TouchableOpacity onPress={handleClose} style={styles.closeButton}>
                        <Image source={require('../assets/icon_close.png')} style={styles.closeIcon} />
                    </TouchableOpacity>
                </View>

                <ProgressBar currentStep={CURRENT_STEP} />

                <Text style={styles.questionTitle}>What needs fixing?</Text>
                <Text style={styles.questionSubtitle}>
                    Pick a category and tell us what's going on — the more detail, the better the diagnosis.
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

                <Text style={styles.sectionLabel} onLayout={markSectionY('description')}>Describe the Problem *</Text>
                <TextInput
                    style={[styles.problemInput, errors.description && styles.fieldInvalid]}
                    placeholder="e.g. Screen cracked"
                    placeholderTextColor="#999999"
                    value={draft.description}
                    onChangeText={(description) => setDraft({ description })}
                    multiline
                />
                {errors.description ? <Text style={[styles.errorText, styles.errorTextAfterInput]}>{errors.description}</Text> : null}

                <Text style={styles.sectionLabel} onLayout={markSectionY('media')}>Photos & Video (optional)</Text>
                {mediaItems.length === 0 ? (
                    <TouchableOpacity style={styles.uploadBox} onPress={handleAddMedia} activeOpacity={0.85}>
                        <Image source={require('../assets/icon_upload.png')} style={styles.uploadIcon} />
                        <Text style={styles.uploadText}>Upload Photos or Video</Text>
                        <Text style={styles.uploadHint}>
                            Up to {MAX_PHOTOS} photos and {MAX_VIDEOS} video
                        </Text>
                    </TouchableOpacity>
                ) : (
                    <View style={styles.mediaSection}>
                        <View style={styles.mediaGrid}>
                            {mediaItems.map(renderMediaTile)}
                            {mediaItems.length < MAX_MEDIA && (
                                <TouchableOpacity style={styles.addTile} onPress={handleAddMedia} activeOpacity={0.85}>
                                    <Image source={require('../assets/icon_upload.png')} style={styles.addTileIcon} />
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

                {/* One wrapper around the row and the Location section: the dropdown menu floats over the
                    map inside it (absolute), so opening it moves nothing. Keeping the menu inside this
                    wrapper's bounds is also what keeps its options tappable on Android. */}
                <View
                    style={[styles.locationAreaWrap, isLocationTypeOpen && { minHeight: dropdownMinHeight }]}
                    onLayout={(event) => { locationAreaYRef.current = event.nativeEvent.layout.y; }}
                >
                <View style={styles.appointmentRow} onLayout={(event) => setTypeRowLayout(event.nativeEvent.layout)}>
                    <TouchableOpacity
                        style={[styles.appointmentBox, errors.appointment && styles.fieldInvalid]}
                        onPress={handleOpenAppointmentPicker}
                        activeOpacity={0.85}
                    >
                        <Image source={require('../assets/icon_calendar.png')} style={styles.calendarIcon} />
                        <View style={styles.appointmentTextWrap}>
                            <Text style={styles.appointmentTitle}>Preferred Appointment *</Text>
                            <Text style={styles.appointmentSubtitle}>
                                {confirmedDate && draft.preferredTime
                                    ? `${formatAppointmentDate(confirmedDate)} · ${confirmedTimeLabel}`
                                    : 'Choose a date and time'}
                            </Text>
                        </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.locationTypeBox, errors.locationType && styles.fieldInvalid]}
                        onLayout={(event) => setTypeBoxLayout(event.nativeEvent.layout)}
                        onPress={() => setIsLocationTypeOpen((open) => !open)}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel="Service location type"
                    >
                        <Text style={[styles.locationTypeText, !selectedLocationType && styles.locationTypePlaceholder]}>
                            {selectedLocationType ? selectedLocationType.label : 'Service Location Type *'}
                        </Text>
                        <Text style={[styles.locationTypeChevron, isLocationTypeOpen && styles.locationTypeChevronOpen]}>›</Text>
                    </TouchableOpacity>
                </View>
                <View style={styles.rowErrorWrap}>
                    {errors.appointment ? <Text style={styles.errorText}>{errors.appointment}</Text> : null}
                    {errors.locationType ? <Text style={styles.errorText}>{errors.locationType}</Text> : null}
                </View>

                <Text style={styles.sectionLabel} onLayout={markSectionY('location')}>Location *</Text>
                {draft.location ? (
                    <View>
                        {/* Tap the map to set the search radius. */}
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
                        <TouchableOpacity onPress={handleTurnOnLocation} disabled={isLocating}>
                            <Text style={styles.turnOnLocationText}>{isLocating ? 'Updating…' : 'Update location'}</Text>
                        </TouchableOpacity>
                    </View>
                ) : (
                    <TouchableOpacity onPress={handleTurnOnLocation} disabled={isLocating}>
                        {isLocating ? (
                            <ActivityIndicator color="#0255AF" />
                        ) : (
                            <Text style={styles.turnOnLocationText}>Turn on location</Text>
                        )}
                    </TouchableOpacity>
                )}
                {errors.location ? <Text style={[styles.errorText, styles.errorTextAfterLocation]}>{errors.location}</Text> : null}

                {isLocationTypeOpen && typeRowLayout && typeBoxLayout ? (
                    <>
                        {/* Tapping anywhere else in this area closes the menu. */}
                        <Pressable style={styles.locationTypeBackdrop} onPress={() => setIsLocationTypeOpen(false)} />
                        <View
                            style={[
                                styles.locationTypeMenu,
                                { left: typeBoxLayout.x, width: typeBoxLayout.width, top: typeRowLayout.height + 4 },
                            ]}
                        >
                            {SERVICE_LOCATION_TYPES.map((type, index) => (
                                <TouchableOpacity
                                    key={type.value}
                                    style={[styles.locationTypeOption, index > 0 && styles.locationTypeOptionDivider]}
                                    onPress={() => handleSelectLocationType(type.value)}
                                >
                                    <Text
                                        style={[
                                            styles.locationTypeOptionText,
                                            type.value === draft.serviceLocationType && styles.locationTypeOptionTextSelected,
                                        ]}
                                    >
                                        {type.label}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    </>
                ) : null}
                </View>
            </ScrollView>

            <View style={styles.footer}>
                {hasErrors ? (
                    <Text style={styles.footerErrorText}>Please fill in the required fields marked in red.</Text>
                ) : null}
                <TouchableOpacity onPress={handleNext}>
                    <LinearGradient
                        colors={['#0255AF', '#04A5A5']}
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
                animationType="fade"
                onRequestClose={() => setIsRadiusModalVisible(false)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <TouchableOpacity onPress={() => setIsRadiusModalVisible(false)} style={styles.modalCloseButton}>
                            <Image source={require('../assets/icon_close.png')} style={styles.modalCloseIcon} />
                        </TouchableOpacity>

                        <Text style={styles.modalTitle}>Search Area</Text>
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
                                    <ActivityIndicator color="#0255AF" />
                                </View>
                            ) : null}
                        </View>

                        <RadiusSlider label="Search radius" value={radiusPreviewKm} onChange={handleRadiusPreviewChange} />

                        <TouchableOpacity onPress={handleConfirmRadius} style={styles.confirmButtonWrap}>
                            <LinearGradient
                                colors={['#0255AF', '#04A5A5']}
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
                animationType="fade"
                onRequestClose={handleCloseAppointmentPicker}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <TouchableOpacity onPress={handleCloseAppointmentPicker} style={styles.modalCloseButton}>
                            <Image source={require('../assets/icon_close.png')} style={styles.modalCloseIcon} />
                        </TouchableOpacity>

                        <ScrollView showsVerticalScrollIndicator={false}>
                        <Text style={styles.modalTitle}>Preferred Appointment</Text>

                        <Text style={styles.modalSectionLabel}>Select Date</Text>
                        <View style={styles.calendarCard}>
                            <View style={styles.calendarHeaderRow}>
                                <TouchableOpacity onPress={handlePrevAppointmentMonth} style={styles.calendarArrowButton}>
                                    <Text style={styles.calendarArrow}>‹</Text>
                                </TouchableOpacity>
                                <Text style={styles.calendarMonthYear}>
                                    {MONTH_NAMES[viewedAppointmentMonth].slice(0, 3)} {viewedAppointmentYear}
                                </Text>
                                <TouchableOpacity onPress={handleNextAppointmentMonth} style={styles.calendarArrowButton}>
                                    <Text style={styles.calendarArrow}>›</Text>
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
                        </View>

                        <Text style={styles.modalSectionLabel}>Select Time</Text>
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
                                                colors={['#0255AF', '#04A5A5']}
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
                        >
                            <LinearGradient
                                colors={['#0255AF', '#04A5A5']}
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
        backgroundColor: '#FFFFFF',
    },
    scrollContent: {
        paddingHorizontal: 24,
        paddingTop: 16,
        paddingBottom: 24,
    },
    headerRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 16,
    },
    headerTitle: {
        fontSize: 20,
        fontWeight: '800',
        color: '#1B2A8C',
    },
    closeButton: {
        borderWidth: 1,
        borderColor: '#E0E0E0',
        borderRadius: 8,
        padding: 6,
    },
    closeIcon: {
        width: 16,
        height: 16,
        resizeMode: 'contain',
    },
    questionTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: '#1B2A8C',
        marginBottom: 6,
    },
    questionSubtitle: {
        fontSize: 13,
        color: '#666666',
        lineHeight: 18,
        marginBottom: 20,
    },
    sectionLabel: {
        fontSize: 13,
        fontWeight: '700',
        color: '#333333',
        marginBottom: 10,
    },
    providerCategoryNote: {
        fontSize: 12,
        lineHeight: 17,
        color: '#1B2A8C',
        marginBottom: 12,
    },
    categoryList: {
        marginBottom: 20,
    },
    categoryRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginBottom: 12,
    },
    categoryHalf: {
        width: '48%',
    },
    categoryFull: {
        width: '100%',
    },
    categoryRing: {
        borderWidth: 2,
        borderColor: 'transparent',
        borderRadius: 14,
    },
    categoryRingSelected: {
        borderColor: '#1B2A8C',
    },
    categoryButton: {
        // Fixed height so every category button is the same size, whatever its label length.
        height: 48,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: '#B8C4D6',
        paddingHorizontal: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    categoryButtonText: {
        fontSize: 13,
        color: '#FFFFFF',
        fontWeight: '500',
        textAlign: 'center',
    },
    problemInput: {
        borderWidth: 1,
        borderColor: '#E0E0E0',
        borderRadius: 10,
        padding: 14,
        fontSize: 14,
        color: '#333333',
        minHeight: 80,
        textAlignVertical: 'top',
        marginBottom: 20,
    },
    uploadBox: {
        borderWidth: 1,
        borderColor: '#E0E0E0',
        borderRadius: 10,
        minHeight: 100,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 20,
    },
    uploadIcon: {
        width: 32,
        height: 32,
        resizeMode: 'contain',
        marginBottom: 8,
    },
    uploadHint: {
        fontSize: 11,
        color: '#999999',
        marginTop: 4,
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
        borderRadius: 10,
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
        fontSize: 9,
        fontWeight: '700',
        color: '#FFFFFF',
    },
    mediaRemove: {
        position: 'absolute',
        top: 4,
        right: 4,
        width: 22,
        height: 22,
        borderRadius: 11,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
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
        borderWidth: 1,
        borderColor: '#C9C9C9',
        borderStyle: 'dashed',
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    addTileIcon: {
        width: 22,
        height: 22,
        resizeMode: 'contain',
        marginBottom: 4,
    },
    addTileText: {
        fontSize: 12,
        color: '#666666',
    },
    uploadText: {
        fontSize: 13,
        color: '#666666',
    },
    uploadedImage: {
        width: '100%',
        height: 140,
        borderRadius: 10,
        resizeMode: 'cover',
    },
    locationImage: {
        width: '100%',
        height: 110,
        borderRadius: 10,
        resizeMode: 'cover',
    },
    locationImagePlaceholder: {
        backgroundColor: '#EEF2F7',
        alignItems: 'center',
        justifyContent: 'center',
    },
    locationImagePlaceholderText: {
        fontSize: 12,
        color: '#777777',
    },
    radiusBadge: {
        position: 'absolute',
        left: 8,
        bottom: 8,
        backgroundColor: 'rgba(255, 255, 255, 0.92)',
        borderRadius: 12,
        paddingHorizontal: 10,
        paddingVertical: 4,
    },
    radiusBadgeText: {
        fontSize: 11,
        fontWeight: '600',
        color: '#0255AF',
    },
    radiusModalHint: {
        fontSize: 12,
        color: '#666666',
        textAlign: 'center',
        marginBottom: 12,
    },
    radiusMapWrap: {
        marginBottom: 12,
    },
    radiusMapImage: {
        width: '100%',
        height: 220,
        borderRadius: 10,
        resizeMode: 'cover',
    },
    radiusMapLoading: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        borderRadius: 10,
        backgroundColor: 'rgba(255, 255, 255, 0.45)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    turnOnLocationText: {
        fontSize: 14,
        color: '#0255AF',
        fontWeight: '600',
        textDecorationLine: 'underline',
    },
    appointmentRow: {
        flexDirection: 'row',
        alignItems: 'stretch',
        marginBottom: 6,
    },
    // Holds the appointment / location-type error lines; 6 + 8 + 6 keeps the old 20px gap when empty.
    rowErrorWrap: {
        minHeight: 8,
        marginBottom: 6,
    },
    locationAreaWrap: {
        position: 'relative',
    },
    locationTypeBackdrop: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 10,
    },
    appointmentBox: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: '#E0E0E0',
        borderRadius: 10,
        paddingVertical: 12,
        paddingHorizontal: 10,
        marginRight: 10,
    },
    calendarIcon: {
        width: 22,
        height: 22,
        resizeMode: 'contain',
        tintColor: '#204C96',
        marginRight: 8,
    },
    locationTypeBox: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderWidth: 1,
        borderColor: '#E0E0E0',
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 12,
    },
    locationTypeText: {
        // Wraps onto a second line when needed so the whole label always shows (no truncation).
        flex: 1,
        fontSize: 12,
        lineHeight: 16,
        color: '#111111',
        marginRight: 8,
    },
    locationTypePlaceholder: {
        color: '#777777',
    },
    locationTypeChevron: {
        // Fixed width so the rotated chevron keeps its own space and can't run into the label.
        width: 16,
        flexShrink: 0,
        textAlign: 'center',
        fontSize: 20,
        lineHeight: 20,
        color: '#333333',
        transform: [{ rotate: '90deg' }],
    },
    locationTypeChevronOpen: {
        transform: [{ rotate: '-90deg' }],
    },
    locationTypeMenu: {
        // Floats over the map under the dropdown box (left/top/width are set from its measured layout).
        position: 'absolute',
        zIndex: 20,
        elevation: 8,
        shadowColor: '#000000',
        shadowOpacity: 0.12,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
        borderWidth: 1,
        borderColor: '#E0E0E0',
        borderRadius: 10,
        backgroundColor: '#FFFFFF',
        overflow: 'hidden',
    },
    locationTypeOption: {
        minHeight: LOCATION_OPTION_HEIGHT,
        justifyContent: 'center',
        paddingHorizontal: 12,
    },
    locationTypeOptionDivider: {
        borderTopWidth: 1,
        borderTopColor: '#EEEEEE',
    },
    locationTypeOptionText: {
        fontSize: 12,
        color: '#333333',
    },
    locationTypeOptionTextSelected: {
        color: '#0255AF',
        fontWeight: '700',
    },
    appointmentTextWrap: {
        flex: 1,
    },
    appointmentTitle: {
        fontSize: 14,
        fontWeight: '700',
        color: '#111111',
        marginBottom: 2,
    },
    appointmentSubtitle: {
        fontSize: 12,
        color: '#777777',
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(20, 24, 40, 0.55)',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 20,
    },
    modalCard: {
        maxHeight: '92%',
        width: '100%',
        maxWidth: 420,
        backgroundColor: '#FFFFFF',
        borderRadius: 16,
        padding: 20,
    },
    modalCloseButton: {
        alignSelf: 'flex-end',
        marginBottom: 4,
    },
    modalCloseIcon: {
        width: 16,
        height: 16,
        resizeMode: 'contain',
    },
    modalTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: '#111111',
        textAlign: 'center',
        marginBottom: 6,
    },
    modalSubtitle: {
        fontSize: 12,
        color: '#666666',
        textAlign: 'center',
        lineHeight: 17,
        marginBottom: 16,
    },
    modalSectionLabel: {
        fontSize: 13,
        fontWeight: '700',
        color: '#333333',
        marginBottom: 8,
    },
    calendarCard: {
        backgroundColor: '#F1F2F5',
        borderRadius: 12,
        padding: 12,
        marginBottom: 18,
    },
    calendarHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 10,
    },
    calendarArrowButton: {
        width: 26,
        height: 26,
        alignItems: 'center',
        justifyContent: 'center',
    },
    calendarArrow: {
        fontSize: 18,
        color: '#333333',
        fontWeight: '700',
    },
    calendarMonthYear: {
        fontSize: 13,
        fontWeight: '700',
        color: '#111111',
    },
    weekdayRow: {
        flexDirection: 'row',
        marginBottom: 6,
    },
    weekdayLabel: {
        flex: 1,
        textAlign: 'center',
        fontSize: 11,
        color: '#999999',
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
        borderRadius: 8,
        marginBottom: 2,
    },
    dayCellSelected: {
        backgroundColor: '#204C96',
    },
    dayCellText: {
        fontSize: 12,
        color: '#333333',
    },
    dayCellTextSelected: {
        color: '#FFFFFF',
        fontWeight: '700',
    },
    timeSlotRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginBottom: 20,
    },
    timeSlotPill: {
        borderRadius: 18,
        paddingHorizontal: 14,
        paddingVertical: 8,
        marginRight: 8,
        marginBottom: 10,
    },
    timeSlotPillDisabled: {
        backgroundColor: '#F4F4F4',
        borderColor: '#EEEEEE',
    },
    timeSlotTextDisabled: {
        color: '#BBBBBB',
    },
    timeSlotPillInactive: {
        borderWidth: 1,
        borderColor: '#DDDDDD',
        backgroundColor: '#FFFFFF',
    },
    timeSlotText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#333333',
    },
    timeSlotTextSelected: {
        fontSize: 12,
        fontWeight: '600',
        color: '#FFFFFF',
    },
    confirmButtonWrap: {
        alignSelf: 'flex-end',
    },
    confirmButton: {
        borderRadius: 10,
        paddingHorizontal: 24,
        paddingVertical: 11,
        alignItems: 'center',
    },
    confirmButtonDisabled: {
        opacity: 0.5,
    },
    confirmButtonText: {
        fontSize: 13,
        color: '#FFFFFF',
        fontWeight: '700',
    },
    footer: {
        paddingHorizontal: 24,
        paddingVertical: 16,
        borderTopWidth: 1,
        borderTopColor: '#E0E0E0',
        backgroundColor: '#FFFFFF',
    },
    nextButton: {
        borderRadius: 12,
        paddingVertical: 15,
        alignItems: 'center',
    },
    nextButtonText: {
        color: '#FFFFFF',
        fontSize: 16,
        fontWeight: '700',
    },
    optionsLoading: {
        paddingVertical: 16,
        alignItems: 'center',
    },
    uploadOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(0, 0, 0, 0.35)',
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    locationAddressText: {
        fontSize: 12,
        color: '#555555',
        marginBottom: 8,
    },
    optionsErrorText: {
        marginTop: 6,
        fontSize: 11,
        color: '#B00020',
        textAlign: 'center',
        paddingHorizontal: 24,
    },
    dayCellTextDisabled: {
        color: '#CCCCCC',
    },
    fieldInvalid: {
        borderColor: '#B00020',
    },
    errorText: {
        fontSize: 11,
        lineHeight: 15,
        color: '#B00020',
    },
    // problemInput / uploads already carry a 20px bottom margin; pull the message up under the field.
    errorTextAfterInput: {
        marginTop: -14,
        marginBottom: 18,
    },
    errorTextAfterLocation: {
        marginTop: 6,
    },
    footerErrorText: {
        fontSize: 12,
        color: '#B00020',
        textAlign: 'center',
        marginBottom: 10,
    },
});

export default CreateServiceRequest;