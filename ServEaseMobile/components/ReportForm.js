import React, { useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { MEDIA_LIMITS, REPORTER_ROLES, submitReport } from '../api/report_api';
import Svg, { Path } from 'react-native-svg';
import { ChevronLeftIcon, CloseIcon, ImageIcon } from '../assets/icons/icons';


// Local design values (self-contained on purpose: no shared file).
const COLORS = {
    bg: '#F5F7FB',
    blue: '#0057B8',
    borderStrong: '#CBD3E3',
    dangerDark: '#B3261E',
    ink: '#0B1B4D',
    muted: '#5B6475',
    navy: '#0A1F7A',
    surface: '#FFFFFF',
    tint: '#EAF1FB',
};
const GRADIENT = ['#0057B8', '#00897B'];

// Icons: the ones available in your icon files come from assets/icons; the rest are drawn inline.
const LIB = {
    'chevron-left': ChevronLeftIcon,
    image: ImageIcon,
    x: CloseIcon,
};

const Icon = ({ name, size = 24, color = '#0A1F7A', strokeWidth = 2 }) => {
    const Lib = LIB[name];
    if (Lib) return <Lib width={size} height={size} color={color} strokeWidth={strokeWidth} />;
    return null;
};

// Filled play triangle (the icon set has no play icon).
const PlayIcon = ({ size = 24 }) => (
    <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d="M8 5v14l11-7z" fill="#FFFFFF" />
    </Svg>
);


const ReportForm = ({
    navigation,
    route,
    type,
    typeLabel,
    showUserName = false, // user reports only: adds the "Name" field
    reporterRole = REPORTER_ROLES.CUSTOMER,
    defaultReturnTo = 'CustomerProfile',
    onSubmitSuccess,
}) => {
    const reportedUserId = route?.params?.reportedUserId;
    const prefilledUserName = route?.params?.reportedUserName || '';
    const serviceRequestId = route?.params?.serviceRequestId;
    const returnTo = route?.params?.returnTo || defaultReturnTo;

    const [subject, setSubject] = useState('');
    const [userName, setUserName] = useState(prefilledUserName);
    const [details, setDetails] = useState('');
    const [media, setMedia] = useState([]);
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const [pickerVisible, setPickerVisible] = useState(false);

    const imageCount = media.filter((m) => m.kind === 'image').length;
    const videoCount = media.filter((m) => m.kind === 'video').length;
    const imagesLeft = MEDIA_LIMITS.MAX_IMAGES - imageCount;
    const videosLeft = MEDIA_LIMITS.MAX_VIDEOS - videoCount;

    const addAssets = (assets = []) => {
        let images = imageCount;
        let videos = videoCount;
        let skipped = false;
        const accepted = [];

        assets.forEach((a, i) => {
            const kind = a.type?.startsWith('video') ? 'video' : 'image';
            if (kind === 'image' && images >= MEDIA_LIMITS.MAX_IMAGES) { skipped = true; return; }
            if (kind === 'video' && videos >= MEDIA_LIMITS.MAX_VIDEOS) { skipped = true; return; }
            kind === 'image' ? (images += 1) : (videos += 1);
            accepted.push({
                kind,
                uri: a.uri,
                type: a.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg'),
                name: a.fileName || `report_${Date.now()}_${i}.${kind === 'video' ? 'mp4' : 'jpg'}`,
            });
        });

        if (accepted.length) setMedia((prev) => [...prev, ...accepted]);
        if (skipped) {
            Alert.alert(
                'Upload limit reached',
                `You can upload up to ${MEDIA_LIMITS.MAX_IMAGES} images and ${MEDIA_LIMITS.MAX_VIDEOS} video.`
            );
        }
    };

    const handlePickerResult = (res) => {
        if (res.didCancel) return;
        if (res.errorCode) {
            Alert.alert('Unable to open', res.errorMessage || 'Please check your permissions and try again.');
            return;
        }
        addAssets(res.assets);
    };

    const openGallery = () => {
        setPickerVisible(false);
        const remaining = imagesLeft + videosLeft;
        if (remaining <= 0) {
            Alert.alert(
                'Upload limit reached',
                `You can upload up to ${MEDIA_LIMITS.MAX_IMAGES} images and ${MEDIA_LIMITS.MAX_VIDEOS} video.`
            );
            return;
        }
        const mediaType = videosLeft <= 0 ? 'photo' : imagesLeft <= 0 ? 'video' : 'mixed';
        setTimeout(() => {
            launchImageLibrary({ mediaType, selectionLimit: remaining }, handlePickerResult);
        }, 300);
    };

    const openCamera = (mediaType) => {
        setPickerVisible(false);
        setTimeout(() => {
            launchCamera({ mediaType, saveToPhotos: false, videoQuality: 'medium' }, handlePickerResult);
        }, 300);
    };

    const removeMedia = (uri) => setMedia((prev) => prev.filter((m) => m.uri !== uri));

    const handleSubmit = async () => {
        const next = {};
        if (!subject.trim()) next.subject = 'Please enter a subject.';
        if (showUserName && !userName.trim()) next.userName = 'Please enter the name of the user you are reporting.';
        if (!details.trim()) next.details = 'Please enter the report details.';
        setErrors(next);
        if (Object.keys(next).length) return;

        try {
            setSubmitting(true);
            await submitReport({
                type,
                subject: subject.trim(),
                details: details.trim(),
                media,
                reportedUserId,
                reportedUserName: showUserName ? userName.trim() : undefined,
                serviceRequestId,
                reporterRole,
            });
            if (onSubmitSuccess) {
                onSubmitSuccess();
            } else {
                Alert.alert('Report sent', 'Thank you. Our team will review your report.', [
                    { text: 'OK', onPress: () => navigation.navigate(returnTo) },
                ]);
            }
        } catch (e) {
            Alert.alert('Unable to send report', e.message);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <KeyboardAvoidingView
                style={styles.flex}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
                <ScrollView
                    contentContainerStyle={styles.scrollContent}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    <TouchableOpacity
                        style={styles.backButton}
                        onPress={() => navigation.goBack()}
                        accessibilityRole="button"
                        accessibilityLabel="Go back"
                    >
                        <Icon name="chevron-left" size={22} color="#0A1F7A" />
                    </TouchableOpacity>

                    <Text style={styles.headerTitle} accessibilityRole="header">Report a Problem</Text>

                    {typeLabel ? (
                        <View style={styles.typeChip}>
                            <Text style={styles.typeChipText}>{typeLabel}</Text>
                        </View>
                    ) : null}

                    <Text style={styles.fieldLabel}>Subject</Text>
                    <TextInput
                        style={[styles.input, errors.subject && styles.inputError]}
                        placeholder="What happened?"
                        placeholderTextColor="#6B7385"
                        value={subject}
                        onChangeText={(t) => { setSubject(t); if (errors.subject) setErrors((e) => ({ ...e, subject: null })); }}
                        editable={!submitting}
                    />
                    {errors.subject ? <Text style={styles.errorText}>{errors.subject}</Text> : null}

                    {showUserName ? (
                        <>
                            <Text style={[styles.fieldLabel, styles.userNameLabel]}>Name of the user</Text>
                            <TextInput
                                style={[
                                    styles.input,
                                    errors.userName && styles.inputError,
                                    // locked when the name came from the screen that opened this form
                                    prefilledUserName ? styles.inputLocked : null,
                                ]}
                                placeholder="Enter the user's name"
                                placeholderTextColor="#6B7385"
                                value={userName}
                                onChangeText={(t) => { setUserName(t); if (errors.userName) setErrors((e) => ({ ...e, userName: null })); }}
                                editable={!submitting && !prefilledUserName}
                            />
                            {errors.userName ? <Text style={styles.errorText}>{errors.userName}</Text> : null}
                        </>
                    ) : null}

                    <Text style={[styles.fieldLabel, styles.detailsLabel, showUserName && styles.detailsLabelAfterUser]}>Details</Text>
                    <TextInput
                        style={[styles.input, styles.detailsInput, errors.details && styles.inputError]}
                        placeholder="Tell us what happened."
                        placeholderTextColor="#6B7385"
                        value={details}
                        onChangeText={(t) => { setDetails(t); if (errors.details) setErrors((e) => ({ ...e, details: null })); }}
                        multiline
                        textAlignVertical="top"
                        editable={!submitting}
                    />
                    {errors.details ? <Text style={styles.errorText}>{errors.details}</Text> : null}

                    <TouchableOpacity
                        style={styles.uploadBox}
                        onPress={() => setPickerVisible(true)}
                        disabled={submitting}
                        activeOpacity={0.7}
                    >
                        <View style={styles.uploadTile}>
                            <Icon name="image" size={22} color={COLORS.blue} />
                        </View>
                        <View style={styles.uploadText}>
                            <Text style={styles.uploadLabel}>Add photos or video</Text>
                            <Text style={styles.uploadHint}>
                                {`Up to ${MEDIA_LIMITS.MAX_IMAGES} photos and ${MEDIA_LIMITS.MAX_VIDEOS} video`}
                            </Text>
                        </View>
                    </TouchableOpacity>

                    {media.length > 0 ? (
                        <View style={styles.thumbRow}>
                            {media.map((m) => (
                                <View key={m.uri} style={styles.thumbWrap}>
                                    {m.kind === 'image' ? (
                                        <Image source={{ uri: m.uri }} style={styles.thumb} />
                                    ) : (
                                        <View style={[styles.thumb, styles.videoThumb]}>
                                            <PlayIcon size={24} />
                                        </View>
                                    )}
                                    <TouchableOpacity
                                        style={styles.removeBadge}
                                        onPress={() => removeMedia(m.uri)}
                                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                        accessibilityRole="button"
                                        accessibilityLabel="Remove attachment"
                                    >
                                        <Icon name="x" size={12} color="#FFFFFF" strokeWidth={3} />
                                    </TouchableOpacity>
                                </View>
                            ))}
                        </View>
                    ) : null}

                    <TouchableOpacity
                        style={styles.sendWrap}
                        onPress={handleSubmit}
                        disabled={submitting}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel="Send report"
                    >
                        <LinearGradient
                            colors={GRADIENT}
                            start={{ x: 0, y: 0.5 }}
                            end={{ x: 1, y: 0.5 }}
                            style={styles.sendButton}
                        >
                            {submitting ? (
                                <ActivityIndicator color="#FFFFFF" />
                            ) : (
                                <Text style={styles.sendText}>Send Report</Text>
                            )}
                        </LinearGradient>
                    </TouchableOpacity>
                </ScrollView>
            </KeyboardAvoidingView>

            <Modal
                visible={pickerVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setPickerVisible(false)}
            >
                <Pressable style={styles.backdrop} onPress={() => setPickerVisible(false)}>
                    <View style={styles.sheet}>
                        <Text style={styles.sheetTitle} accessibilityRole="header">Add photos or video</Text>
                        <TouchableOpacity style={styles.sheetItem} accessibilityRole="button" onPress={openGallery}>
                            <Text style={styles.sheetItemText}>Choose from gallery</Text>
                        </TouchableOpacity>
                        {imagesLeft > 0 ? (
                            <TouchableOpacity style={styles.sheetItem} accessibilityRole="button" onPress={() => openCamera('photo')}>
                                <Text style={styles.sheetItemText}>Take photo</Text>
                            </TouchableOpacity>
                        ) : null}
                        {videosLeft > 0 ? (
                            <TouchableOpacity style={styles.sheetItem} accessibilityRole="button" onPress={() => openCamera('video')}>
                                <Text style={styles.sheetItemText}>Record video</Text>
                            </TouchableOpacity>
                        ) : null}
                        <TouchableOpacity style={styles.sheetItem} accessibilityRole="button" onPress={() => setPickerVisible(false)}>
                            <Text style={[styles.sheetItemText, styles.sheetCancel]}>Cancel</Text>
                        </TouchableOpacity>
                    </View>
                </Pressable>
            </Modal>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    flex: { flex: 1 },
    safeArea: { flex: 1, backgroundColor: COLORS.bg },
    scrollContent: {
        paddingHorizontal: 20,
        paddingBottom: 140, // clears the static bottom navbar
    },
    backButton: {
        marginTop: 4,
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: COLORS.surface,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerTitle: {
        marginTop: 14,
        fontFamily: 'Roboto',
        fontSize: 28,
        lineHeight: 34,
        fontWeight: '700',
        color: COLORS.navy,
    },
    // "User report" / "System error" pill under the title
    typeChip: {
        alignSelf: 'flex-start',
        marginTop: 8,
        marginBottom: 6,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 999,
        backgroundColor: '#FDECEA',
    },
    typeChipText: {
        fontSize: 12,
        lineHeight: 16,
        fontWeight: '600',
        color: COLORS.dangerDark,
    },
    fieldLabel: {
        marginTop: 18,
        marginBottom: 6,
        fontSize: 12,
        lineHeight: 16,
        fontWeight: '600',
        letterSpacing: 1,
        textTransform: 'uppercase',
        color: '#4A5368',
    },
    detailsLabel: { marginTop: 18 },
    userNameLabel: { marginTop: 18 },
    detailsLabelAfterUser: { marginTop: 18 },
    input: {
        height: 52,
        borderWidth: 1.5,
        borderColor: COLORS.borderStrong,
        borderRadius: 14,
        backgroundColor: COLORS.surface,
        paddingHorizontal: 14,
        paddingVertical: 0,
        fontSize: 15,
        color: COLORS.ink,
    },
    detailsInput: {
        height: 140,
        paddingTop: 12,
        paddingBottom: 12,
    },
    inputError: { borderColor: COLORS.dangerDark },
    inputLocked: { backgroundColor: '#EEF1F6', color: COLORS.muted },
    errorText: {
        marginTop: 4,
        marginLeft: 2,
        fontSize: 13,
        lineHeight: 18,
        color: COLORS.dangerDark,
    },
    // Dashed upload card: icon tile + two lines of text
    uploadBox: {
        marginTop: 22,
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 14,
        paddingHorizontal: 16,
        borderWidth: 1.5,
        borderStyle: 'dashed',
        borderColor: '#9AA7C2',
        borderRadius: 16,
        backgroundColor: COLORS.surface,
    },
    uploadTile: {
        width: 40,
        height: 40,
        borderRadius: 12,
        backgroundColor: COLORS.tint,
        alignItems: 'center',
        justifyContent: 'center',
    },
    uploadIcon: {
        width: 22,
        height: 22,
        resizeMode: 'contain',
        tintColor: COLORS.blue,
    },
    uploadText: { flex: 1, marginLeft: 14 },
    uploadLabel: {
        fontSize: 15,
        lineHeight: 21,
        fontWeight: '600',
        color: COLORS.ink,
    },
    uploadHint: {
        fontSize: 13,
        lineHeight: 18,
        color: COLORS.muted,
    },
    thumbRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginTop: 14,
    },
    thumbWrap: {
        marginRight: 12,
        marginBottom: 10,
    },
    thumb: {
        width: 64,
        height: 64,
        borderRadius: 12,
        backgroundColor: '#E6EBF4',
    },
    videoThumb: {
        backgroundColor: COLORS.ink,
        alignItems: 'center',
        justifyContent: 'center',
    },
    playIcon: {
        width: 24,
        height: 24,
        resizeMode: 'contain',
    },
    removeBadge: {
        position: 'absolute',
        top: -7,
        right: -7,
        width: 22,
        height: 22,
        borderRadius: 11,
        backgroundColor: COLORS.ink,
        borderWidth: 1.5,
        borderColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    removeText: {
        color: '#FFFFFF',
        fontSize: 14,
        lineHeight: 16,
        fontWeight: '700',
    },
    sendWrap: {
        marginTop: 32,
        alignSelf: 'stretch',
        borderRadius: 16,
        overflow: 'hidden',
    },
    sendButton: {
        height: 54,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sendText: {
        fontSize: 16,
        lineHeight: 22,
        fontWeight: '700',
        color: '#FFFFFF',
        textAlign: 'center',
    },
    backdrop: {
        flex: 1,
        backgroundColor: 'rgba(11,27,77,0.5)',
        justifyContent: 'center',
        paddingHorizontal: 28,
    },
    sheet: {
        backgroundColor: COLORS.surface,
        borderRadius: 24,
        paddingVertical: 8,
    },
    sheetTitle: {
        fontSize: 17,
        fontWeight: '700',
        color: COLORS.navy,
        paddingHorizontal: 20,
        paddingVertical: 14,
    },
    sheetItem: {
        minHeight: 52,
        paddingHorizontal: 20,
        justifyContent: 'center',
    },
    sheetItemText: {
        fontSize: 15,
        color: COLORS.ink,
    },
    sheetCancel: { color: COLORS.dangerDark, fontWeight: '600' },
});

export default ReportForm;