import React, { useEffect, useRef, useState } from 'react';
import {
    View,
    Image,
    Text,
    StyleSheet,
    ActivityIndicator,
    Animated,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { homeRouteFor, useAuth } from '../context/auth_context';
import OnboardingTutorial from '../components/OnboardingTutorial';

export const ACCOUNT_CREATED_KEY = '@servease/accountCreated';

const MIN_SPLASH_DURATION_MS = 3000;

const SplashScreen = ({ navigation }) => {
    const { user, provider, restoring } = useAuth();
    const [showOnboarding, setShowOnboarding] = useState(false);
    const [tutorialRole, setTutorialRole] = useState('customer');
    const fadeAnim = useRef(new Animated.Value(0)).current;
    const authRef = useRef({ user, provider, restoring });
    authRef.current = { user, provider, restoring };

    useEffect(() => {
        let isMounted = true;
        let timer;

        const bootstrap = async () => {
            const startedAt = Date.now();

            let accountCreated = false;
            try {
                accountCreated = (await AsyncStorage.getItem(ACCOUNT_CREATED_KEY)) === 'true';
            } catch (error) {
                accountCreated = false;
            }

            // Guarantee the splash loads for at least MIN_SPLASH_DURATION_MS.
            const elapsed = Date.now() - startedAt;
            const remaining = Math.max(MIN_SPLASH_DURATION_MS - elapsed, 0);

            const finishSplash = () => {
                if (!isMounted) return;
                const currentAuth = authRef.current;
                if (currentAuth.restoring) {
                    timer = setTimeout(finishSplash, 100);
                    return;
                }
                if (currentAuth.user) {
                    navigation.replace(homeRouteFor(currentAuth.user, currentAuth.provider));
                } else if (accountCreated) {
                    navigation.replace('LoginScreen');
                } else {
                    setShowOnboarding(true);
                    Animated.timing(fadeAnim, {
                        toValue: 1,
                        duration: 400,
                        useNativeDriver: true,
                    }).start();
                }
            };

            timer = setTimeout(finishSplash, remaining);
        };

        bootstrap();

        return () => {
            isMounted = false;
            if (timer) {
                clearTimeout(timer);
            }
        };
    }, [navigation, fadeAnim]);

    if (showOnboarding) {
        return (
            <Animated.View style={[styles.onboardingWrapper, { opacity: fadeAnim }]}>
                <OnboardingTutorial
                    key={tutorialRole}
                    role={tutorialRole}
                    onSwitchRole={() => setTutorialRole((r) => (r === 'customer' ? 'provider' : 'customer'))}
                    onFinish={() => navigation.navigate('LoginScreen')}
                />
            </Animated.View>
        );
    }

    return (
        <LinearGradient
            colors={['#DCEBFA', '#F7FAFD', '#D4F1EE']}
            locations={[0, 0.5, 1]}
            style={styles.container}
        >
            <View style={styles.center}>
                <Image source={require('../assets/logo_servease.png')} style={styles.logo} />
                <Text style={styles.tagline}>Repairs made easy</Text>
            </View>
            <ActivityIndicator style={styles.loader} color="#0057B8" size="large" />
        </LinearGradient>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    center: { alignItems: 'center' },
    logo: {
        width: 200,
        height: 160,
        resizeMode: 'contain',
    },
    tagline: {
        marginTop: 6,
        fontSize: 15,
        color: '#5B6475',
    },
    loader: {
        position: 'absolute',
        bottom: 80,
    },
    onboardingWrapper: {
        flex: 1,
        backgroundColor: '#FFFFFF',
    },
});

export default SplashScreen;