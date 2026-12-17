import React, { useState } from 'react';
import { View, Image, Text, TouchableOpacity, ScrollView, StyleSheet, Alert, Modal, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { CameraIcon, CheckCircleIcon, CheckIcon, ChevronLeftIcon, ShieldIcon, UploadIcon } from '../assets/icons';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { errorCodes, isErrorWithCode, pick, types as DocumentPickerTypes } from '@react-native-documents/picker';
import { useAuth } from '../context/auth_context';
import { submitServiceProviderApplication } from '../api/client';
import TermsAndPrivacy from '../components/TermsandPrivacy';

const GRADIENT = ['#0057B8', '#00897B'];
const START = { x: 0, y: 0 };
const END = { x: 1, y: 0 };

// Not in the icon set, so drawn here.
const IdCardIcon = ({ size, color }) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Rect x="2" y="5" width="20" height="14" rx="2" />
        <Circle cx="8" cy="12" r="2.5" />
        <Path d="M13 10h6M13 14h5" />
    </Svg>
);
const DocumentIcon = ({ size, color }) => (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M6 2h9l5 5v15H6z" />
        <Path d="M14 2v6h6M9 13h8M9 17h8" />
    </Svg>
);

const ServiceProviderVerification = ({ navigation, route }) => {
    const { refreshUser } = useAuth();

    const [validId, setValidId] = useState(null); // { uri, type, fileName } from the image picker
    const [selfie, setSelfie] = useState(null); // { uri, type, fileName }
    const [supportingDocs, setSupportingDocs] = useState([]); // [{ uri, type, name }], optional
    const [certifyTrue, setCertifyTrue] = useState(false);
    const [agreeTerms, setAgreeTerms] = useState(false);
    const [showApprovalModal, setShowApprovalModal] = useState(false);
    const [showTerms, setShowTerms] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const pickImage = (title, onPicked) => {
        Alert.alert(title, 'Choose a source', [
            {
                text: 'Take Photo',
                onPress: async () => {
                    const result = await launchCamera({ mediaType: 'photo', quality: 0.8 });
                    if (result.didCancel || result.errorCode) return;
                    const asset = result.assets?.[0];
                    if (asset) onPicked(asset);
                },
            },
            {
                text: 'Choose from Gallery',
                onPress: async () => {
                    const result = await launchImageLibrary({ mediaType: 'photo', quality: 0.8 });
                    if (result.didCancel || result.errorCode) return;
                    const asset = result.assets?.[0];
                    if (asset) onPicked(asset);
                },
            },
            { text: 'Cancel', style: 'cancel' },
        ]);
    };

    const handleUploadValidId = () => {
        pickImage('Upload Valid ID', setValidId);
    };

    const handleUploadSelfie = () => {
        pickImage('Selfie Verification', setSelfie);
    };

    const handleUploadSupportingDocs = async () => {
        try {
            const results = await pick({
                type: [DocumentPickerTypes.pdf, DocumentPickerTypes.images],
                allowMultiSelection: true,
            });
            setSupportingDocs(results);
        } catch (err) {
            const isCancellation = isErrorWithCode(err) && err.code === errorCodes.OPERATION_CANCELED;
            if (!isCancellation) {
                Alert.alert('Upload Failed', "Couldn't select the file. Please try again.");
            }
        }
    };

    const toFormDataFile = (file, fallbackName) => ({
        uri: file.uri,
        type: file.type || 'application/octet-stream',
        name: file.fileName || file.name || fallbackName,
    });

    const handleSubmit = async () => {
        if (!validId) {
            Alert.alert('Valid ID Required', 'Please upload a valid government-issued ID.');
            return;
        }
        if (!selfie) {
            Alert.alert('Selfie Required', 'Please upload a selfie for verification.');
            return;
        }
        if (!certifyTrue) {
            Alert.alert('Certification Required', 'Please certify that all information provided is true and correct.');
            return;
        }
        if (!agreeTerms) {
            Alert.alert('Agreement Required', "Please agree to ServEase's Terms of Service and Privacy Policy.");
            return;
        }

        setSubmitting(true);
        try {
            const {
                selectedCategories = [],
                companyName = '',
                companyAddress = '',
                homeRepairServices = [],
                otherServices = [],
                otherService,
                yearsOfExperience,
                offersHomeServices,
                homeServiceRadiusKm,
            } = route.params?.serviceCategory || {};

            const formData = new FormData();
            formData.append('selectedCategories', JSON.stringify(selectedCategories));
            formData.append('companyName', companyName);
            formData.append('companyAddress', companyAddress);
            formData.append('homeRepairServices', JSON.stringify(homeRepairServices));
            formData.append('otherServices', JSON.stringify(otherServices));
            if (otherService) formData.append('otherService', otherService);
            formData.append('yearsOfExperience', String(yearsOfExperience ?? ''));
            formData.append('offersHomeServices', offersHomeServices === 'yes' ? 'yes' : 'no');
            if (offersHomeServices === 'yes' && homeServiceRadiusKm) {
                formData.append('homeServiceRadiusKm', String(homeServiceRadiusKm));
            }
            formData.append('validId', toFormDataFile(validId, 'valid_id.jpg'));
            formData.append('selfie', toFormDataFile(selfie, 'selfie.jpg'));
            supportingDocs.forEach((doc, index) => {
                formData.append('supportingDocs', toFormDataFile(doc, `document_${index}.pdf`));
            });
            await submitServiceProviderApplication(formData);
            await refreshUser();
            setShowApprovalModal(true);
        } catch (error) {
            Alert.alert('Submission Failed', error.message || 'Something went wrong. Please try again.');
        } finally {
            setSubmitting(false);
        }
    };

    const openTerms = () => {
        setShowTerms(true);
    };

    const handleApprovalModalClose = () => {
        setShowApprovalModal(false);
        navigation.reset({
            index: 0,
            routes: [{ name: 'CustomerDashboard', params: { pendingApproval: true } }],
        });
    };

    const renderUploadBox = (label, subtitle, fileText, Icon, onPress) => (
        <View>
            <Text style={styles.label}>{label}</Text>
            <TouchableOpacity
                style={[styles.uploadBox, fileText && styles.uploadBoxDone]}
                onPress={onPress}
                disabled={submitting}
                accessibilityRole="button"
                accessibilityLabel={`${label}: ${fileText || 'tap to upload'}`}
            >
                <View style={styles.uploadTile}>
                    <Icon width={22} height={22} size={22} color="#0057B8" />
                </View>
                <View style={styles.uploadBody}>
                    <Text style={styles.uploadTitle} numberOfLines={1} ellipsizeMode="middle">
                        {fileText || 'Tap to upload'}
                    </Text>
                    <Text style={styles.uploadSubtitle}>{fileText ? 'Tap to change' : subtitle}</Text>
                </View>
                {fileText ? (
                    <CheckCircleIcon width={22} height={22} color="#176B3A" />
                ) : (
                    <UploadIcon width={22} height={22} color="#0057B8" />
                )}
            </TouchableOpacity>
        </View>
    );

    const renderCheckbox = (label, checked, onToggle) => (
        <TouchableOpacity
            style={styles.checkboxRow}
            onPress={onToggle}
            disabled={submitting}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
        >
            {checked ? (
                <LinearGradient colors={GRADIENT} start={START} end={END} style={styles.checkbox}>
                    <CheckIcon width={16} height={16} color="#FFFFFF" />
                </LinearGradient>
            ) : (
                <View style={[styles.checkbox, styles.checkboxEmpty]} />
            )}
            <Text style={styles.checkboxLabel}>{label}</Text>
        </TouchableOpacity>
    );

    return (
        <SafeAreaView style={styles.safeArea}>
            <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
                <TouchableOpacity
                    style={styles.backButton}
                    onPress={() => navigation.goBack()}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    disabled={submitting}
                >
                    <ChevronLeftIcon width={22} height={22} color="#0A1F7A" />
                </TouchableOpacity>
                <Text style={styles.title}>Apply as Service Provider</Text>
                <View style={styles.progressContainer}>
                    <LinearGradient colors={GRADIENT} start={START} end={END} style={styles.progressSegment} />
                    <LinearGradient colors={GRADIENT} start={START} end={END} style={styles.progressSegment} />
                </View>
                <Text style={styles.stepText}>Step 2 of 2 · Verification</Text>

                <Text style={[styles.sectionTitle, styles.sectionSpacing]}>Verification requirements</Text>

                {renderUploadBox('Valid ID', 'Government-issued ID', validId ? validId.fileName || 'Photo selected' : null, IdCardIcon, handleUploadValidId)}
                {renderUploadBox('Selfie verification', 'Face the camera in good light', selfie ? selfie.fileName || 'Photo selected' : null, CameraIcon, handleUploadSelfie)}
                {renderUploadBox(
                    'Supporting documents',
                    'Certificates, licenses (optional)',
                    supportingDocs.length > 0 ? `${supportingDocs.length} file(s) selected` : null,
                    DocumentIcon,
                    handleUploadSupportingDocs
                )}

                <View style={styles.privacyRow}>
                    <ShieldIcon width={18} height={18} color="#0057B8" />
                    <Text style={styles.privacyText}>Your documents are only used to verify your identity.</Text>
                </View>

                {renderCheckbox('I certify that all information provided is true and correct.', certifyTrue, () => setCertifyTrue((prev) => !prev))}
                {renderCheckbox(
                    <>
                        I agree to ServEase's{' '}
                        <Text style={styles.link} onPress={openTerms}>Terms of Service and Privacy Policy</Text>
                    </>,
                    agreeTerms,
                    () => setAgreeTerms((prev) => !prev)
                )}

                <TouchableOpacity
                    style={[styles.primaryButton, styles.submitSpacing]}
                    onPress={handleSubmit}
                    disabled={submitting}
                    accessibilityRole="button"
                >
                    <LinearGradient colors={GRADIENT} start={START} end={END} style={styles.primaryGradient}>
                        {submitting ? (
                            <ActivityIndicator color="#FFFFFF" />
                        ) : (
                            <Text style={styles.primaryText}>Submit</Text>
                        )}
                    </LinearGradient>
                </TouchableOpacity>
            </ScrollView>

            <Modal visible={showApprovalModal} transparent animationType="fade" onRequestClose={handleApprovalModalClose}>
                <View style={styles.modalOverlay}>
                    <View style={styles.modalCard}>
                        <View style={styles.modalIcon}>
                            <ShieldIcon width={30} height={30} color="#0057B8" />
                        </View>
                        <Text style={styles.modalText}>
                            Wait for the admin approval to verify your application. Thank you!
                        </Text>
                        <TouchableOpacity
                            style={[styles.primaryButton, styles.modalButton]}
                            onPress={handleApprovalModalClose}
                            accessibilityRole="button"
                        >
                            <LinearGradient colors={GRADIENT} start={START} end={END} style={styles.primaryGradient}>
                                <Text style={styles.primaryText}>OK</Text>
                            </LinearGradient>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            <TermsAndPrivacy visible={showTerms} onClose={() => setShowTerms(false)} />
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#F5F7FB' },
    container: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 },
    backButton: {
        width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF',
        borderWidth: 1, borderColor: '#E3E8F2', alignItems: 'center', justifyContent: 'center',
    },
    title: { fontSize: 26, fontWeight: '700', color: '#0A1F7A', textAlign: 'center', marginTop: 14 },
    progressContainer: { flexDirection: 'row', gap: 8, marginTop: 14, marginBottom: 6 },
    progressSegment: { flex: 1, height: 6, borderRadius: 3, backgroundColor: '#DDE3EF' },
    stepText: { fontSize: 14, color: '#5B6475', marginBottom: 14 },
    sectionTitle: { fontSize: 18, fontWeight: '700', color: '#0A1F7A', marginBottom: 4 },
    label: {
        fontSize: 12, fontWeight: '600', color: '#4A5368', letterSpacing: 1,
        textTransform: 'uppercase', marginBottom: 6,
    },
    hint: { fontSize: 12, color: '#5B6475', marginTop: 6 },
    primaryButton: { borderRadius: 16, overflow: 'hidden' },
    primaryGradient: { height: 54, alignItems: 'center', justifyContent: 'center' },
    primaryText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
    sectionSpacing: { marginBottom: 12 },
    uploadBox: {
        flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14,
        borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#9AA7C2', borderRadius: 16,
        backgroundColor: '#FFFFFF', marginBottom: 12,
    },
    uploadBoxDone: { borderStyle: 'solid', borderColor: '#0057B8' },
    uploadTile: {
        width: 40, height: 40, borderRadius: 12, backgroundColor: '#EAF1FB',
        alignItems: 'center', justifyContent: 'center',
    },
    uploadBody: { flex: 1 },
    uploadTitle: { fontSize: 15, fontWeight: '600', color: '#0B1B4D' },
    uploadSubtitle: { fontSize: 13, color: '#5B6475', marginTop: 2 },
    privacyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, marginBottom: 16 },
    privacyText: { flex: 1, fontSize: 12, color: '#5B6475' },
    checkboxRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 12 },
    checkbox: { width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
    checkboxEmpty: { borderWidth: 2, borderColor: '#8A93A6', backgroundColor: '#FFFFFF' },
    checkboxLabel: { flex: 1, fontSize: 14, lineHeight: 20, color: '#0B1B4D' },
    link: { color: '#0057B8', fontWeight: '600' },
    submitSpacing: { marginTop: 8 },
    modalOverlay: {
        flex: 1, backgroundColor: 'rgba(11, 27, 77, 0.5)', justifyContent: 'center',
        alignItems: 'center', paddingHorizontal: 32,
    },
    modalCard: { width: '100%', backgroundColor: '#FFFFFF', borderRadius: 20, padding: 24, alignItems: 'center' },
    modalIcon: {
        width: 60, height: 60, borderRadius: 30, backgroundColor: '#EAF1FB',
        alignItems: 'center', justifyContent: 'center', marginBottom: 14,
    },
    modalText: { fontSize: 15, lineHeight: 22, color: '#0B1B4D', textAlign: 'center', marginBottom: 20 },
    modalButton: { alignSelf: 'stretch' },
});

export default ServiceProviderVerification;