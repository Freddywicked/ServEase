import React, { useCallback, useEffect, useState, forwardRef } from 'react';
import {
    ActivityIndicator,
    BackHandler,
    Image,
    Keyboard,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { requestPhoneOtp } from '../api/client';
import { useAuth } from '../context/auth_context';

// ---------------------------------------------------------------------------
// UI pieces used by this screen. They live in this file on purpose so each
// screen is self-contained: a change or bug here cannot affect any other screen.
// ---------------------------------------------------------------------------
const COLORS = {
    bg: '#F5F7FB',
    ink: '#0B1B4D',
    brand: '#0A1F7A',
    primary: '#0255AF',
    muted: '#5B6475',
    label: '#4A5368',
    border: '#CBD3E3',
    placeholder: '#6B7385',
    divider: '#DDE3EF',
    error: '#C62828',
    errorBg: '#FDECEA',
    success: '#176B3A',
    successBg: '#E3F6EA',
    info: '#1A4FA3',
    infoBg: '#E6EFFD',
    tint: '#EAF1FB',
    white: '#FFFFFF',
};

const GRADIENT = ['#0255AF', '#04A5A5'];

const BackButton = ({ onPress }) => (
    <TouchableOpacity
        onPress={onPress}
        style={kit.backButton}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
    >
        <Image source={require('../assets/icon_back_button.png')} style={kit.backIcon} />
    </TouchableOpacity>
);

// Page shell: safe area, keyboard handling, scrolling and an optional back button.

const AuthScreen = forwardRef(({ children, onBack, centered = false, contentStyle }, ref) => (
    <SafeAreaView style={kit.safeArea}>
        <KeyboardAvoidingView style={kit.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView
                ref={ref}
                contentContainerStyle={[kit.container, centered && kit.containerCentered, contentStyle]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
            >
                {onBack ? <BackButton onPress={onBack} /> : null}
                {children}
            </ScrollView>
        </KeyboardAvoidingView>
    </SafeAreaView>
));

const BrandMark = ({ size = 72 }) => (
    <Image
        source={require('../assets/logo_servease.png')}
        style={{ width: size, height: size, resizeMode: 'contain', alignSelf: 'center' }}
        accessibilityLabel="ServEase"
    />
);

const Title = ({ children, style }) => (
    <Text style={[kit.title, style]} accessibilityRole="header">{children}</Text>
);

const Subtitle = ({ children, style }) => <Text style={[kit.subtitle, style]}>{children}</Text>;

const Field = ({
    label, error, hint, secure, footer, rightAdornment, onLayout, style, inputRef,
    onFocus, onBlur, ...inputProps
}) => {
    const [focused, setFocused] = useState(false);
    const [visible, setVisible] = useState(false);

    return (
        <View style={[kit.field, style]} onLayout={onLayout}>
            {label ? <Text style={kit.label}>{label}</Text> : null}
            <View style={[kit.inputWrapper, focused && kit.inputFocused, !!error && kit.inputError]}>
                <TextInput
                    ref={inputRef}
                    style={kit.input}
                    placeholderTextColor={COLORS.placeholder}
                    accessibilityLabel={label}
                    secureTextEntry={!!secure && !visible}
                    onFocus={(e) => { setFocused(true); if (onFocus) onFocus(e); }}
                    onBlur={(e) => { setFocused(false); if (onBlur) onBlur(e); }}
                    {...inputProps}
                />
                {secure ? (
                    <TouchableOpacity
                        onPress={() => setVisible((v) => !v)}
                        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                        accessibilityRole="button"
                        accessibilityLabel={visible ? 'Hide password' : 'Show password'}
                    >
                        <Image
                            source={require('../assets/icon_eye.png')}
                            style={[kit.eyeIcon, { tintColor: visible ? COLORS.primary : COLORS.muted }]}
                        />
                    </TouchableOpacity>
                ) : rightAdornment}
            </View>
            {footer}
            {error ? (
                <Text style={kit.errorText} accessibilityLiveRegion="polite">{error}</Text>
            ) : hint ? (
                <Text style={kit.hint}>{hint}</Text>
            ) : null}
        </View>
    );
};

// Tap-to-open field (date picker etc.) styled like Field.

const GradientButton = ({ title, onPress, loading, disabled, style }) => {
    const inactive = !!(disabled || loading);
    return (
        <TouchableOpacity
            activeOpacity={0.85}
            onPress={onPress}
            disabled={inactive}
            accessibilityRole="button"
            accessibilityState={{ disabled: inactive, busy: !!loading }}
            style={[kit.buttonWrap, inactive && kit.buttonDisabled, style]}
        >
            <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={kit.buttonGradient}>
                {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={kit.buttonText}>{title}</Text>}
            </LinearGradient>
        </TouchableOpacity>
    );
};

const TextLink = ({ children, onPress, disabled, style }) => (
    <TouchableOpacity
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="link"
        style={[kit.linkButton, style]}
        hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
    >
        <Text style={[kit.linkText, disabled && { color: COLORS.placeholder }]}>{children}</Text>
    </TouchableOpacity>
);

const Chip = ({ children }) => (
    <View style={kit.chipWrap}>
        <View style={kit.chip}>
            <Text style={kit.chipCheck}>✓</Text>
            <Text style={kit.chipText}>{children}</Text>
        </View>
    </View>
);

const kit = StyleSheet.create({
    backButton: {
        width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.white, borderWidth: 1,
        borderColor: '#E3E8F2', alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start', marginBottom: 8,
    },
    backIcon: { width: 12, height: 20, resizeMode: 'contain', tintColor: COLORS.brand },
    flex: { flex: 1 },
    safeArea: { flex: 1, backgroundColor: COLORS.bg },
    container: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32 },
    containerCentered: { justifyContent: 'center' },
    title: { fontSize: 26, fontWeight: '700', color: COLORS.brand, textAlign: 'center', marginTop: 14, marginBottom: 4 },
    subtitle: { fontSize: 15, lineHeight: 22, color: COLORS.muted, textAlign: 'center', marginBottom: 22, paddingHorizontal: 6 },
    field: { marginBottom: 14 },
    label: {
        fontSize: 12, fontWeight: '600', letterSpacing: 1, color: COLORS.label,
        textTransform: 'uppercase', marginBottom: 6,
    },
    inputWrapper: {
        flexDirection: 'row', alignItems: 'center', minHeight: 52, backgroundColor: COLORS.white,
        borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 14, paddingHorizontal: 14,
    },
    inputFocused: { borderColor: COLORS.primary },
    inputError: { borderColor: COLORS.error },
    input: { flex: 1, fontSize: 15, color: COLORS.ink, paddingVertical: 0, minHeight: 48 },
    eyeIcon: { width: 20, height: 20, resizeMode: 'contain' },
    errorText: { color: COLORS.error, fontSize: 12, marginTop: 6 },
    hint: { color: COLORS.muted, fontSize: 12, marginTop: 6 },
    buttonWrap: { borderRadius: 16, overflow: 'hidden', marginTop: 6 },
    buttonDisabled: { opacity: 0.6 },
    buttonGradient: { height: 54, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
    linkButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
    linkText: { fontSize: 14, fontWeight: '600', color: COLORS.primary },
    chipWrap: { alignItems: 'center', marginBottom: 6 },
    chip: {
        flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.successBg,
        borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6,
    },
    chipCheck: { fontSize: 13, fontWeight: '700', color: COLORS.success },
    chipText: { fontSize: 12, fontWeight: '600', color: COLORS.success },
});

const PHONE_RE = /^(09|\+639)\d{9}$/;
const DEFAULT_RESEND_SECONDS = 30;

// Step 1 of the Google first-time flow: add a mobile number and request the code.
// The code itself is entered on GoogleOTPVerification.
const CompleteProfileScreen = ({ navigation }) => {
    const { signOut } = useAuth();
    const [phone, setPhone] = useState('');
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const normalizedPhone = phone.trim().replace(/[\s-]/g, '');

    const handleUseDifferentAccount = useCallback(async () => {
        try {
            await signOut();
        } catch {
            // Ignore: we still send the person back to the login screen.
        }
        navigation.reset({ index: 0, routes: [{ name: 'LoginScreen' }] });
    }, [signOut, navigation]);

    useEffect(() => {
        const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
            handleUseDifferentAccount();
            return true;
        });
        return () => subscription.remove();
    }, [handleUseDifferentAccount]);

    const handleSendCode = async () => {
        Keyboard.dismiss();
        if (submitting) return;
        setError('');
        if (!PHONE_RE.test(normalizedPhone)) {
            setError('Enter a valid PH mobile number (09XXXXXXXXX or +639XXXXXXXXX).');
            return;
        }
        setSubmitting(true);
        try {
            const res = await requestPhoneOtp(normalizedPhone);
            navigation.navigate('GoogleOTPVerification', {
                phone: normalizedPhone,
                resendAfter: Number(res?.resendAfter) || DEFAULT_RESEND_SECONDS,
            });
        } catch (err) {
            setError(err.message || 'Failed to send the code. Please try again.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <AuthScreen centered>
            <BrandMark size={72} />
            <View style={styles.chipGap} />
            <Chip>Google account connected</Chip>
            <Title>One more step</Title>
            <Subtitle>Add and verify your mobile number to finish setting up your ServEase account.</Subtitle>

            <Field
                label="Phone number"
                placeholder="09XX XXX XXXX"
                value={phone}
                onChangeText={(text) => { setPhone(text); if (error) setError(''); }}
                error={error}
                hint="We will text you a 6-digit code."
                keyboardType="phone-pad"
                autoCapitalize="none"
                autoComplete="tel"
                textContentType="telephoneNumber"
                returnKeyType="send"
                onSubmitEditing={handleSendCode}
                editable={!submitting}
            />

            <GradientButton title="Send verification code" onPress={handleSendCode} loading={submitting} />

            <View style={styles.linkRow}>
                <TextLink onPress={handleUseDifferentAccount}>Use a different Google account</TextLink>
            </View>
        </AuthScreen>
    );
};

const styles = StyleSheet.create({
    chipGap: { height: 14 },
    linkRow: { alignItems: 'center', marginTop: 20 },
});

export default CompleteProfileScreen;