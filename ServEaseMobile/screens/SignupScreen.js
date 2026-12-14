import React, { useCallback, useEffect, useRef, useState, forwardRef } from 'react';
import {
    ActivityIndicator,
    BackHandler,
    Image,
    Keyboard,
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
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import TermsAndPrivacy from '../components/TermsandPrivacy';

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

const SectionTitle = ({ children }) => <Text style={kit.sectionTitle}>{children}</Text>;


// Labelled text input. `secure` adds the show/hide eye toggle.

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

const PickerField = ({ label, value, placeholder, onPress, error, hint, right, onLayout, style }) => (
    <View style={[kit.field, style]} onLayout={onLayout}>
        {label ? <Text style={kit.label}>{label}</Text> : null}
        <TouchableOpacity
            activeOpacity={0.7}
            onPress={onPress}
            style={[kit.inputWrapper, !!error && kit.inputError]}
            accessibilityRole="button"
            accessibilityLabel={label}
        >
            <Text style={[kit.input, kit.pickerText, !value && { color: COLORS.placeholder }]} numberOfLines={1}>
                {value || placeholder}
            </Text>
            {right}
        </TouchableOpacity>
        {error ? <Text style={kit.errorText}>{error}</Text> : hint ? <Text style={kit.hint}>{hint}</Text> : null}
    </View>
);

const CalendarIcon = () => (
    <View style={kit.calendarIcon}>
        <View style={kit.calendarTop} />
    </View>
);

// Two-or-more option toggle (e.g. Male / Female).

const Segmented = ({ label, value, options, onChange, error, onLayout, style }) => (
    <View style={[kit.field, style]} onLayout={onLayout}>
        {label ? <Text style={kit.label}>{label}</Text> : null}
        <View style={kit.segment} accessibilityRole="radiogroup" accessibilityLabel={label}>
            {options.map((o) => {
                const on = o.value === value;
                return (
                    <TouchableOpacity
                        key={o.value}
                        style={[kit.segmentItem, on && kit.segmentItemOn]}
                        onPress={() => onChange(o.value)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: on }}
                    >
                        <Text style={[kit.segmentText, on && kit.segmentTextOn]}>{o.label}</Text>
                    </TouchableOpacity>
                );
            })}
        </View>
        {error ? <Text style={kit.errorText}>{error}</Text> : null}
    </View>
);

// 6-box code input. One hidden TextInput receives the digits, so paste and SMS autofill work.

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
    sectionTitle: { fontSize: 16, fontWeight: '700', color: COLORS.brand, marginTop: 2, marginBottom: 10 },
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
    pickerText: { textAlignVertical: 'center', lineHeight: 48 },
    calendarIcon: { width: 18, height: 18, borderWidth: 1.8, borderColor: COLORS.muted, borderRadius: 4, marginLeft: 8 },
    calendarTop: { height: 5, backgroundColor: COLORS.muted },
    segment: { flexDirection: 'row', backgroundColor: '#E6EBF4', borderRadius: 14, padding: 4, gap: 4 },
    segmentItem: { flex: 1, height: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    segmentItemOn: {
        backgroundColor: COLORS.white, shadowColor: COLORS.brand, shadowOpacity: 0.15,
        shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1,
    },
    segmentText: { fontSize: 14, fontWeight: '600', color: COLORS.label },
    segmentTextOn: { color: COLORS.brand },
    buttonWrap: { borderRadius: 16, overflow: 'hidden', marginTop: 6 },
    buttonDisabled: { opacity: 0.6 },
    buttonGradient: { height: 54, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
    linkButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
    linkText: { fontSize: 14, fontWeight: '600', color: COLORS.primary },
    stepWrap: { marginTop: 4, marginBottom: 14 },
    stepRow: { flexDirection: 'row', gap: 8 },
    stepSegment: { flex: 1, height: 6, borderRadius: 3, backgroundColor: COLORS.divider, overflow: 'hidden' },
    stepFill: { flex: 1 },
    stepLabel: { fontSize: 13, color: COLORS.muted, marginTop: 8 },
});

const GENDER_OPTIONS = [
    { label: 'Male', value: 'male' },
    { label: 'Female', value: 'female' },
];

// The form is split in two steps (Account, then Personal details).
const STEP_ONE_FIELDS = ['fullName', 'email', 'phone', 'password', 'confirmPassword'];
const STEP_TWO_FIELDS = ['street', 'barangay', 'municipality', 'province', 'birthdate', 'gender', 'agreedToTerms'];
const STEP_FIELDS = { 1: STEP_ONE_FIELDS, 2: STEP_TWO_FIELDS };

const INITIAL_FORM = {
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    street: '',
    barangay: '',
    municipality: '',
    province: '',
    birthdate: '',
    gender: '',
    validId: null,
    agreedToTerms: false,
};

const REQUIRED_MESSAGES = {
    fullName: 'Full name is required.',
    email: 'Email address is required.',
    phone: 'Phone number is required.',
    password: 'Password is required.',
    confirmPassword: 'Please confirm your password.',
    street: 'Street is required.',
    barangay: 'Barangay is required.',
    municipality: 'Municipality is required.',
    province: 'Province is required.',
    birthdate: 'Birthdate is required.',
    gender: 'Please select your gender.',
};

// Same rules as the backend's utils/validators.js, so mistakes are caught before the OTP screen.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^(09|\+639)\d{9}$/;
const isStrongPassword = (p) => p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);

// 0 = empty, 1-2 = weak/okay, 3 = strong.
const passwordStrength = (p) => {
    if (!p) return 0;
    let score = 0;
    if (p.length >= 8) score += 1;
    if (/[A-Za-z]/.test(p) && /\d/.test(p)) score += 1;
    if (p.length >= 12 || /[^A-Za-z0-9]/.test(p)) score += 1;
    return score;
};
const STRENGTH_LABELS = ['', 'Weak', 'Okay', 'Strong'];

// ---- Date helpers (local time, so the date never shifts by a day because of UTC) ----
const pad = (n) => String(n).padStart(2, '0');
const toISODate = (date) =>
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseISODate = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
};
const formatDisplayDate = (iso) => {
    const [y, m, d] = iso.split('-');
    return `${m}/${d}/${y}`;
};
const DEFAULT_PICKER_DATE = new Date(2000, 0, 1);
const MIN_BIRTHDATE = new Date(1900, 0, 1);

// The backend still receives one `address` string, as before.
const buildAddress = (f) =>
    [f.street, f.barangay, f.municipality, f.province].map((s) => s.trim()).filter(Boolean).join(', ');

const buildPayload = (f) => ({
    fullName: f.fullName,
    email: f.email,
    phone: f.phone,
    password: f.password,
    confirmPassword: f.confirmPassword,
    address: buildAddress(f),
    birthdate: f.birthdate,
    gender: f.gender,
    validId: f.validId,
    agreedToTerms: f.agreedToTerms,
});

const SignupScreen = ({ navigation, route }) => {
    const [step, setStep] = useState(1);
    const [form, setForm] = useState(INITIAL_FORM);
    const [errors, setErrors] = useState({});

    const [showIosDatePicker, setShowIosDatePicker] = useState(false);
    const [iosTempDate, setIosTempDate] = useState(DEFAULT_PICKER_DATE);
    const [showTerms, setShowTerms] = useState(false);

    // Used to scroll to the first invalid field.
    const scrollRef = useRef(null);
    const fieldPositions = useRef({});
    const refs = useRef({});

    const updateField = (key, value) => {
        setForm((prev) => ({ ...prev, [key]: value }));
        setErrors((prev) => (prev[key] ? { ...prev, [key]: '' } : prev));
    };

    const trackPosition = (keys) => (e) => {
        const { y } = e.nativeEvent.layout;
        [].concat(keys).forEach((k) => { fieldPositions.current[k] = y; });
    };

    const validateStep = (stepNo) => {
        const keys = STEP_FIELDS[stepNo];
        const nextErrors = {};

        if (stepNo === 1) {
            ['fullName', 'email', 'phone', 'password', 'confirmPassword'].forEach((key) => {
                if (!String(form[key] ?? '').trim()) nextErrors[key] = REQUIRED_MESSAGES[key];
            });
            if (!nextErrors.email && !EMAIL_RE.test(form.email.trim())) {
                nextErrors.email = 'Enter a valid email address.';
            }
            if (!nextErrors.phone && !PHONE_RE.test(form.phone.replace(/[\s-]/g, ''))) {
                nextErrors.phone = 'Enter a valid PH mobile number (09XXXXXXXXX or +63 9XX XXX XXXX).';
            }
            if (!nextErrors.password && !isStrongPassword(form.password)) {
                nextErrors.password = 'Use at least 8 characters with letters and numbers.';
            }
            if (!nextErrors.password && !nextErrors.confirmPassword && form.password !== form.confirmPassword) {
                nextErrors.confirmPassword = 'Passwords do not match.';
            }
        } else {
            ['street', 'barangay', 'municipality', 'province', 'birthdate', 'gender'].forEach((key) => {
                if (!String(form[key] ?? '').trim()) nextErrors[key] = REQUIRED_MESSAGES[key];
            });
            if (!nextErrors.birthdate && form.birthdate > toISODate(new Date())) {
                nextErrors.birthdate = 'Birthdate cannot be in the future.';
            }
            if (!nextErrors.gender && !GENDER_OPTIONS.some((o) => o.value === form.gender)) {
                nextErrors.gender = REQUIRED_MESSAGES.gender;
            }
            if (!form.agreedToTerms) {
                nextErrors.agreedToTerms = 'Please agree to the Terms of Service and Privacy Policy.';
            }
        }

        setErrors((prev) => {
            const cleaned = { ...prev };
            keys.forEach((k) => { delete cleaned[k]; });
            return { ...cleaned, ...nextErrors };
        });
        return nextErrors;
    };

    const scrollToFirstError = (nextErrors, stepNo) => {
        const firstKey = STEP_FIELDS[stepNo].find((key) => nextErrors[key]);
        const y = fieldPositions.current[firstKey];
        if (y != null) {
            scrollRef.current?.scrollTo({ y: Math.max(y - 24, 0), animated: true });
        }
    };

    // Errors sent back from OTPVerification / SendOTP ("Edit details"), e.g. email already registered.
    useEffect(() => {
        const serverErrors = route.params?.serverErrors;
        if (!serverErrors) return;
        const mapped = { ...serverErrors };
        if (mapped.address) {
            mapped.street = mapped.address;
            delete mapped.address;
        }
        setErrors((prev) => ({ ...prev, ...mapped }));
        const targetStep = Object.keys(mapped).some((k) => STEP_ONE_FIELDS.includes(k)) ? 1 : 2;
        setStep(targetStep);
        setTimeout(() => scrollToFirstError(mapped, targetStep), 150);
        navigation.setParams({ serverErrors: undefined });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [route.params?.serverErrors]);

    const goBackOneStep = useCallback(() => {
        if (step === 2) {
            setStep(1);
            scrollRef.current?.scrollTo({ y: 0, animated: false });
        } else if (navigation.canGoBack()) {
            navigation.goBack();
        } else {
            navigation.navigate('LoginScreen');
        }
    }, [step, navigation]);

    // Android back button steps back inside the form first.
    useEffect(() => {
        const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
            if (step === 2) {
                setStep(1);
                return true;
            }
            return false;
        });
        return () => subscription.remove();
    }, [step]);

    const handleContinue = () => {
        Keyboard.dismiss();
        const nextErrors = validateStep(1);
        if (Object.keys(nextErrors).length > 0) {
            scrollToFirstError(nextErrors, 1);
            return;
        }
        setStep(2);
        scrollRef.current?.scrollTo({ y: 0, animated: false });
    };

    const handleNext = () => {
        Keyboard.dismiss();
        const nextErrors = validateStep(2);
        if (Object.keys(nextErrors).length > 0) {
            scrollToFirstError(nextErrors, 2);
            return;
        }
        navigation.navigate('SendOTP', { form: buildPayload(form) });
    };

    const openTerms = () => {
        Keyboard.dismiss();
        setShowTerms(true);
    };

    const handleLoginPress = () => {
        navigation.navigate('LoginScreen');
    };

    // birthdate
    const openDatePicker = () => {
        Keyboard.dismiss();
        const current = form.birthdate ? parseISODate(form.birthdate) : DEFAULT_PICKER_DATE;

        if (Platform.OS === 'android') {
            DateTimePickerAndroid.open({
                value: current,
                mode: 'date',
                minimumDate: MIN_BIRTHDATE,
                maximumDate: new Date(),
                onChange: (event, selectedDate) => {
                    if (event.type === 'set' && selectedDate) {
                        updateField('birthdate', toISODate(selectedDate));
                    }
                },
            });
        } else {
            setIosTempDate(current);
            setShowIosDatePicker(true);
        }
    };

    const confirmIosDate = () => {
        updateField('birthdate', toISODate(iosTempDate));
        setShowIosDatePicker(false);
    };

    const focusNext = (key) => () => refs.current[key]?.focus();
    const ref = (key) => (node) => { refs.current[key] = node; };

    const strength = passwordStrength(form.password);
    const strengthColor = strength === 3 ? '#2E9E57' : '#B7791F';

    const renderStepOne = () => (
        <>
            <Field
                label="Full name"
                placeholder="Juan Luna"
                value={form.fullName}
                onChangeText={(t) => updateField('fullName', t)}
                error={errors.fullName}
                onLayout={trackPosition('fullName')}
                autoCapitalize="words"
                autoComplete="name"
                textContentType="name"
                returnKeyType="next"
                onSubmitEditing={focusNext('email')}
                blurOnSubmit={false}
            />
            <Field
                label="Email address"
                placeholder="juanluna@gmail.com"
                value={form.email}
                onChangeText={(t) => updateField('email', t)}
                error={errors.email}
                onLayout={trackPosition('email')}
                inputRef={ref('email')}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType="next"
                onSubmitEditing={focusNext('phone')}
                blurOnSubmit={false}
            />
            <Field
                label="Phone number"
                placeholder="+63 912 345 6789"
                value={form.phone}
                onChangeText={(t) => updateField('phone', t)}
                error={errors.phone}
                onLayout={trackPosition('phone')}
                inputRef={ref('phone')}
                keyboardType="phone-pad"
                autoCapitalize="none"
                autoComplete="tel"
                textContentType="telephoneNumber"
                returnKeyType="next"
                onSubmitEditing={focusNext('password')}
                blurOnSubmit={false}
            />
            <Field
                label="Password"
                placeholder="Create a password"
                value={form.password}
                onChangeText={(t) => updateField('password', t)}
                error={errors.password}
                hint="Use 8+ characters with letters and a number."
                onLayout={trackPosition('password')}
                inputRef={ref('password')}
                secure
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password-new"
                textContentType="newPassword"
                returnKeyType="next"
                onSubmitEditing={focusNext('confirmPassword')}
                blurOnSubmit={false}
                footer={form.password ? (
                    <View
                        style={styles.strengthRow}
                        accessible
                        accessibilityLabel={`Password strength: ${STRENGTH_LABELS[strength]}`}
                    >
                        {[1, 2, 3].map((i) => (
                            <View
                                key={i}
                                style={[styles.strengthBar, i <= strength && { backgroundColor: strengthColor }]}
                            />
                        ))}
                    </View>
                ) : null}
            />
            <Field
                label="Confirm password"
                placeholder="Confirm password"
                value={form.confirmPassword}
                onChangeText={(t) => updateField('confirmPassword', t)}
                error={errors.confirmPassword}
                onLayout={trackPosition('confirmPassword')}
                inputRef={ref('confirmPassword')}
                secure
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password-new"
                textContentType="newPassword"
                returnKeyType="go"
                onSubmitEditing={handleContinue}
            />
            <GradientButton title="Continue" onPress={handleContinue} />
        </>
    );

    const renderStepTwo = () => (
        <>
            <SectionTitle>Address</SectionTitle>
            <Field
                label="Street"
                placeholder="House no., street"
                value={form.street}
                onChangeText={(t) => updateField('street', t)}
                error={errors.street}
                onLayout={trackPosition('street')}
                autoCapitalize="words"
                autoComplete="street-address"
                returnKeyType="next"
                onSubmitEditing={focusNext('barangay')}
                blurOnSubmit={false}
            />
            <View style={styles.row} onLayout={trackPosition(['barangay', 'municipality'])}>
                <Field
                    style={styles.half}
                    label="Barangay"
                    placeholder="Barangay"
                    value={form.barangay}
                    onChangeText={(t) => updateField('barangay', t)}
                    error={errors.barangay}
                    inputRef={ref('barangay')}
                    autoCapitalize="words"
                    returnKeyType="next"
                    onSubmitEditing={focusNext('municipality')}
                    blurOnSubmit={false}
                />
                <Field
                    style={styles.half}
                    label="Municipality"
                    placeholder="Municipality"
                    value={form.municipality}
                    onChangeText={(t) => updateField('municipality', t)}
                    error={errors.municipality}
                    inputRef={ref('municipality')}
                    autoCapitalize="words"
                    returnKeyType="next"
                    onSubmitEditing={focusNext('province')}
                    blurOnSubmit={false}
                />
            </View>
            <Field
                label="Province"
                placeholder="Province"
                value={form.province}
                onChangeText={(t) => updateField('province', t)}
                error={errors.province}
                onLayout={trackPosition('province')}
                inputRef={ref('province')}
                autoCapitalize="words"
                returnKeyType="done"
            />

            <PickerField
                label="Birthdate"
                placeholder="mm/dd/yyyy"
                value={form.birthdate ? formatDisplayDate(form.birthdate) : ''}
                onPress={openDatePicker}
                error={errors.birthdate}
                onLayout={trackPosition('birthdate')}
                right={<CalendarIcon />}
            />

            <Segmented
                label="Gender"
                value={form.gender}
                options={GENDER_OPTIONS}
                onChange={(v) => updateField('gender', v)}
                error={errors.gender}
                onLayout={trackPosition('gender')}
            />

            <View style={styles.termsBlock} onLayout={trackPosition('agreedToTerms')}>
                <View style={styles.termsRow}>
                    <TouchableOpacity
                        style={[styles.checkbox, form.agreedToTerms && styles.checkboxOn]}
                        onPress={() => updateField('agreedToTerms', !form.agreedToTerms)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: form.agreedToTerms }}
                        accessibilityLabel="Agree to the Terms of Service and Privacy Policy"
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                        {form.agreedToTerms ? <Text style={styles.checkmark}>✓</Text> : null}
                    </TouchableOpacity>
                    <Text style={styles.termsText}>
                        I agree to ServEase's{' '}
                        <Text style={styles.link} onPress={openTerms}>Terms of Service</Text>
                        {' '}and{' '}
                        <Text style={styles.link} onPress={openTerms}>Privacy Policy</Text>
                    </Text>
                </View>
                {errors.agreedToTerms ? <Text style={styles.termsError}>{errors.agreedToTerms}</Text> : null}
            </View>

            <GradientButton title="Next" onPress={handleNext} />

            <View style={styles.footerRow}>
                <Text style={styles.footerText}>Already have an account?</Text>
                <TextLink onPress={handleLoginPress}>Log in</TextLink>
            </View>
        </>
    );

    return (
        <AuthScreen ref={scrollRef} onBack={goBackOneStep}>
            <BrandMark size={56} />
            <Title style={styles.title}>Create your account</Title>
            <StepBar
                step={step}
                total={2}
                label={step === 1 ? 'Step 1 of 2 · Account' : 'Step 2 of 2 · Personal details'}
            />

            {step === 1 ? renderStepOne() : renderStepTwo()}

            {Platform.OS === 'ios' && (
                <Modal transparent animationType="slide" visible={showIosDatePicker}>
                    <Pressable style={styles.modalBackdrop} onPress={() => setShowIosDatePicker(false)} />
                    <View style={styles.sheet}>
                        <View style={styles.sheetHeader}>
                            <TouchableOpacity onPress={() => setShowIosDatePicker(false)}>
                                <Text style={styles.sheetCancel}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={confirmIosDate}>
                                <Text style={styles.sheetDone}>Done</Text>
                            </TouchableOpacity>
                        </View>
                        <DateTimePicker
                            value={iosTempDate}
                            mode="date"
                            display="spinner"
                            themeVariant="light"
                            minimumDate={MIN_BIRTHDATE}
                            maximumDate={new Date()}
                            onChange={(_, d) => d && setIosTempDate(d)}
                        />
                    </View>
                </Modal>
            )}

            <TermsAndPrivacy visible={showTerms} onClose={() => setShowTerms(false)} />
        </AuthScreen>
    );
};

const styles = StyleSheet.create({
    title: { marginBottom: 12 },
    row: { flexDirection: 'row', gap: 10 },
    half: { flex: 1 },

    strengthRow: { flexDirection: 'row', gap: 6, marginTop: 8 },
    strengthBar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: COLORS.divider },

    termsBlock: { marginTop: 6, marginBottom: 14 },
    termsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    checkbox: {
        width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: '#8A93A6',
        backgroundColor: COLORS.white, alignItems: 'center', justifyContent: 'center',
    },
    checkboxOn: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
    checkmark: { fontSize: 14, fontWeight: '700', color: '#FFFFFF', lineHeight: 18 },
    termsText: { flex: 1, fontSize: 14, lineHeight: 20, color: COLORS.ink },
    termsError: { color: COLORS.error, fontSize: 12, marginTop: 8 },
    link: { color: COLORS.primary, fontWeight: '700' },

    footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 10 },
    footerText: { fontSize: 14, color: COLORS.muted },

    modalBackdrop: { flex: 1, backgroundColor: 'rgba(11,27,77,0.35)' },
    sheet: { backgroundColor: '#FFFFFF', paddingBottom: 24, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
    sheetHeader: {
        flexDirection: 'row', justifyContent: 'space-between', padding: 16,
        borderBottomWidth: 1, borderBottomColor: '#EEF1F6',
    },
    sheetCancel: { fontSize: 15, color: COLORS.muted },
    sheetDone: { fontSize: 15, color: COLORS.primary, fontWeight: '700' },
});

export default SignupScreen;