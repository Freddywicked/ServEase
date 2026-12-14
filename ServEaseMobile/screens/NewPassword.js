import React, { useRef, useState, forwardRef } from 'react';
import {
    ActivityIndicator,
    Alert,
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
import { resetPassword } from '../api/passwordReset';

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

const StepBar = ({ step, total, label }) => (
    <View style={kit.stepWrap}>
        <View style={kit.stepRow}>
            {Array.from({ length: total }).map((_, i) => (
                <View key={i} style={kit.stepSegment}>
                    {i < step ? <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={kit.stepFill} /> : null}
                </View>
            ))}
        </View>
        {label ? <Text style={kit.stepLabel}>{label}</Text> : null}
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
    banner: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12 },
    bannerText: { fontSize: 13, lineHeight: 18, textAlign: 'center' },
    stepWrap: { marginTop: 4, marginBottom: 14 },
    stepRow: { flexDirection: 'row', gap: 8 },
    stepSegment: { flex: 1, height: 6, borderRadius: 3, backgroundColor: COLORS.divider, overflow: 'hidden' },
    stepFill: { flex: 1 },
    stepLabel: { fontSize: 13, color: COLORS.muted, marginTop: 8 },
});

// Same rule as the Signup screen / backend.
const isStrongPassword = (p) => p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);

const Rule = ({ met, text }) => (
    <View style={styles.ruleRow}>
        <View style={[styles.ruleDot, met && styles.ruleDotMet]}>
            {met ? <Text style={styles.ruleCheck}>✓</Text> : null}
        </View>
        <Text style={[styles.ruleText, met && styles.ruleTextMet]}>{text}</Text>
    </View>
);

const NewPassword = ({ navigation, route }) => {
    const [form, setForm] = useState({ password: '', confirmPassword: '' });
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const confirmRef = useRef(null);

    // Sent by OTPForgotPassword after the code was verified.
    const { email, resetToken } = route?.params || {};

    const updateField = (key, value) => {
        setForm((prev) => ({ ...prev, [key]: value }));
        setErrors((prev) => (prev[key] || prev.general ? { ...prev, [key]: '', general: '' } : prev));
    };

    const handleSubmit = async () => {
        Keyboard.dismiss();
        if (submitting) return;

        const nextErrors = {};
        if (!form.password) {
            nextErrors.password = 'Password is required.';
        } else if (!isStrongPassword(form.password)) {
            nextErrors.password = 'Use at least 8 characters with letters and numbers.';
        }
        if (!form.confirmPassword) {
            nextErrors.confirmPassword = 'Please confirm your password.';
        } else if (!nextErrors.password && form.password !== form.confirmPassword) {
            nextErrors.confirmPassword = 'Passwords do not match.';
        }
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0) return;

        if (!email || !resetToken) {
            setErrors({ general: 'Your reset session has expired. Please start again.' });
            return;
        }

        setSubmitting(true);
        try {
            // The backend hashes the password and saves it to the database.
            const res = await resetPassword(email, resetToken, form.password);
            Alert.alert(
                'Password updated',
                res.message || 'Your password has been updated. Please log in with your new password.',
                [{
                    text: 'OK',
                    onPress: () => navigation.reset({ index: 0, routes: [{ name: 'LoginScreen' }] }),
                }],
                { cancelable: false },
            );
        } catch (err) {
            if (err.fieldErrors) {
                setErrors(err.fieldErrors);
            } else {
                setErrors({ general: err.message || 'Something went wrong. Please try again.' });
            }
        } finally {
            setSubmitting(false);
        }
    };

    const pw = form.password;

    return (
        <AuthScreen onBack={() => navigation.goBack()}>
            <BrandMark size={64} />
            <Title>Create new password</Title>
            <Subtitle>Choose a password you have not used before.</Subtitle>

            <StepBar step={3} total={3} label="Step 3 of 3" />

            <Field
                label="New password"
                placeholder="Create a password"
                value={form.password}
                onChangeText={(text) => updateField('password', text)}
                error={errors.password}
                secure
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password-new"
                textContentType="newPassword"
                returnKeyType="next"
                onSubmitEditing={() => confirmRef.current?.focus()}
                blurOnSubmit={false}
                editable={!submitting}
                style={styles.noGap}
            />

            <View style={styles.rules}>
                <Rule met={pw.length >= 8} text="At least 8 characters" />
                <Rule met={/[A-Za-z]/.test(pw)} text="Includes a letter" />
                <Rule met={/\d/.test(pw)} text="Includes a number" />
            </View>

            <Field
                label="Confirm password"
                placeholder="Confirm password"
                value={form.confirmPassword}
                onChangeText={(text) => updateField('confirmPassword', text)}
                error={errors.confirmPassword}
                inputRef={confirmRef}
                secure
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password-new"
                textContentType="newPassword"
                returnKeyType="go"
                onSubmitEditing={handleSubmit}
                editable={!submitting}
            />

            {errors.general ? <Banner>{errors.general}</Banner> : null}

            <GradientButton title="Update password" onPress={handleSubmit} loading={submitting} />
        </AuthScreen>
    );
};

const styles = StyleSheet.create({
    noGap: { marginBottom: 0 },
    rules: { marginTop: 10, marginBottom: 14 },
    ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 4 },
    ruleDot: {
        width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: '#B5BCCB',
        alignItems: 'center', justifyContent: 'center',
    },
    ruleDotMet: { backgroundColor: '#2E9E57', borderColor: '#2E9E57' },
    ruleCheck: { fontSize: 11, fontWeight: '700', color: '#FFFFFF', lineHeight: 14 },
    ruleText: { fontSize: 13, color: COLORS.muted },
    ruleTextMet: { color: COLORS.success },
});

export default NewPassword;