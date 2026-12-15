import React, { useEffect, useState } from 'react';
import {
    View,
    Image,
    Text,
    TouchableOpacity,
    ScrollView,
    StyleSheet,
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Platform,
    TextInput,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { launchImageLibrary } from 'react-native-image-picker';
import {
    getProviderJob,
    updateJobStatus,
    MAX_UPDATE_ATTACHMENTS,
} from '../api/providerWork_api';
import { CameraIcon, XIcon, ChevronLeftIcon } from '../assets/icons';

// ---- Shared look (kept local so this screen is self-contained) ----
// Design tokens from the improved ServEase UI (Service Provider screens).
const P = {
    bg: '#F5F7FB',
    surface: '#FFFFFF',
    ink: '#0B1B4D',
    navy: '#0A1F7A',
    blue: '#0057B8',
    teal: '#00897B',
    muted: '#5B6475',
    label: '#4A5368',
    border: '#E6EAF2',
    borderStrong: '#CBD3E3',
    divider: '#EEF1F6',
    tint: '#EAF1FB',
    tintInk: '#1A3A6B',
    greenBg: '#E3F6EA', greenInk: '#176B3A', green: '#2E9E57',
    blueBg: '#E6EFFD', blueInk: '#1A4FA3',
    amberBg: '#FFF1D6', amberInk: '#8A5300', amberSoft: '#FFF8E6', amberBorder: '#F0DDA8',
    redBg: '#FDECEA', redInk: '#B3261E', redBorder: '#F0C4C0',
    gradient: ['#0057B8', '#00897B'],
};

// Tone -> chip colours.
const TONES = {
    blue: { bg: P.blueBg, fg: P.blueInk },
    green: { bg: P.greenBg, fg: P.greenInk },
    amber: { bg: P.amberBg, fg: P.amberInk },
    red: { bg: P.redBg, fg: P.redInk },
    muted: { bg: '#F1F3F8', fg: P.muted },
};

const Chip = ({ label, tone = 'blue', style }) => {
    if (!label) return null;
    const t = TONES[tone] || TONES.blue;
    return (
        <View style={[ui.chip, { backgroundColor: t.bg }, style]}>
            <Text style={[ui.chipText, { color: t.fg }]} numberOfLines={1}>{label}</Text>
        </View>
    );
};

const BackButton = ({ onPress, label = 'Go back', icon: Icon = ChevronLeftIcon }) => (
    <TouchableOpacity
        style={ui.roundButton}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={label}
    >
        <Icon width={22} height={22} color={P.navy} />
    </TouchableOpacity>
);

const ScreenTitle = ({ children, style }) => (
    <Text style={[ui.title, style]} accessibilityRole="header">{children}</Text>
);

const SectionLabel = ({ children, style }) => <Text style={[ui.sectionLabel, style]}>{children}</Text>;

const Card = ({ children, style, onPress, ...rest }) => {
    if (onPress) {
        return (
            <TouchableOpacity style={[ui.card, style]} onPress={onPress} activeOpacity={0.85} {...rest}>
                {children}
            </TouchableOpacity>
        );
    }
    return <View style={[ui.card, style]} {...rest}>{children}</View>;
};

const GradientButton = ({ label, onPress, loading, disabled, style, height = 52, fontSize = 16 }) => (
    <TouchableOpacity
        style={[ui.buttonBase, { height }, style, (disabled || loading) && ui.disabled]}
        onPress={onPress}
        disabled={disabled || loading}
        activeOpacity={0.85}
        accessibilityRole="button"
    >
        <LinearGradient colors={P.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        {loading ? (
            <ActivityIndicator color="#FFFFFF" />
        ) : (
            <Text style={[ui.gradientLabel, { fontSize }]} numberOfLines={1}>{label}</Text>
        )}
    </TouchableOpacity>
);

// Sticky bottom action bar.
const FooterBar = ({ children }) => <View style={ui.footer}>{children}</View>;

const ErrorBanner = ({ children, onPress }) => (
    <TouchableOpacity style={ui.errorBanner} onPress={onPress} activeOpacity={0.8}>
        <Text style={ui.errorText}>{children}</Text>
    </TouchableOpacity>
);

// Labelled text field with a peso prefix option and multiline mode.
const Field = ({ label, prefix, multiline, style, inputStyle, ...inputProps }) => (
    <View style={style}>
        {label ? <Text style={ui.sectionLabel}>{label}</Text> : null}
        <View style={[ui.field, multiline && ui.fieldMulti]}>
            {prefix ? <Text style={ui.prefix}>{prefix}</Text> : null}
            <TextInput
                style={[ui.fieldInput, multiline && ui.fieldInputMulti, inputStyle]}
                placeholderTextColor="#8A93A6"
                multiline={multiline}
                textAlignVertical={multiline ? 'top' : 'center'}
                {...inputProps}
            />
        </View>
    </View>
);

const ui = StyleSheet.create({
    chip: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
    chipText: { fontSize: 12, fontWeight: '600' },
    roundButton: {
        width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF',
        borderWidth: 1, borderColor: '#E3E8F2', alignItems: 'center', justifyContent: 'center',
    },
    title: { fontSize: 28, fontWeight: '700', color: P.navy, marginBottom: 14, letterSpacing: -0.3 },
    sectionLabel: {
        fontSize: 12, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase', color: P.label, marginBottom: 6,
    },
    groupLabel: {
        fontSize: 12, fontWeight: '600', letterSpacing: 1, textTransform: 'uppercase', color: P.label,
        marginTop: 16, marginBottom: 8,
    },
    card: {
        backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: P.border, borderRadius: 20, padding: 16,
        shadowColor: '#0A1F7A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 8, elevation: 2,
    },
    searchBar: {
        flexDirection: 'row', alignItems: 'center', height: 48, backgroundColor: '#FFFFFF',
        borderWidth: 1, borderColor: '#E3E8F2', borderRadius: 24, paddingHorizontal: 16,
    },
    searchInput: { flex: 1, marginLeft: 10, paddingVertical: 0, fontSize: 14, color: P.ink },
    filterRow: { flexDirection: 'row', marginTop: 12, marginBottom: 14 },
    filterChip: {
        flexDirection: 'row', alignItems: 'center', height: 44, paddingHorizontal: 16, marginRight: 8,
        borderRadius: 22, borderWidth: 1, borderColor: '#E3E8F2', backgroundColor: '#FFFFFF',
    },
    filterChipOn: { backgroundColor: P.navy, borderColor: P.navy },
    filterText: { fontSize: 13, fontWeight: '600', color: P.ink },
    filterTextOn: { color: '#FFFFFF' },
    badge: {
        position: 'absolute', top: -4, right: -2, minWidth: 18, height: 18, borderRadius: 9,
        backgroundColor: '#D32F2F', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
    },
    badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
    tabRow: { flexDirection: 'row', marginTop: 8, marginBottom: 14 },
    tab: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 3, borderBottomColor: '#E3E8F2' },
    tabOn: { borderBottomColor: P.navy },
    tabText: { fontSize: 14, color: P.muted },
    tabTextOn: { color: P.navy, fontWeight: '700' },
    buttonBase: { flex: 1, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
    gradientLabel: { color: '#FFFFFF', fontWeight: '600', textAlign: 'center' },
    outlineLabel: { fontWeight: '600', textAlign: 'center' },
    disabled: { opacity: 0.5 },
    footer: {
        flexDirection: 'row', backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: P.border,
        paddingHorizontal: 20, paddingTop: 14, paddingBottom: 14,
    },
    infoBox: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14 },
    infoIcon: { marginTop: 1, marginRight: 10 },
    infoText: { flex: 1, fontSize: 13, lineHeight: 18 },
    empty: { fontSize: 14, lineHeight: 20, color: P.muted, textAlign: 'center', marginTop: 28 },
    errorBanner: { backgroundColor: P.redBg, borderRadius: 14, padding: 14, marginBottom: 12 },
    errorText: { fontSize: 13, color: P.redInk },
    stepRow: { flexDirection: 'row' },
    step: { flex: 1, height: 6, borderRadius: 3 },
    stepGap: { marginRight: 6 },
    sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 26 },
    grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: P.borderStrong, marginBottom: 14 },
    sheetHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14 },
    sheetTitle: { fontSize: 20, fontWeight: '700', color: P.ink, marginBottom: 4 },
    sheetSubtitle: { fontSize: 14, lineHeight: 20, color: P.muted },
    field: {
        flexDirection: 'row', alignItems: 'center', minHeight: 52, backgroundColor: '#FFFFFF',
        borderWidth: 1.5, borderColor: P.borderStrong, borderRadius: 14, paddingHorizontal: 14,
    },
    fieldMulti: { alignItems: 'flex-start', minHeight: 96, paddingTop: 10 },
    prefix: { fontSize: 15, fontWeight: '700', color: P.ink, marginRight: 6 },
    fieldInput: { flex: 1, fontSize: 15, color: P.ink, paddingVertical: 0, minWidth: 0 },
    fieldInputMulti: { minHeight: 76 },
});



const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB per photo (keep in sync with the backend limit)
const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50 MB per video

const isVideoAsset = (asset) => String(asset?.type || '').startsWith('video');

const JobUpdateStatus = ({ navigation, route }) => {
    const jobId = route?.params?.jobId;

    const [stageOptions, setStageOptions] = useState([]); // [{ value, label }]
    const [currentStage, setCurrentStage] = useState(''); // the stage the person has picked (a stage `value`)
    const [jobStage, setJobStage] = useState(''); // the stage the job is in right now
    const [requestLabel, setRequestLabel] = useState('');
    const [notes, setNotes] = useState('');
    const [media, setMedia] = useState([]); // [{ uri, type, fileName, isVideo }]
    const [loading, setLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let cancelled = false;
        const loadJob = async () => {
            if (!jobId) {
                setLoadFailed(true);
                setLoading(false);
                return;
            }
            try {
                const data = await getProviderJob(jobId);
                if (cancelled) return;
                const job = data?.job || {};
                const options = Array.isArray(job.stageOptions) && job.stageOptions.length
                    ? job.stageOptions
                    : (job.stages ?? []).map((value) => ({ value, label: value }));
                setStageOptions(options);
                setCurrentStage(job.currentStage ?? '');
                setJobStage(job.currentStage ?? '');
                setRequestLabel([job.requestNumber ? `Request #${job.requestNumber}` : '', job.customerName || ''].filter(Boolean).join(' · '));
                setLoadFailed(false);
            } catch (error) {
                if (!cancelled) setLoadFailed(true);
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        loadJob();
        return () => {
            cancelled = true;
        };
    }, [jobId]);

    const mediaFull = media.length >= MAX_UPDATE_ATTACHMENTS;

    const handleBack = () => navigation.goBack();
    const handleSelectStage = (value) => setCurrentStage(value);

    const handleUploadMedia = async () => {
        if (saving) return;
        if (mediaFull) {
            Alert.alert('Limit reached', `You can attach up to ${MAX_UPDATE_ATTACHMENTS} photos or videos per update.`);
            return;
        }
        try {
            const result = await launchImageLibrary({
                mediaType: 'mixed', // any combination of photos and videos
                selectionLimit: MAX_UPDATE_ATTACHMENTS - media.length,
                restrictMimeTypes: ['image/*', 'video/*'],
                videoQuality: 'medium',
                quality: 0.8,
                maxWidth: 1600,
                maxHeight: 1600,
            });
            if (result.didCancel) return;
            if (result.errorCode) {
                Alert.alert('Unable to open gallery', 'The selected media could not be read. Please try another photo or video.');
                return;
            }

            let total = media.length;
            const accepted = [];
            const problems = [];
            (result.assets || [])
                .filter((a) => a?.uri)
                .forEach((a, i) => {
                    const video = isVideoAsset(a);
                    const type = a.type || (video ? 'video/mp4' : 'image/jpeg');
                    if (!type.startsWith('image/') && !type.startsWith('video/')) {
                        problems.push('Attach photos or videos only.');
                        return;
                    }
                    if (total >= MAX_UPDATE_ATTACHMENTS) {
                        problems.push(`You can attach up to ${MAX_UPDATE_ATTACHMENTS} photos or videos per update.`);
                        return;
                    }
                    const maxBytes = video ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
                    if (a.fileSize && a.fileSize > maxBytes) {
                        problems.push(video ? 'Each video must be 50 MB or smaller.' : 'Each photo must be 5 MB or smaller.');
                        return;
                    }
                    total += 1;
                    const ext = type.split('/')[1] || (video ? 'mp4' : 'jpg');
                    accepted.push({
                        uri: a.uri,
                        type,
                        fileName: a.fileName || `update_${Date.now()}_${i}.${ext}`,
                        isVideo: video,
                    });
                });

            if (problems.length) Alert.alert('Some files were not added', [...new Set(problems)].join('\n'));
            // Videos lead the strip, like they do on the customer's RepairDetails.
            setMedia((prev) => [...prev, ...accepted].sort((a, b) => Number(b.isVideo) - Number(a.isVideo)));
        } catch (error) {
            Alert.alert('Unable to open gallery', 'Please try again.');
        }
    };

    const handleRemoveMedia = (uri) => setMedia((prev) => prev.filter((m) => m.uri !== uri));

    const handlePushUpdate = async () => {
        if (saving) return;
        if (!currentStage) {
            Alert.alert('Select a stage', 'Please choose the current stage of the job.');
            return;
        }
        setSaving(true);
        try {
            await updateJobStatus(jobId, { stage: currentStage, notes: notes.trim(), media });
            Alert.alert('Status updated', 'The customer has been notified of the update.', [
                { text: 'OK', onPress: () => navigation.goBack() },
            ]);
        } catch (error) {
            Alert.alert('Unable to update status', error?.message || 'Please check your connection and try again.');
        } finally {
            setSaving(false);
        }
    };

    const uploadTitle = media.length ? 'Add more photos or videos' : 'Add photos or videos';
    const uploadHint = media.length ? `${media.length} of ${MAX_UPDATE_ATTACHMENTS} added` : `Up to ${MAX_UPDATE_ATTACHMENTS}`;

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
                    <BackButton onPress={handleBack} />
                    <ScreenTitle style={styles.title}>Update status</ScreenTitle>
                    {!!requestLabel && <Text style={styles.requestLabel}>{requestLabel}</Text>}

                    {loading ? (
                        <ActivityIndicator style={styles.loader} color={P.blue} />
                    ) : loadFailed ? (
                        <ErrorBanner>Couldn't load this job. Go back and try again.</ErrorBanner>
                    ) : (
                        <>
                            <SectionLabel>Move to stage</SectionLabel>
                            {stageOptions.map((option) => {
                                const selected = option.value === currentStage;
                                const isCurrent = option.value === jobStage;
                                return (
                                    <TouchableOpacity
                                        key={option.value}
                                        style={[styles.stage, selected && styles.stageOn, !selected && isCurrent && styles.stageCurrent]}
                                        onPress={() => handleSelectStage(option.value)}
                                        activeOpacity={0.8}
                                        accessibilityRole="radio"
                                        accessibilityState={{ selected }}
                                    >
                                        <View style={[styles.radio, selected && styles.radioOn]} />
                                        <Text style={styles.stageText}>{option.label}</Text>
                                        {isCurrent ? <Chip label="Current" tone="green" /> : null}
                                    </TouchableOpacity>
                                );
                            })}

                            <Field
                                label="Notes"
                                multiline
                                placeholder="Timeline, update, etc..."
                                value={notes}
                                onChangeText={setNotes}
                                style={styles.fieldGap}
                            />

                            <SectionLabel style={styles.fieldGap}>Photos / videos (optional)</SectionLabel>
                            <Card
                                style={[styles.upload, mediaFull && styles.uploadFull]}
                                onPress={handleUploadMedia}
                                disabled={saving || mediaFull}
                                accessibilityRole="button"
                            >
                                <View style={styles.uploadIcon}>
                                    <CameraIcon width={22} height={22} color={P.blue} />
                                </View>
                                <View style={styles.uploadText}>
                                    <Text style={styles.uploadTitle}>{uploadTitle}</Text>
                                    <Text style={styles.uploadHint}>{uploadHint}</Text>
                                </View>
                            </Card>

                            {media.length > 0 ? (
                                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.previewRow}>
                                    {media.map((m) => (
                                        <View key={m.uri} style={styles.previewItem}>
                                            {m.isVideo ? (
                                                <View style={[styles.previewThumb, styles.videoThumb]}>
                                                    <Text style={styles.videoPlay}>▶</Text>
                                                    <Text style={styles.videoLabel} numberOfLines={1}>Video</Text>
                                                </View>
                                            ) : (
                                                <Image source={{ uri: m.uri }} style={styles.previewThumb} />
                                            )}
                                            <TouchableOpacity
                                                style={styles.removeBadge}
                                                onPress={() => handleRemoveMedia(m.uri)}
                                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                                accessibilityRole="button"
                                                accessibilityLabel="Remove attachment"
                                            >
                                                <XIcon width={14} height={14} color="#FFFFFF" />
                                            </TouchableOpacity>
                                        </View>
                                    ))}
                                </ScrollView>
                            ) : null}
                        </>
                    )}
                </ScrollView>
                {!loading && !loadFailed ? (
                    <FooterBar>
                        <GradientButton label="Push update" onPress={handlePushUpdate} loading={saving} />
                    </FooterBar>
                ) : null}
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: P.bg },
    flex: { flex: 1 },
    scrollContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 },
    title: { marginTop: 12, marginBottom: 6 },
    requestLabel: { fontSize: 14, color: P.muted, marginBottom: 16 },
    loader: { marginTop: 24 },
    stage: {
        flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1.5,
        borderColor: P.borderStrong, borderRadius: 16, padding: 14, marginBottom: 10,
    },
    stageOn: { borderColor: P.blue, backgroundColor: P.tint },
    stageCurrent: { backgroundColor: P.bg },
    stageText: { flex: 1, fontSize: 15, fontWeight: '600', color: P.ink, marginLeft: 12 },
    radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#8A93A6' },
    radioOn: { borderWidth: 6, borderColor: P.blue },
    fieldGap: { marginTop: 14 },
    upload: {
        flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#9AA7C2',
        shadowOpacity: 0, elevation: 0,
    },
    uploadFull: { opacity: 0.5 },
    uploadIcon: {
        width: 40, height: 40, borderRadius: 12, backgroundColor: P.tint, alignItems: 'center', justifyContent: 'center',
    },
    uploadText: { flex: 1, marginLeft: 12 },
    uploadTitle: { fontSize: 15, fontWeight: '600', color: P.ink },
    uploadHint: { fontSize: 13, color: P.muted, marginTop: 2 },
    previewRow: { marginTop: 12 },
    previewItem: { marginRight: 10, paddingTop: 8, paddingRight: 8 },
    previewThumb: { width: 72, height: 72, borderRadius: 12, backgroundColor: '#E6EAF2' },
    videoThumb: { alignItems: 'center', justifyContent: 'center', backgroundColor: P.navy },
    videoPlay: { color: '#FFFFFF', fontSize: 18 },
    videoLabel: { color: '#FFFFFF', fontSize: 11, marginTop: 2 },
    removeBadge: {
        position: 'absolute', top: 0, right: 0, width: 24, height: 24, borderRadius: 12,
        backgroundColor: P.redInk, alignItems: 'center', justifyContent: 'center',
    },
});

export default JobUpdateStatus;
