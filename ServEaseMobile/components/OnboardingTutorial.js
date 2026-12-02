// components/OnboardingTutorial.js
// Pure UI. Shown inside SplashScreen on a fresh install. Nothing is saved here:
// - the top-right pill (always visible) only switches which role's tutorial is being previewed
// - SKIP (lower right, above Next) jumps to the last slide; only Get Started (last slide) calls onFinish (SplashScreen sends the user to LoginScreen)
import React, { useRef, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { TUTORIAL_SLIDES } from '../data/tutorialSlides';
import OnboardingSlide from './OnboardingSlide';

const GRADIENT = ['#0255AF', '#04A5A5'];

const OnboardingTutorial = ({ role, onSwitchRole, onFinish }) => {
    const slides = TUTORIAL_SLIDES[role];
    const { width } = useWindowDimensions();
    const listRef = useRef(null);
    const [index, setIndex] = useState(0);
    const isLast = index === slides.length - 1;

    const goToSlide = (target) => {
        listRef.current?.scrollToIndex({ index: target, animated: true });
        // Set it here too: programmatic scrolls don't reliably fire onMomentumScrollEnd.
        setIndex(target);
    };

    const goNext = () => {
        if (isLast) {
            onFinish();
            return;
        }
        goToSlide(index + 1);
    };

    // SKIP only skips the slides: jump straight to the last one. The user still taps
    // Get Started there to continue to LoginScreen.
    const goToLast = () => goToSlide(slides.length - 1);

    return (
        <SafeAreaView style={styles.safeArea}>
            <View style={styles.header}>
                <Text style={styles.counter}>{index + 1} of {slides.length}</Text>
                <TouchableOpacity onPress={onSwitchRole} activeOpacity={0.8}>
                    <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.pill}>
                        <Text style={styles.pillText}>
                            {role === 'customer' ? 'Service Provider Onboarding' : 'Customer Onboarding'}
                        </Text>
                    </LinearGradient>
                </TouchableOpacity>
            </View>

            <FlatList
                ref={listRef}
                data={slides}
                keyExtractor={(s) => s.id}
                horizontal
                pagingEnabled
                bounces={false}
                showsHorizontalScrollIndicator={false}
                getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
                onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
                renderItem={({ item }) => <OnboardingSlide item={item} />}
                style={styles.list}
            />

            <View style={styles.dots}>
                {slides.map((s, i) => (
                    <View key={s.id} style={[styles.dot, i === index && styles.dotActive]} />
                ))}
            </View>

            <View style={styles.skipRow}>
                {!isLast && (
                    <TouchableOpacity onPress={goToLast} hitSlop={{ top: 10, bottom: 10, left: 16, right: 16 }}>
                        <Text style={styles.skip}>SKIP</Text>
                    </TouchableOpacity>
                )}
            </View>

            <TouchableOpacity style={styles.buttonWrap} onPress={goNext} activeOpacity={0.85}>
                <LinearGradient colors={GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.button}>
                    <Text style={styles.buttonText}>{isLast ? 'Get Started' : 'Next'}</Text>
                </LinearGradient>
            </TouchableOpacity>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#FFFFFF' },
    header: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        paddingHorizontal: 28, paddingTop: 12, height: 44,
    },
    counter: { fontSize: 12, color: '#5A6472' },
    skipRow: { height: 28, marginTop: 'auto', paddingHorizontal: 28, alignItems: 'flex-end', justifyContent: 'center' },
    skip: { fontSize: 13, fontWeight: '700', letterSpacing: 1, color: '#0255AF' },
    pill: { borderRadius: 12, paddingVertical: 5, paddingHorizontal: 12 },
    pillText: { fontSize: 11, fontWeight: '600', color: '#FFFFFF' },
    list: { flexGrow: 0, marginTop: 16 },
    dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 20 },
    dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#D5DAE0', marginHorizontal: 3 },
    dotActive: { width: 18, backgroundColor: '#0255AF' },
    buttonWrap: { marginHorizontal: 28, marginTop: 4, marginBottom: 20, borderRadius: 12, overflow: 'hidden' },
    button: { paddingVertical: 15, alignItems: 'center', justifyContent: 'center' },
    buttonText: { color: '#FFFFFF', fontSize: 17, fontWeight: '600' },
});

export default OnboardingTutorial;