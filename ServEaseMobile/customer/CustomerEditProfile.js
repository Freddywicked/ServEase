import React, { useEffect, useState } from 'react';
import {
    View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet,
    ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Modal, Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { launchImageLibrary, launchCamera } from 'react-native-image-picker';
import { useAuth } from '../context/auth_context';
import { fetchMyProfile, updateMyProfile, uploadMyPhoto } from '../api/customerProfile';
import { Avatar, RoleChip, COLORS, GRADIENT, roleLabelOf } from '../components/profile_ui';
import { CameraIcon, ChevronLeftIcon } from '../assets/icons';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CustomerEditProfile = ({ navigation }) => {
    const { user, refreshUser } = useAuth();
    const [saved, setSaved] = useState({
        name: user?.name || '',
        email: user?.email || '',
        address: user?.address || '',
        photoUrl: user?.photoUrl || null,
    });
    const [email, setEmail] = useState(user?.email || '');
    const [address, setAddress] = useState(user?.address || '');
    const [newPhoto, setNewPhoto] = useState(null); // { uri, fileName, type } picked, not yet uploaded
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [photoModalVisible, setPhotoModalVisible] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const profile = await fetchMyProfile();
                if (!active) return;
                const next = {
                    name: profile?.name || '',
                    email: profile?.email || '',
                    address: profile?.address || '',
                    photoUrl: profile?.photoUrl || null,
                };
                setSaved(next);
                setEmail(next.email);
                setAddress(next.address);
            } catch (e) {
                if (active) setError(e.message || 'Could not load your profile.');
            } finally {
                if (active) setLoading(false);
            }
        })();
        return () => { active = false; };
    }, []);

    const photoOptions = {
        mediaType: 'photo',
        quality: 0.7,
        maxWidth: 800,
        maxHeight: 800,
    };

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

    const handleDone = async () => {
        setError('');
        const trimmedEmail = email.trim();
        const trimmedAddress = address.trim();

        if (!EMAIL_REGEX.test(trimmedEmail)) {
            setError('Please enter a valid email address.');
            return;
        }

        const fields = {};
        if (trimmedEmail !== saved.email) fields.email = trimmedEmail;
        if (trimmedAddress !== saved.address) fields.address = trimmedAddress;

        if (!Object.keys(fields).length && !newPhoto) {
            navigation.goBack();
            return;
        }

        setSaving(true);
        try {
            if (Object.keys(fields).length) await updateMyProfile(fields);
            if (newPhoto) await uploadMyPhoto(newPhoto.uri, newPhoto.fileName, newPhoto.type);
            await refreshUser();
            navigation.goBack();
        } catch (e) {
            setError(e.fieldErrors?.email || e.fieldErrors?.address || e.message || 'Could not save your changes. Please try again.');
        } finally {
            setSaving(false);
        }
    };

    const roleLabel = roleLabelOf(user?.role);

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <KeyboardAvoidingView
                style={styles.flex}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
                <ScrollView
                    contentContainerStyle={styles.scrollContent}
                    keyboardShouldPersistTaps="handled"
                >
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
                            disabled={loading || saving}
                            accessibilityRole="button"
                            accessibilityLabel="Change profile photo"
                        >
                            <Avatar uri={newPhoto?.uri || saved.photoUrl} name={saved.name} size={96} />
                            <View style={styles.cameraBadge}>
                                <CameraIcon width={18} height={18} color="#FFFFFF" />
                            </View>
                        </TouchableOpacity>
                        <View style={styles.identityText}>
                            <Text style={styles.name}>{saved.name}</Text>
                            <Text style={styles.photoHint}>Tap the camera to change your photo</Text>
                            <RoleChip label={roleLabel} />
                        </View>
                    </View>

                    <Text style={styles.sectionTitle}>Account Details</Text>

                    <View style={styles.field}>
                        <Text style={styles.fieldLabel}>Email Address</Text>
                        <View style={styles.inputWrapper}>
                            <TextInput
                                style={styles.input}
                                value={email}
                                onChangeText={setEmail}
                                placeholder="Email address"
                                placeholderTextColor="#6B7385"
                                keyboardType="email-address"
                                autoCapitalize="none"
                                autoCorrect={false}
                                editable={!loading && !saving}
                            />
                        </View>
                    </View>

                    <View style={styles.field}>
                        <Text style={styles.fieldLabel}>Address</Text>
                        <View style={styles.inputWrapper}>
                            <TextInput
                                style={styles.input}
                                value={address}
                                onChangeText={setAddress}
                                placeholder="Address"
                                placeholderTextColor="#6B7385"
                                editable={!loading && !saving}
                            />
                        </View>
                    </View>

                    <View style={styles.spacer} />
                    {error ? <Text style={styles.errorText}>{error}</Text> : null}

                    <TouchableOpacity
                        style={[styles.gradientButton, (loading || saving) && styles.buttonDisabled]}
                        onPress={handleDone}
                        disabled={loading || saving}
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

            <Modal
                visible={photoModalVisible}
                transparent
                animationType="fade"
                onRequestClose={() => setPhotoModalVisible(false)}
            >
                <Pressable style={styles.modalBackdrop} onPress={() => setPhotoModalVisible(false)}>
                    <Pressable style={styles.modalCard} onPress={() => {}}>
                        <Text style={styles.modalTitle}>Profile photo</Text>
                        <TouchableOpacity style={styles.modalOption} onPress={handleChooseFromGallery}>
                            <Text style={styles.modalOptionText}>Choose from gallery</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.modalOption} onPress={handleTakePhoto}>
                            <Text style={styles.modalOptionText}>Take photo</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.modalOption} onPress={() => setPhotoModalVisible(false)}>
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
    scrollContent: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 120 }, // clears the bottom navbar
    backButton: {
        width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.surface,
        borderWidth: 1, borderColor: '#E3E8F2', alignItems: 'center', justifyContent: 'center',
    },
    headerTitle: { fontSize: 28, fontWeight: '700', color: COLORS.title, marginTop: 14 },
    identityRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 16, marginBottom: 24 },
    cameraBadge: {
        position: 'absolute', right: -2, bottom: -2, width: 36, height: 36, borderRadius: 18,
        borderWidth: 3, borderColor: COLORS.bg, backgroundColor: COLORS.blue,
        alignItems: 'center', justifyContent: 'center',
    },
    identityText: { flex: 1, alignItems: 'flex-start' },
    name: { fontSize: 20, fontWeight: '700', color: COLORS.ink },
    photoHint: { fontSize: 14, color: COLORS.muted, marginTop: 4, marginBottom: 6 },
    sectionTitle: { fontSize: 16, fontWeight: '700', color: COLORS.ink, marginBottom: 12 },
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
    spacer: { flex: 1, minHeight: 8 },
    errorText: { color: COLORS.danger, fontSize: 13, textAlign: 'center', marginBottom: 8 },
    gradientButton: { borderRadius: 16, overflow: 'hidden' },
    buttonDisabled: { opacity: 0.7 },
    doneGradient: { height: 54, alignItems: 'center', justifyContent: 'center' },
    doneText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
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
    modalOption: {
        paddingVertical: 14,
        paddingHorizontal: 24,
    },
    modalOptionText: {
        fontSize: 15,
        color: '#333333',
    },
});

export default CustomerEditProfile;