import React, { useRef, useState, forwardRef } from 'react';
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
import { login } from '../api/client';
import { signInWithGoogle } from '../utils/googleSignIn';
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

const OutlineButton = ({ title, onPress, disabled, leading, style }) => (
    <TouchableOpacity
        activeOpacity={0.8}
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled }}
        style={[kit.outlineButton, disabled && kit.buttonDisabled, style]}
    >
        {leading}
        <Text style={kit.outlineText}>{title}</Text>
    </TouchableOpacity>
);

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
    outlineButton: {
        height: 54, borderRadius: 16, borderWidth: 1.5, borderColor: '#C9D1E0', backgroundColor: COLORS.white,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    },
    outlineText: { fontSize: 15, fontWeight: '600', color: COLORS.ink },
    linkButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
    linkText: { fontSize: 14, fontWeight: '600', color: COLORS.primary },
    banner: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12 },
    bannerText: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
});

const INITIAL_CREDENTIALS = {
    email: '',
    password: '',
};

const LoginScreen = ({ navigation }) => {
    const { setUser, setProvider } = useAuth();
    const [credentials, setCredentials] = useState(INITIAL_CREDENTIALS);
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const passwordRef = useRef(null);

    const updateCredential = (key, value) => {
        setCredentials((prev) => ({ ...prev, [key]: value }));
        setErrors((prev) => (prev[key] || prev.general ? { ...prev, [key]: '', general: '' } : prev));
    };

    const validateForm = () => {
        const nextErrors = {};
        if (!credentials.email.trim()) {
            nextErrors.email = 'Email address is required.';
        }
        if (!credentials.password) {
            nextErrors.password = 'Password is required.';
        }
        setErrors(nextErrors);
        return Object.keys(nextErrors).length === 0;
    };

    const handleSignIn = async () => {
        Keyboard.dismiss();
        if (submitting || !validateForm()) {
            return;
        }
        setSubmitting(true);
        try {
            const { user, provider } = await login(credentials.email, credentials.password);
            setUser(user);
            setProvider(provider);

            try {
                await AsyncStorage.setItem(ACCOUNT_CREATED_KEY, 'true');
            } catch (storageError) {
                // Non-fatal.
            }
            navigation.reset({ index: 0, routes: [{ name: homeRouteFor(user, provider) }] });
        } catch (err) {
            if (err.status === 401) {
                setErrors({ password: 'Invalid email or password.' });
            } else if (err.fieldErrors) {
                setErrors(err.fieldErrors);
            } else {
                setErrors({ general: err.message || 'Something went wrong. Please try again.' });
            }
            setSubmitting(false);
        }
    };

    const handleForgotPassword = () => {
        navigation.navigate('ForgotPassword');
    };

    const handleGoogleSignIn = async () => {
        if (submitting) return;
        Keyboard.dismiss();
        setErrors({});
        setSubmitting(true);
        try {
            const { user, provider, needsPhone } = await signInWithGoogle();
            setUser(user);
            setProvider(provider);

            try {
                await AsyncStorage.setItem(ACCOUNT_CREATED_KEY, 'true');
            } catch (storageError) {
                // Non-fatal.
            }

            navigation.reset({
                index: 0,
                routes: [{ name: needsPhone ? 'CompleteProfile' : homeRouteFor(user, provider) }],
            });
        } catch (err) {
            if (!err.cancelled) {
                setErrors({ general: err.message || 'Google sign-in failed. Please try again.' });
            }
            setSubmitting(false);
        }
    };

    const handleSignUp = () => {
        navigation.navigate('SignupScreen');
    };

    return (
        <AuthScreen>
            <BrandMark size={80} />
            <Title>Welcome back</Title>
            <Subtitle>Sign in to continue</Subtitle>

            <Field
                label="Email address"
                placeholder="Enter your email"
                value={credentials.email}
                onChangeText={(text) => updateCredential('email', text)}
                error={errors.email}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="username"
                returnKeyType="next"
                onSubmitEditing={() => passwordRef.current?.focus()}
                blurOnSubmit={false}
                editable={!submitting}
            />

            <Field
                label="Password"
                placeholder="Enter your password"
                value={credentials.password}
                onChangeText={(text) => updateCredential('password', text)}
                error={errors.password}
                inputRef={passwordRef}
                secure
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={handleSignIn}
                editable={!submitting}
                style={styles.passwordField}
            />

            <View style={styles.forgotRow}>
                <TextLink onPress={handleForgotPassword}>Forgot password?</TextLink>
            </View>

            {errors.general ? <Banner>{errors.general}</Banner> : null}

            <GradientButton title="Sign In" onPress={handleSignIn} loading={submitting} />

            <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>or</Text>
                <View style={styles.dividerLine} />
            </View>

            <OutlineButton
                title="Continue with Google"
                onPress={handleGoogleSignIn}
                disabled={submitting}
                leading={(
                    <View style={styles.googleBadge}>
                        <Text style={styles.googleBadgeText}>G</Text>
                    </View>
                )}
            />

            <View style={styles.footerRow}>
                <Text style={styles.footerText}>Don't have an account?</Text>
                <TextLink onPress={handleSignUp}>Sign up</TextLink>
            </View>
        </AuthScreen>
    );
};

const styles = StyleSheet.create({
    passwordField: { marginBottom: 0 },
    forgotRow: { alignItems: 'flex-end', marginBottom: 6 },
    dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 18 },
    dividerLine: { flex: 1, height: 1, backgroundColor: COLORS.divider },
    dividerText: { fontSize: 13, color: COLORS.muted },
    googleBadge: {
        width: 22, height: 22, borderRadius: 11, backgroundColor: '#EEF1F6',
        alignItems: 'center', justifyContent: 'center',
    },
    googleBadgeText: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
    footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 14 },
    footerText: { fontSize: 14, color: COLORS.muted },
});

export default LoginScreen;