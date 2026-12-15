import React, { useState } from 'react';
import {
    View,
    Text,
    ScrollView,
    StyleSheet,
    Alert,
    KeyboardAvoidingView,
    Platform,
    TextInput,
    TouchableOpacity,
    ActivityIndicator,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { notifyAdditionalParts } from '../api/providerWork_api';
import { InfoIcon, ChevronLeftIcon } from '../assets/icons';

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

// Info banner (AI suggestion, hints). Icon is an svg component.
const InfoBox = ({ icon: Icon, children, tone = 'blue', style }) => {
    const palette = tone === 'amber'
        ? { bg: P.amberSoft, fg: P.amberInk, icon: P.amberInk }
        : { bg: P.tint, fg: P.tintInk, icon: P.blue };
    return (
        <View style={[ui.infoBox, { backgroundColor: palette.bg }, style]}>
            {Icon ? <Icon width={18} height={18} color={palette.icon} style={ui.infoIcon} /> : null}
            <Text style={[ui.infoText, { color: palette.fg }]}>{children}</Text>
        </View>
    );
};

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



const JobAdditionalParts = ({ navigation, route }) => {
    const jobId = route?.params?.jobId;

    const [additionalCost, setAdditionalCost] = useState('');
    const [notes, setNotes] = useState('');
    const [sending, setSending] = useState(false);

    const handleBack = () => navigation.goBack();

    // Keep digits and a single decimal point.
    const handleCostChange = (text) => {
        const cleaned = text.replace(/[^0-9.]/g, '');
        const [whole, ...rest] = cleaned.split('.');
        setAdditionalCost(rest.length ? `${whole}.${rest.join('').slice(0, 2)}` : whole);
    };

    const handleSendRequest = async () => {
        if (sending) return;
        const amount = Number(additionalCost);
        if (!additionalCost.trim() || Number.isNaN(amount) || amount <= 0) {
            Alert.alert('Enter the additional cost', 'Please enter an amount greater than zero.');
            return;
        }
        if (!jobId) {
            Alert.alert('Unable to send request', 'This job could not be identified. Go back and try again.');
            return;
        }
        setSending(true);
        try {
            await notifyAdditionalParts(jobId, { additionalCost: amount, notes: notes.trim() });
            Alert.alert('Request sent', 'The customer has been notified about the additional parts.', [
                { text: 'OK', onPress: () => navigation.goBack() },
            ]);
        } catch (error) {
            Alert.alert('Unable to send request', error?.message || 'Please check your connection and try again.');
        } finally {
            setSending(false);
        }
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
                    <BackButton onPress={handleBack} />
                    <ScreenTitle style={styles.title}>Additional parts</ScreenTitle>
                    <Text style={styles.subtitle}>Explain the unexpected additional parts to the customer.</Text>

                    <Field
                        label="Additional cost"
                        prefix="₱"
                        placeholder="0.00"
                        keyboardType="decimal-pad"
                        value={additionalCost}
                        onChangeText={handleCostChange}
                        style={styles.gap}
                    />
                    <Field
                        label="Notes"
                        multiline
                        placeholder="Parts needed, timeline..."
                        value={notes}
                        onChangeText={setNotes}
                    />
                    <InfoBox icon={InfoIcon} style={styles.info}>
                        The customer will be asked to approve this before you continue.
                    </InfoBox>
                </ScrollView>
                <FooterBar>
                    <GradientButton label="Send request" onPress={handleSendRequest} loading={sending} />
                </FooterBar>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: P.bg },
    flex: { flex: 1 },
    scrollContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24 },
    title: { marginTop: 12, marginBottom: 6 },
    subtitle: { fontSize: 15, lineHeight: 22, color: P.muted, marginBottom: 18 },
    gap: { marginBottom: 16 },
    info: { marginTop: 14 },
});

export default JobAdditionalParts;
