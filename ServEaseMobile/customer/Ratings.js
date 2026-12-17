import React, { useState, useRef, useEffect } from 'react';
import {
    View,
    Image,
    Text,
    TextInput,
    TouchableOpacity,
    ScrollView,
    StyleSheet,
    Alert,
    Animated,
    Keyboard,
    KeyboardAvoidingView,
    Platform,
    ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { rateServiceRequest } from '../api/servicerequest_api';
import { ChevronLeftIcon, StarIcon } from '../assets/icons';

const COLORS = {
    background: '#FFFFFF',
    title: '#0A1F7A',
    text: '#0B1B4D',
    placeholder: '#9F9F9F',
    inputBorder: '#E3E8F2',
    inputBorderFocused: '#0057B8',
    buttonBorder: '#E3E8F2',
    gradientStart: '#0057B8',
    gradientEnd: '#00897B',
    onGradient: '#FFFFFF',
    error: '#C62828',
};

const FONTS = {
    titleBold: 'Roboto-Bold',
    labelSemi: 'Roboto-Medium',
    sfBold: 'SFPro-Bold',
    sfRegular: 'SFPro-Regular',
};

const SIZES = {
    star: 33,
    starGap: 11,
    inputHeight: 125,
    buttonWidth: 265,
    buttonHeight: 40,
    navBarClearance: 120,
};

// The scale is derived from the number of stars, not typed in by hand.
const STAR_COUNT = 5;
const STAR_VALUES = Array.from({ length: STAR_COUNT }, (_, i) => i + 1);

const TEXT = {
    title: 'Rating and Review',
    rate: 'Rate',
    review: 'Review',
    placeholder: 'Enter your review and sentiments here.',
    submit: 'Submit',
    ratingRequired: 'Please select a star rating.',
    failTitle: 'Could not send your review',
    failFallback: 'Please check your connection and try again.',
    cancel: 'Cancel',
    retry: 'Retry',
};

const submitReview = async (requestId, payload) => {
    try {
        await rateServiceRequest(requestId, payload);
    } catch (error) {
        if (error?.status === 409 && /already rated/i.test(error?.message || '')) return;

        Alert.alert(TEXT.failTitle, error?.message || TEXT.failFallback, [
            { text: TEXT.cancel, style: 'cancel' },
            { text: TEXT.retry, onPress: () => submitReview(requestId, payload) },
        ]);
    }
};

// A single star with a small press "pop" so a tap feels immediate.
const Star = ({ filled, onPress }) => {
    const scale = useRef(new Animated.Value(1)).current;

    const handlePress = () => {
        onPress();
        scale.setValue(0.8);
        Animated.spring(scale, {
            toValue: 1,
            friction: 4,
            tension: 160,
            useNativeDriver: true,
        }).start();
    };

    return (
        <TouchableOpacity onPress={handlePress} activeOpacity={0.8} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}>
            <Animated.View style={[styles.starIcon, { transform: [{ scale }] }]}>
                <StarIcon
                    width={SIZES.star}
                    height={SIZES.star}
                    color={filled ? '#F5A623' : '#9AA3B5'}
                    fill={filled ? '#F5A623' : 'none'}
                />
            </Animated.View>
        </TouchableOpacity>
    );
};

const Ratings = ({ navigation, route }) => {
    const requestId = route?.params?.requestId;
    const requestNumber = route?.params?.requestNumber || requestId || '';
    const [rating, setRating] = useState(0);
    const [reviewText, setReviewText] = useState('');
    const [isFocused, setIsFocused] = useState(false);
    const [ratingError, setRatingError] = useState(false);
    const [isSending, setIsSending] = useState(false);
    const sendingRef = useRef(false);
    const isMounted = useRef(true);
    useEffect(() => () => { isMounted.current = false; }, []);

    const goToDone = () => navigation.navigate('Track', { tab: 'done' });

    const handleBack = () => {
        Keyboard.dismiss();
        navigation.goBack();
    };

    const handleSelectRating = (value) => {
        setRating(value);
        if (ratingError) setRatingError(false);
    };

    const handleSendReview = () => {
        if (sendingRef.current) return;

        if (!requestId) {
            goToDone();
            return;
        }
        if (rating === 0) {
            setRatingError(true);
            return;
        }

        sendingRef.current = true;
        setIsSending(true);
        Keyboard.dismiss();
        submitReview(requestId, { rating, review: reviewText.trim() });
        goToDone();
        setTimeout(() => {
            sendingRef.current = false;
            if (isMounted.current) setIsSending(false);
        }, 600);
    };

    return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
            <KeyboardAvoidingView
                style={styles.flex}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
                {}
                <ScrollView
                    contentContainerStyle={styles.scrollContent}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                    <TouchableOpacity
                        style={styles.backButton}
                        onPress={handleBack}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                        <ChevronLeftIcon width={24} height={24} color="#0A1F7A" />
                    </TouchableOpacity>

                    <Text style={styles.headerTitle}>{TEXT.title}</Text>

                    {requestNumber ? (
                        <Text style={styles.requestNumber}>Request #{requestNumber}</Text>
                    ) : null}

                    <Text style={styles.fieldLabel}>{TEXT.rate}</Text>
                    <View style={styles.starsRow}>
                        {STAR_VALUES.map((value) => (
                            <Star
                                key={value}
                                filled={value <= rating}
                                onPress={() => handleSelectRating(value)}
                            />
                        ))}
                    </View>
                    {ratingError ? <Text style={styles.errorText}>{TEXT.ratingRequired}</Text> : null}

                    <Text style={[styles.fieldLabel, styles.reviewLabel]}>{TEXT.review}</Text>
                    <TextInput
                        style={[styles.reviewInput, isFocused && styles.reviewInputFocused]}
                        placeholder={TEXT.placeholder}
                        placeholderTextColor={COLORS.placeholder}
                        multiline
                        textAlignVertical="top"
                        value={reviewText}
                        onChangeText={setReviewText}
                        onFocus={() => setIsFocused(true)}
                        onBlur={() => setIsFocused(false)}
                    />

                    <TouchableOpacity
                        onPress={handleSendReview}
                        activeOpacity={0.85}
                        disabled={isSending}
                        style={styles.submitWrapper}
                    >
                        <LinearGradient
                            colors={[COLORS.gradientStart, COLORS.gradientEnd]}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={[styles.submitButton, isSending && styles.submitButtonSending]}
                        >
                            {isSending ? (
                                <ActivityIndicator size="small" color={COLORS.onGradient} />
                            ) : (
                                <Text style={styles.submitButtonText}>{TEXT.submit}</Text>
                            )}
                        </LinearGradient>
                    </TouchableOpacity>
                </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    flex: { flex: 1 },
    safeArea: {
        flex: 1,
        backgroundColor: '#F5F7FB',
    },
    scrollContent: {
        paddingHorizontal: 22,
        paddingTop: 12,
        paddingBottom: SIZES.navBarClearance,
    },
    backButton: {
        alignSelf: 'flex-start',
        marginLeft: 0,
        width: 44,
        height: 44,
        borderRadius: 22,
        borderWidth: 1,
        borderColor: '#E3E8F2',
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
    },
    backIcon: {
        width: 12,
        height: 19,
        resizeMode: 'contain',
    },
    headerTitle: {
        marginTop: 15,
        marginLeft: 2,
        fontFamily: FONTS.titleBold,
        fontWeight: '700',
        fontSize: 24,
        lineHeight: 28,
        color: COLORS.title,
    },
    requestNumber: {
        marginTop: 21,
        marginLeft: 2,
        fontFamily: FONTS.sfBold,
        fontWeight: '700',
        fontSize: 16,
        lineHeight: 27,
        color: COLORS.text,
    },
    fieldLabel: {
        marginTop: 16,
        marginLeft: 2,
        fontFamily: FONTS.labelSemi,
        fontWeight: '600',
        fontSize: 14,
        lineHeight: 16,
        color: COLORS.text,
    },
    starsRow: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: SIZES.starGap,
    },
    starIcon: {
        width: SIZES.star,
        height: SIZES.star,
        marginHorizontal: SIZES.starGap / 2,
    },
    errorText: {
        marginTop: 8,
        textAlign: 'center',
        fontFamily: FONTS.sfRegular,
        fontSize: 12,
        color: COLORS.error,
    },
    reviewLabel: {
        marginTop: 36,
        marginBottom: 12,
    },
    reviewInput: {
        height: SIZES.inputHeight,
        borderWidth: 1,
        borderColor: COLORS.inputBorder,
        borderRadius: 16,
        padding: 14,
        backgroundColor: COLORS.background,
        fontFamily: FONTS.sfRegular,
        fontSize: 14,
        lineHeight: 20,
        color: COLORS.text,
    },
    reviewInputFocused: {
        borderColor: COLORS.inputBorderFocused,
    },
    submitWrapper: {
        alignSelf: 'center',
        marginTop: 42,
    },
    submitButton: {
        width: SIZES.buttonWidth,
        height: 48,
        borderRadius: 22,
        borderWidth: 0,
        borderColor: COLORS.buttonBorder,
        alignItems: 'center',
        justifyContent: 'center',
    },
    submitButtonSending: {
        opacity: 0.85,
    },
    submitButtonText: {
        fontFamily: FONTS.sfBold,
        fontWeight: '700',
        fontSize: 12,
        lineHeight: 20,
        color: COLORS.onGradient,
    },
});

export default Ratings;