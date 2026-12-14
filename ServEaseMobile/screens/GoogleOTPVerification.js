import React, { useCallback, useEffect, useRef, useState, forwardRef } from 'react';
import {
    ActivityIndicator,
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
import { requestPhoneOtp, verifyPhoneOtp } from '../api/client';
import { useAuth, homeRouteFor } from '../context/auth_context';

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

const formatCooldown = (seconds) => {
    const s = Math.max(Number(seconds) || 0, 0);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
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

const OtpBoxes = ({ value, onChange, length = 6, error, disabled, autoFocus, onSubmit }) => {
    const inputRef = useRef(null);
    const [focused, setFocused] = useState(false);

    useEffect(() => {
        if (!autoFocus || disabled) return undefined;
        const timer = setTimeout(() => inputRef.current?.focus(), 150);
        return () => clearTimeout(timer);
    }, [autoFocus, disabled]);

    const activeIndex = focused && value.length < length ? value.length : -1;

    return (
        <View style={kit.otpWrap}>
            <View style={kit.otpRow} pointerEvents="none">
                {Array.from({ length }).map((_, i) => (
                    <View
                        key={i}
                        style={[
                            kit.otpBox,
                            i === activeIndex && kit.otpBoxActive,
                            !!error && kit.otpBoxError,
                            disabled && kit.otpBoxDisabled,
                        ]}
                    >
                        <Text style={kit.otpText}>{value[i] || ''}</Text>
                    </View>
                ))}
            </View>
            <TextInput
                ref={inputRef}
                value={value}
                onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, length))}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                selection={{ start: value.length, end: value.length }}
                keyboardType="number-pad"
                maxLength={length}
                textContentType="oneTimeCode"
                autoComplete="sms-otp"
                caretHidden
                editable={!disabled}
                onSubmitEditing={onSubmit}
                style={kit.otpHidden}
                accessibilityLabel={`${length}-digit verification code`}
            />
        </View>
    );
};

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

const Banner = ({ tone = 'error', children, style }) => {
    const palette = {
        error: { bg: COLORS.errorBg, fg: COLORS.error },
        success: { bg: COLORS.successBg, fg: COLORS.success },
        info: { bg: COLORS.infoBg, fg: COLORS.info },
    }[tone];
    return (
        <View style={[kit.banner, { backgroundColor: palette.bg }, style]} accessibilityLiveRegion="polite">
            <Text style={[kit.bannerText, { color: palette.fg }]}>{children}</Text>
        </View>
    );
};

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
    otpWrap: { height: 56, marginTop: 4, marginBottom: 12 },
    otpRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
    otpBox: {
        flex: 1, maxWidth: 52, height: 56, borderRadius: 14, backgroundColor: COLORS.white,
        borderWidth: 1.5, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center',
    },
    otpBoxActive: { borderColor: COLORS.primary, borderWidth: 2 },
    otpBoxError: { borderColor: COLORS.error },
    otpBoxDisabled: { opacity: 0.5 },
    otpText: { fontSize: 22, fontWeight: '700', color: COLORS.ink },
    otpHidden: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, opacity: 0 },
    buttonWrap: { borderRadius: 16, overflow: 'hidden', marginTop: 6 },
    buttonDisabled: { opacity: 0.6 },
    buttonGradient: { height: 54, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
    linkButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
    linkText: { fontSize: 14, fontWeight: '600', color: COLORS.primary },
    banner: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12 },
    bannerText: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
    chipWrap: { alignItems: 'center', marginBottom: 6 },
    chip: {
        flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: COLORS.successBg,
        borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6,
    },
    chipCheck: { fontSize: 13, fontWeight: '700', color: COLORS.success },
    chipText: { fontSize: 12, fontWeight: '600', color: COLORS.success },
});

const OTP_LENGTH = 6;
const DEFAULT_RESEND_SECONDS = 30;

// Step 2 of the Google first-time flow: enter the 6-digit SMS code sent to the number
// added on CompleteProfileScreen. On success the account is complete and the person
// lands on their home screen.
const GoogleOTPVerification = ({ navigation, route }) => {
    const { setUser, refreshUser, signOut } = useAuth();
    const phone = route.params?.phone;

    const [code, setCode] = useState('');
    const [error, setError] = useState('');
    const [info, setInfo] = useState('');
    const [verifying, setVerifying] = useState(false);
    const [resending, setResending] = useState(false);
    const [cooldown, setCooldown] = useState(Number(route.params?.resendAfter) || DEFAULT_RESEND_SECONDS);
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        return () => { isMountedRef.current = false; };
    }, []);

    // Opened without a number (e.g. restored state): go back to the phone step.
    useEffect(() => {
        if (!phone) navigation.replace('CompleteProfile');
    }, [phone, navigation]);

    // Resend countdown.
    useEffect(() => {
        if (cooldown <= 0) return undefined;
        const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
        return () => clearTimeout(timer);
    }, [cooldown]);

    const handleChange = (value) => {
        setCode(value);
        if (error) setError('');
        if (info) setInfo('');
    };

    const handleVerify = async () => {
        Keyboard.dismiss();
        if (verifying) return;
        if (code.length !== OTP_LENGTH) {
            setError(`Please enter the ${OTP_LENGTH}-digit code.`);
            return;
        }
        setVerifying(true);
        setError('');
        try {
            const data = await verifyPhoneOtp(phone, code);
            if (data?.user) setUser(data.user);
            const fresh = await refreshUser();
            navigation.reset({ index: 0, routes: [{ name: homeRouteFor(fresh.user, fresh.provider) }] });
        } catch (err) {
            if (!isMountedRef.current) return;
            setError(err.message || 'Verification failed. Please try again.');
            setCode('');
            setVerifying(false);
        }
    };

    const handleResend = async () => {
        if (resending || cooldown > 0 || !phone) return;
        setResending(true);
        setError('');
        setInfo('');
        try {
            const res = await requestPhoneOtp(phone);
            if (!isMountedRef.current) return;
            setCode('');
            setCooldown(Number(res?.resendAfter) || DEFAULT_RESEND_SECONDS);
            setInfo('We sent you a new code.');
        } catch (err) {
            if (isMountedRef.current) setError(err.message || 'Could not resend the code. Please try again.');
        } finally {
            if (isMountedRef.current) setResending(false);
        }
    };

    const handleChangeNumber = () => {
        if (navigation.canGoBack()) navigation.goBack();
        else navigation.replace('CompleteProfile');
    };

    const handleUseDifferentAccount = useCallback(async () => {
        try {
            await signOut();
        } catch {
            // Ignore: we still send the person back to the login screen.
        }
        navigation.reset({ index: 0, routes: [{ name: 'LoginScreen' }] });
    }, [signOut, navigation]);

    if (!phone) return null;

    return (
        <AuthScreen centered>
            <BrandMark size={72} />
            <View style={styles.chipGap} />
            <Chip>Google account connected</Chip>
            <Title>Verify your number</Title>
            <Subtitle style={styles.subtitle}>Enter the 6-digit code we sent to</Subtitle>
            <View style={styles.phoneRow}>
                <Text style={styles.phone}>{phone}</Text>
                <TextLink onPress={handleChangeNumber} disabled={verifying}>Change</TextLink>
            </View>

            <OtpBoxes
                value={code}
                onChange={handleChange}
                length={OTP_LENGTH}
                error={error}
                disabled={verifying}
                autoFocus
                onSubmit={handleVerify}
            />

            {error ? <Banner>{error}</Banner> : null}
            {!error && info ? <Banner tone="success">{info}</Banner> : null}

            <GradientButton title="Verify and continue" onPress={handleVerify} loading={verifying} />

            <View style={styles.resendBlock}>
                {cooldown > 0 ? (
                    <Text style={styles.resendText}>
                        Resend code in <Text style={styles.resendTime}>{formatCooldown(cooldown)}</Text>
                    </Text>
                ) : (
                    <TextLink onPress={handleResend} disabled={resending || verifying}>
                        {resending ? 'Sending...' : 'Resend code'}
                    </TextLink>
                )}
                <TextLink onPress={handleUseDifferentAccount} disabled={verifying}>
                    Use a different Google account
                </TextLink>
            </View>
        </AuthScreen>
    );
};

const styles = StyleSheet.create({
    chipGap: { height: 14 },
    subtitle: { marginBottom: 4 },
    phoneRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 14 },
    phone: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
    resendBlock: { alignItems: 'center', marginTop: 14 },
    resendText: { fontSize: 14, color: COLORS.muted, minHeight: 44, textAlignVertical: 'center', lineHeight: 44 },
    resendTime: { fontWeight: '700', color: COLORS.ink },
});

export default GoogleOTPVerification;