import React, { useCallback, useEffect, useMemo, useRef, useState, forwardRef } from 'react';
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
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ACCOUNT_CREATED_KEY } from './SplashScreen';
import { requestOtp, register } from '../api/client';
import { useAuth } from '../context/auth_context';
import { isValidChannel, maskedDestination } from '../utils/otpChannel';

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
});

const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 30; // matches otp.resendCooldownSeconds on the backend

const OTPVerification = ({ navigation, route }) => {
    const { setUser } = useAuth();
    const baseForm = route.params?.form;
    const channel = route.params?.channel; // 'sms' | 'email', chosen on SendOTP

    // Only reachable from SendOTP, which passes `fromSignup: true`, the form and the channel.
    const isAccountCreation = route.params?.fromSignup === true && !!baseForm && isValidChannel(channel);
    const form = useMemo(
        () => (baseForm ? { ...baseForm, otpChannel: channel } : null),
        [baseForm, channel]
    );
    const destination = isAccountCreation ? maskedDestination(channel, baseForm) : '';

    const [code, setCode] = useState('');
    const [error, setError] = useState('');
    const [sendStatus, setSendStatus] = useState('sending'); // 'sending' | 'sent' | 'failed'
    const [sendError, setSendError] = useState('');
    const [sendFieldErrors, setSendFieldErrors] = useState(null);
    const [cooldown, setCooldown] = useState(0);
    const [verifying, setVerifying] = useState(false);

    const hasRequestedRef = useRef(false);
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        return () => { isMountedRef.current = false; };
    }, []);

    useEffect(() => {
        if (!isAccountCreation) {
            navigation.replace(baseForm ? 'SendOTP' : 'SignupScreen', baseForm ? { form: baseForm } : undefined);
        }
    }, [isAccountCreation, baseForm, navigation]);

    const sendOtp = useCallback(async () => {
        setSendStatus('sending');
        setSendError('');
        setSendFieldErrors(null);
        setError('');
        try {
            await requestOtp(form);
            if (!isMountedRef.current) return;
            setSendStatus('sent');
            setCooldown(RESEND_COOLDOWN_SECONDS);
            setCode('');
        } catch (err) {
            if (!isMountedRef.current) return;
            setSendStatus('failed');
            setSendError(err.message || 'We could not send the code. Please try again.');
            setSendFieldErrors(err.fieldErrors || null);
        }
    }, [form]);

    // Send the code once when the screen opens.
    useEffect(() => {
        if (!isAccountCreation || hasRequestedRef.current) return;
        hasRequestedRef.current = true;
        sendOtp();
    }, [isAccountCreation, sendOtp]);

    // Resend countdown.
    useEffect(() => {
        if (cooldown <= 0) return undefined;
        const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
        return () => clearTimeout(timer);
    }, [cooldown]);

    const handleEditDetails = () => {
        const params = { serverErrors: sendFieldErrors };
        if (typeof navigation.popTo === 'function') navigation.popTo('SignupScreen', params);
        else navigation.navigate('SignupScreen', params);
    };

    // Back to the SendOTP screen to pick the other channel.
    const handleChangeMethod = () => {
        if (navigation.canGoBack()) navigation.goBack();
        else navigation.replace('SendOTP', { form: baseForm });
    };

    const handleChange = (value) => {
        setCode(value);
        if (error) setError('');
    };

    const handleVerify = async () => {
        Keyboard.dismiss();
        if (sendStatus !== 'sent' || verifying) return;
        if (code.length !== OTP_LENGTH) {
            setError('Please enter the complete 6-digit code.');
            return;
        }
        setVerifying(true);
        try {
            const user = await register(form, code);
            setUser(user);
            try {
                // Remember that an account exists so the splash screen skips Get Started.
                await AsyncStorage.setItem(ACCOUNT_CREATED_KEY, 'true');
            } catch (storageError) {
                // Non-fatal: the splash will fall back to the Get Started flow.
            }
            // Every new account starts as a customer (BR-02). Becoming a service provider
            // is done later from CustomerProfile -> "Apply as Service Provider".
            navigation.reset({ index: 0, routes: [{ name: 'CustomerDashboard' }] });
        } catch (err) {
            if (isMountedRef.current) {
                setError(err.message || 'Verification failed. Please try again.');
            }
        } finally {
            if (isMountedRef.current) setVerifying(false);
        }
    };

    if (!isAccountCreation) {
        return null;
    }
    const canVerify = sendStatus === 'sent' && !verifying;
    const isEmail = channel === 'email';

    return (
        <AuthScreen onBack={handleChangeMethod}>
            <BrandMark size={64} />
            <Title>{isEmail ? 'Verify your email' : 'Verify your phone number'}</Title>

            {sendStatus === 'sending' && (
                <View style={styles.statusRow}>
                    <ActivityIndicator size="small" color={COLORS.primary} />
                    <Text style={styles.statusText}>Sending the 6-digit code to {destination}...</Text>
                </View>
            )}
            {sendStatus === 'sent' && (
                <Subtitle>
                    Enter the 6-digit code sent to{'\n'}
                    <Text style={styles.bold}>{destination}</Text>
                </Subtitle>
            )}
            {sendStatus === 'failed' && (
                <View style={styles.failedBox}>
                    <Text style={styles.failedText}>{sendError}</Text>
                    <View style={styles.failedActions}>
                        <TextLink onPress={sendOtp}>Try again</TextLink>
                        <TextLink onPress={handleChangeMethod}>Change method</TextLink>
                        <TextLink onPress={handleEditDetails}>Edit details</TextLink>
                    </View>
                </View>
            )}

            <OtpBoxes
                value={code}
                onChange={handleChange}
                length={OTP_LENGTH}
                error={error}
                disabled={!canVerify}
                autoFocus
                onSubmit={handleVerify}
            />

            {error ? <Banner>{error}</Banner> : null}

            <GradientButton title="Verify" onPress={handleVerify} loading={verifying} disabled={!canVerify} />

            {sendStatus === 'sent' && (
                <View style={styles.footer}>
                    {cooldown > 0 ? (
                        <Text style={styles.resendText}>
                            Resend code in <Text style={styles.resendTime}>{formatCooldown(cooldown)}</Text>
                        </Text>
                    ) : (
                        <TextLink onPress={sendOtp} disabled={verifying}>Resend code</TextLink>
                    )}
                    <TextLink onPress={handleChangeMethod} disabled={verifying}>Change method</TextLink>
                </View>
            )}
        </AuthScreen>
    );
};

const styles = StyleSheet.create({
    statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 22 },
    statusText: { fontSize: 14, color: COLORS.muted },
    bold: { fontWeight: '700', color: COLORS.ink },
    failedBox: { backgroundColor: COLORS.errorBg, borderRadius: 14, padding: 12, marginBottom: 18 },
    failedText: { color: COLORS.error, fontSize: 13, textAlign: 'center' },
    failedActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
    footer: { alignItems: 'center', marginTop: 14 },
    resendText: { fontSize: 14, color: COLORS.muted, minHeight: 44, lineHeight: 44 },
    resendTime: { fontWeight: '700', color: COLORS.ink },
});

export default OTPVerification;