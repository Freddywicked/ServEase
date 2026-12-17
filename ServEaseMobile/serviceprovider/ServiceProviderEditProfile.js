import React, { useEffect, useState } from 'react';
import {
    View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet,
    ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Modal, Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { launchImageLibrary, launchCamera } from 'react-native-image-picker';
import { useAuth } from '../context/auth_context';
import {
    fetchMyProviderProfile,
    updateMyProviderProfile,
    uploadMyProviderPhoto,
} from '../api/providerProfile';
import { Avatar, COLORS, GRADIENT } from '../components/profile_ui';
import { CameraIcon, ChevronLeftIcon } from '../assets/icons';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TIME_REGEX = /^(0?[1-9]|1[0-2]):[0-5]\d$/;

// Fixed UI choices (not user data).
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const PERIODS = ['AM', 'PM'];

const dayIndex = (s) => DAYS.findIndex((d) => String(s).trim().toLowerCase().startsWith(d.toLowerCase()));

// Accepts an array ['Mon','Tue'] or a string such as "Mon-Fri", "Monday to Friday", "Mon, Wed, Fri".
const parseDays = (value) => {
    if (!value) return [];
    const set = new Set();
    const parts = Array.isArray(value) ? value : String(value).split(/[,&/]|\band\b/i);
    parts.forEach((part) => {
        const range = String(part).split(/\s*(?:-|–|—|\bto\b)\s*/i);
        if (range.length === 2) {
            const a = dayIndex(range[0]);
            const b = dayIndex(range[1]);
            if (a >= 0 && b >= 0) {
                let i = a;
                for (let n = 0; n < 7; n += 1) {
                    set.add(i);
                    if (i === b) break;
                    i = (i + 1) % 7;
                }
                return;
            }
        }
        const i = dayIndex(part);
        if (i >= 0) set.add(i);
    });
    return [...set].sort((a, b) => a - b);
};

const summarizeDays = (idx) => {
    if (!idx.length) return '';
    const runs = [];
    let start = idx[0];
    let prev = idx[0];
    for (let i = 1; i <= idx.length; i += 1) {
        const cur = idx[i];
        if (cur === prev + 1) { prev = cur; continue; }
        if (start === prev) runs.push(DAYS[start]);
        else if (prev - start === 1) runs.push(`${DAYS[start]}, ${DAYS[prev]}`);
        else runs.push(`${DAYS[start]}–${DAYS[prev]}`);
        start = cur;
        prev = cur;
    }
    return runs.join(', ');
};

const parseHours = (value) => {
    const empty = { startTime: '', startPeriod: 'AM', endTime: '', endPeriod: 'PM' };
    if (!value) return empty;
    const m = String(value).match(
        /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|—|\bto\b)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i
    );
    if (!m) return empty;
    const endPeriod = m[6].toUpperCase();
    const startPeriod = (m[3] || m[6]).toUpperCase();
    return {
        startTime: `${m[1]}:${m[2] || '00'}`,
        startPeriod,
        endTime: `${m[4]}:${m[5] || '00'}`,
        endPeriod,
    };
};

const normTime = (t) => {
    const [h, m] = t.split(':');
    return `${parseInt(h, 10)}:${m}`;
};

const serializeHours = ({ startTime, startPeriod, endTime, endPeriod }) =>
    startTime || endTime
        ? `${normTime(startTime)} ${startPeriod} - ${normTime(endTime)} ${endPeriod}`
        : '';

const serializeDays = (idx) => idx.map((i) => DAYS[i]).join(',');

// Auto-insert the colon while typing: "930" -> "9:30", "0930" -> "09:30".
const formatTypedTime = (text) => {
    const d = text.replace(/\D/g, '').slice(0, 4);
    return d.length >= 3 ? `${d.slice(0, d.length - 2)}:${d.slice(-2)}` : d;
};


const Field = ({ label, children }) => (
    <View style={styles.field}>
        <Text style={styles.fieldLabel}>{label}</Text>
        {children}
    </View>
);

const TimeField = ({ label, time, onTime, period, onPeriod, disabled }) => (
    <Field label={label}>
        <View style={styles.timeRow}>
            <TextInput
                style={[styles.inputWrapper, styles.timeInput]}
                value={time}
                onChangeText={(t) => onTime(formatTypedTime(t))}
                placeholder="00:00"
                placeholderTextColor="#6B7385"
                keyboardType="number-pad"
                maxLength={5}
                editable={!disabled}
                accessibilityLabel={label}
            />
            <View style={styles.segment}>
                {PERIODS.map((p) => (
                    <TouchableOpacity
                        key={p}
                        style={[styles.segmentItem, period === p && styles.selected]}
                        onPress={() => onPeriod(p)}
                        disabled={disabled}
                        accessibilityRole="button"
                        accessibilityState={{ selected: period === p }}
                    >
                        <Text style={[styles.choiceText, period === p && styles.selectedText]}>{p}</Text>
                    </TouchableOpacity>
                ))}
            </View>
        </View>
    </Field>
);

const InputBox = (props) => (
    <View style={styles.inputWrapper}>
        <TextInput style={styles.input} placeholderTextColor="#6B7385" {...props} />
    </View>
);

const ServiceProviderEditProfile = ({ navigation }) => {
    const { refreshUser } = useAuth();

    const [profile, setProfile] = useState(null); // read-only header data from the backend
    const [initial, setInitial] = useState(null); // last values saved on the backend (for change detection)

    const [email, setEmail] = useState('');
    const [address, setAddress] = useState('');
    const [selectedDays, setSelectedDays] = useState([]);
    const [startTime, setStartTime] = useState('');
    const [startPeriod, setStartPeriod] = useState('AM');
    const [endTime, setEndTime] = useState('');
    const [endPeriod, setEndPeriod] = useState('PM');
    const [companyName, setCompanyName] = useState('');
    const [companyAddress, setCompanyAddress] = useState('');
    const [newPhoto, setNewPhoto] = useState(null); // { uri, fileName, type } picked, not yet uploaded
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [photoModalVisible, setPhotoModalVisible] = useState(false);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const p = await fetchMyProviderProfile();
                if (!active) return;
                const days = parseDays(p.other.availabilityDays);
                const hours = parseHours(p.other.availabilityHours);
                setProfile(p);
                setEmail(p.account.email || '');
                setAddress(p.account.address || '');
                setSelectedDays(days);
                setStartTime(hours.startTime);
                setStartPeriod(hours.startPeriod);
                setEndTime(hours.endTime);
                setEndPeriod(hours.endPeriod);
                setCompanyName(p.other.companyName || '');
                setCompanyAddress(p.other.companyAddress || '');
                setInitial({
                    email: p.account.email || '',
                    address: p.account.address || '',
                    days: serializeDays(days),
                    hours: serializeHours(hours),
                    companyName: p.other.companyName || '',
                    companyAddress: p.other.companyAddress || '',
                });
            } catch (e) {
                if (active) setError(e.message || 'Could not load your profile.');
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => { active = false; };
    }, []);

    //photo
    const photoOptions = { mediaType: 'photo', quality: 0.7, maxWidth: 800, maxHeight: 800 };

    const applyPickerResult = (result) => {
        if (result.errorMessage) {
            Alert.alert('Could not get photo', result.errorMessage);
            return;
        }
        const asset = result.assets?.[0];
        if (!result.didCancel && asset?.uri) {
            setNewPhoto({ uri: asset.uri, fileName: asset.fileName, type: asset.type });
        }
    };

    const handleChooseFromGallery = async () => {
        setPhotoModalVisible(false);
        applyPickerResult(await launchImageLibrary({ ...photoOptions, selectionLimit: 1 }));
    };

    const handleTakePhoto = async () => {
        setPhotoModalVisible(false);
        applyPickerResult(await launchCamera({ ...photoOptions, saveToPhotos: false }));
    };

    //days
    const toggleDay = (i) =>
        setSelectedDays((cur) => (cur.includes(i) ? cur.filter((d) => d !== i) : [...cur, i].sort((a, b) => a - b)));

    //save
    const handleDone = async () => {
        if (!initial) return;
        setError('');

        const trimmedEmail = email.trim().toLowerCase();
        if (!EMAIL_REGEX.test(trimmedEmail)) {
            setError('Please enter a valid email address.');
            return;
        }

        const hasHours = !!(startTime || endTime);
        if (selectedDays.length || hasHours) {
            if (!selectedDays.length) {
                setError('Select the days you are available.');
                return;
            }
            if (!TIME_REGEX.test(startTime) || !TIME_REGEX.test(endTime)) {
                setError('Enter your start and end time as hh:mm (for example 9:00).');
                return;
            }
        }

        const daysKey = serializeDays(selectedDays);
        const hoursStr = serializeHours({ startTime, startPeriod, endTime, endPeriod });

        const fields = {};
        if (trimmedEmail !== initial.email.toLowerCase()) fields.email = trimmedEmail;
        if (address.trim() !== initial.address) fields.address = address.trim();
        if (daysKey !== initial.days) fields.availabilityDays = selectedDays.map((i) => DAYS[i]);
        if (hoursStr !== initial.hours) fields.availabilityHours = hoursStr || null;
        if (companyName.trim() !== initial.companyName) fields.companyName = companyName.trim();
        if (companyAddress.trim() !== initial.companyAddress) fields.companyAddress = companyAddress.trim();

        if (!Object.keys(fields).length && !newPhoto) {
            navigation.goBack();
            return;
        }

        setSaving(true);
        try {
            if (Object.keys(fields).length) await updateMyProviderProfile(fields);
            if (newPhoto) await uploadMyProviderPhoto(newPhoto.uri, newPhoto.fileName, newPhoto.type);
            await refreshUser?.();
            navigation.goBack(); // ServiceProviderProfile reloads on focus
        } catch (e) {
            setError(
                e.fieldErrors?.email || e.fieldErrors?.address ||
                e.message || 'Could not save your changes. Please try again.'
            );
        } finally {
            setSaving(false);
        }
    };

    const disabled = loading || saving;
    const daysText = summarizeDays(selectedDays);

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
                    <TouchableOpacity
                        style={styles.backButton}
                        onPress={() => navigation.goBack()}
                        accessibilityRole="button"
                        accessibilityLabel="Go back"
                    >
                        <ChevronLeftIcon width={22} height={22} color={COLORS.title} />
                    </TouchableOpacity>
                    <Text style={styles.headerTitle}>Edit Profile</Text>

                    <View style={styles.identityRow}>
                        <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={() => setPhotoModalVisible(true)}
                            disabled={disabled}
                            accessibilityRole="button"
                            accessibilityLabel="Change profile photo"
                        >
                            <Avatar uri={newPhoto?.uri || profile?.photoUrl} name={profile?.fullName} size={88} />
                            <View style={styles.cameraBadge}>
                                <CameraIcon width={18} height={18} color="#FFFFFF" />
                            </View>
                        </TouchableOpacity>
                        <View style={styles.identityText}>
                            <Text style={styles.name}>{profile?.fullName || ''}</Text>
                            <Text style={styles.photoHint}>Tap the camera to change your photo</Text>
                        </View>
                    </View>

                    {}
                    <Text style={styles.sectionTitle}>Account Details</Text>

                    <Field label="Email Address">
                        <InputBox
                            value={email}
                            onChangeText={setEmail}
                            placeholder="Email address"
                            keyboardType="email-address"
                            autoCapitalize="none"
                            autoCorrect={false}
                            editable={!disabled}
                        />
                    </Field>

                    <Field label="Address">
                        <InputBox
                            value={address}
                            onChangeText={setAddress}
                            placeholder="Address"
                            editable={!disabled}
                        />
                    </Field>

                    {}
                    <Text style={[styles.sectionTitle, styles.sectionGap]}>Other Details</Text>

                    <Field label="Available days">
                        <View style={styles.daysRow}>
                            {DAYS.map((day, i) => {
                                const on = selectedDays.includes(i);
                                return (
                                    <TouchableOpacity
                                        key={day}
                                        style={[styles.day, on && styles.selected]}
                                        onPress={() => toggleDay(i)}
                                        disabled={disabled}
                                        accessibilityRole="button"
                                        accessibilityLabel={DAY_NAMES[i]}
                                        accessibilityState={{ selected: on }}
                                    >
                                        <Text style={[styles.choiceText, on && styles.selectedText]}>{day.charAt(0)}</Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                        <Text style={styles.daysText}>{daysText || 'No days selected'}</Text>
                    </Field>

                    <TimeField
                        label="Opening time"
                        time={startTime}
                        onTime={setStartTime}
                        period={startPeriod}
                        onPeriod={setStartPeriod}
                        disabled={disabled}
                    />
                    <TimeField
                        label="Closing time"
                        time={endTime}
                        onTime={setEndTime}
                        period={endPeriod}
                        onPeriod={setEndPeriod}
                        disabled={disabled}
                    />

                    <Field label="Company Name">
                        <InputBox
                            value={companyName}
                            onChangeText={setCompanyName}
                            placeholder="Company name"
                            editable={!disabled}
                        />
                    </Field>

                    <Field label="Company Address">
                        <InputBox
                            value={companyAddress}
                            onChangeText={setCompanyAddress}
                            placeholder="Company address"
                            editable={!disabled}
                        />
                    </Field>

                    {error ? <Text style={styles.errorText}>{error}</Text> : null}

                    <TouchableOpacity
                        style={[styles.gradientButton, disabled && styles.buttonDisabled]}
                        onPress={handleDone}
                        disabled={disabled}
                        activeOpacity={0.8}
                    >
                        <LinearGradient
                            colors={GRADIENT}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={styles.doneGradient}
                        >
                            {saving ? (
                                <ActivityIndicator color="#FFFFFF" />
                            ) : (
                                <Text style={styles.doneText}>Save changes</Text>
                            )}
                        </LinearGradient>
                    </TouchableOpacity>
                </ScrollView>
            </KeyboardAvoidingView>

            {}
            <Modal
                visible={photoModalVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setPhotoModalVisible(false)}
            >
                <Pressable style={styles.modalBackdrop} onPress={() => setPhotoModalVisible(false)}>
                    <Pressable style={styles.modalCard} onPress={() => {}}>
                        <Text style={styles.modalTitle}>Profile photo</Text>
                        <TouchableOpacity style={styles.modalOptionRow} onPress={handleChooseFromGallery}>
                            <Text style={styles.modalOptionText}>Choose from gallery</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.modalOptionRow} onPress={handleTakePhoto}>
                            <Text style={styles.modalOptionText}>Take photo</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.modalOptionRow} onPress={() => setPhotoModalVisible(false)}>
                            <Text style={styles.modalOptionText}>Cancel</Text>
                        </TouchableOpacity>
                    </Pressable>
                </Pressable>
            </Modal>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    flex: { flex: 1 },
    safeArea: { flex: 1, backgroundColor: COLORS.bg },
    scrollContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 120 }, // clears the bottom navbar
    backButton: {
        width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.surface,
        borderWidth: 1, borderColor: '#E3E8F2', alignItems: 'center', justifyContent: 'center',
    },
    headerTitle: { fontSize: 28, fontWeight: '700', color: COLORS.title, marginTop: 12 },
    identityRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 14, marginBottom: 20 },
    cameraBadge: {
        position: 'absolute', right: -2, bottom: -2, width: 34, height: 34, borderRadius: 17,
        borderWidth: 3, borderColor: COLORS.bg, backgroundColor: COLORS.blue,
        alignItems: 'center', justifyContent: 'center',
    },
    identityText: { flex: 1 },
    name: { fontSize: 19, fontWeight: '700', color: COLORS.ink },
    photoHint: { fontSize: 14, color: COLORS.muted, marginTop: 4 },
    sectionTitle: { fontSize: 17, fontWeight: '700', color: COLORS.title, marginBottom: 10 },
    sectionGap: { marginTop: 8 },
    field: { marginBottom: 16 },
    fieldLabel: {
        fontSize: 12, fontWeight: '600', color: '#4A5368', letterSpacing: 1,
        marginBottom: 6, textTransform: 'uppercase',
    },
    inputWrapper: {
        flexDirection: 'row', alignItems: 'center', height: 52, borderWidth: 1.5,
        borderColor: '#CBD3E3', borderRadius: 14, backgroundColor: COLORS.surface, paddingHorizontal: 14,
    },
    input: { flex: 1, fontSize: 15, color: COLORS.ink },
    daysRow: { flexDirection: 'row', justifyContent: 'space-between' },
    day: {
        width: 40, height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: '#CBD3E3',
        backgroundColor: COLORS.surface, alignItems: 'center', justifyContent: 'center',
    },
    daysText: { fontSize: 13, color: COLORS.muted, marginTop: 8 },
    timeRow: { flexDirection: 'row', gap: 10 },
    timeInput: { flex: 1, fontSize: 15, color: COLORS.ink },
    segment: {
        flexDirection: 'row', height: 52, borderWidth: 1.5, borderColor: '#CBD3E3',
        borderRadius: 14, backgroundColor: COLORS.surface, padding: 3,
    },
    segmentItem: { width: 52, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    selected: { backgroundColor: COLORS.title, borderColor: COLORS.title },
    choiceText: { fontSize: 14, fontWeight: '600', color: COLORS.muted },
    selectedText: { color: '#FFFFFF' },
    errorText: { color: COLORS.danger, fontSize: 13, textAlign: 'center', marginBottom: 8 },
    gradientButton: { borderRadius: 16, overflow: 'hidden', marginTop: 8 },
    buttonDisabled: { opacity: 0.7 },
    doneGradient: { height: 54, alignItems: 'center', justifyContent: 'center' },
    doneText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },

    // Dialogs
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.4)',
        justifyContent: 'center',
        paddingHorizontal: 40,
    },
    modalCard: {
        backgroundColor: '#FFFFFF',
        borderRadius: 12,
        paddingTop: 18,
        paddingBottom: 8,
        elevation: 8,
    },
    modalTitle: {
        fontSize: 18,
        fontWeight: '700',
        color: COLORS.title,
        paddingHorizontal: 24,
        marginBottom: 8,
    },
    modalOptionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 14,
        paddingHorizontal: 24,
    },
    modalOptionText: {
        fontSize: 15,
        color: '#333333',
    },
});

export default ServiceProviderEditProfile;