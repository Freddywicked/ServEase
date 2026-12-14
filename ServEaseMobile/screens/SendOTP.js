import React, { useEffect, useMemo, useState, forwardRef } from 'react';
import {
    ActivityIndicator,
    Image,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { OTP_CHANNELS, maskPhone, maskEmail } from '../utils/otpChannel';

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
    buttonWrap: { borderRadius: 16, overflow: 'hidden', marginTop: 6 },
    buttonDisabled: { opacity: 0.6 },
    buttonGradient: { height: 54, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
});

const SendOTP = ({ navigation, route }) => {
    const form = route.params?.form;
    const hasForm = !!form;

    const options = useMemo(() => {
        if (!form) return [];
        const list = [];
        if (form.phone) {
            list.push({
                channel: OTP_CHANNELS.SMS,
                title: 'Text message (SMS)',
                masked: maskPhone(form.phone),
                description: 'Send a 6-digit code via SMS',
                buttonLabel: 'Send code via SMS',
                iconSelected: require('../assets/icon_phone_white.png'),
                iconUnselected: require('../assets/icon_phone_colored.png'),
            });
        }
        if (form.email) {
            list.push({
                channel: OTP_CHANNELS.EMAIL,
                title: 'Email address',
                masked: maskEmail(form.email),
                description: 'Send a 6-digit code via email',
                buttonLabel: 'Send code via email',
                iconSelected: require('../assets/icon_email_white.png'),
                iconUnselected: require('../assets/icon_email_colored.png'),
            });
        }
        return list;
    }, [form]);

    const [selected, setSelected] = useState(route.params?.channel || OTP_CHANNELS.SMS);

    useEffect(() => {
        if (!hasForm) navigation.replace('SignupScreen');
    }, [hasForm, navigation]);

    // Keep the selection valid if the preferred option is not available.
    useEffect(() => {
        if (options.length && !options.some((o) => o.channel === selected)) {
            setSelected(options[0].channel);
        }
    }, [options, selected]);

    if (!hasForm) return null;

    const current = options.find((o) => o.channel === selected);

    const handleSend = () => {
        if (!current) return;
        // OTPVerification sends the code through the backend using the chosen channel.
        navigation.navigate('OTPVerification', {
            fromSignup: true,
            form,
            channel: current.channel,
        });
    };

    return (
        <AuthScreen onBack={() => navigation.goBack()}>
            <BrandMark size={64} />
            <Title>Verify your identity</Title>
            <Subtitle>Where should we send your 6-digit security code?</Subtitle>

            <View accessibilityRole="radiogroup">
                {options.map((option) => {
                    const isSelected = option.channel === selected;
                    return (
                        <TouchableOpacity
                            key={option.channel}
                            activeOpacity={0.8}
                            style={[styles.card, isSelected && styles.cardSelected]}
                            onPress={() => setSelected(option.channel)}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: isSelected }}
                            accessibilityLabel={`${option.title}, ${option.masked}`}
                        >
                            <View style={[styles.iconBox, isSelected ? styles.iconBoxSelected : styles.iconBoxIdle]}>
                                <Image
                                    source={isSelected ? option.iconSelected : option.iconUnselected}
                                    style={styles.icon}
                                />
                            </View>

                            <View style={styles.textBlock}>
                                <Text style={styles.cardTitle}>{option.title}</Text>
                                <Text style={styles.cardMasked}>{option.masked}</Text>
                                <Text style={styles.cardDescription}>{option.description}</Text>
                            </View>

                            <View style={[styles.radio, isSelected && styles.radioSelected]}>
                                {isSelected ? <View style={styles.radioDot} /> : null}
                            </View>
                        </TouchableOpacity>
                    );
                })}
            </View>

            <GradientButton
                title={current ? current.buttonLabel : 'Send code'}
                onPress={handleSend}
                disabled={!current}
                style={styles.button}
            />
        </AuthScreen>
    );
};

const styles = StyleSheet.create({
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 14,
        borderRadius: 16,
        borderWidth: 1.5,
        borderColor: COLORS.border,
        backgroundColor: COLORS.white,
        marginBottom: 12,
    },
    cardSelected: { backgroundColor: COLORS.tint, borderColor: COLORS.primary },
    iconBox: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    iconBoxSelected: { backgroundColor: COLORS.brand },
    iconBoxIdle: { backgroundColor: COLORS.tint },
    icon: { width: 24, height: 24, resizeMode: 'contain' },
    textBlock: { flex: 1 },
    cardTitle: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
    cardMasked: { fontSize: 14, fontWeight: '600', color: COLORS.label, marginTop: 2 },
    cardDescription: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
    radio: {
        width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#8A93A6',
        backgroundColor: COLORS.white, alignItems: 'center', justifyContent: 'center',
    },
    radioSelected: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
    radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#FFFFFF' },
    button: { marginTop: 10 },
});

export default SendOTP;