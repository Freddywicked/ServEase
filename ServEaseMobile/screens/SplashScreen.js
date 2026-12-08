import React, { useEffect, useRef, useState } from 'react';
import {
    View,
    Image,
    StyleSheet,
    ActivityIndicator,
    Animated,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { homeRouteFor, useAuth } from '../context/auth_context';
import OnboardingTutorial from '../components/OnboardingTutorial';

// Storage flag set once the user finishes creating an account (OTP verification).
export const ACCOUNT_CREATED_KEY = '@servease/accountCreated';

// The splash always stays visible for at least this long. It then follows the
// restored authentication state: authenticated users go home; only logged-out
// returning users go to LoginScreen; fresh installs see the onboarding tutorial
// (customer first), whose Get Started / Skip go to LoginScreen.
const MIN_SPLASH_DURATION_MS = 3000;

const SplashScreen = ({ navigation }) => {
    const { user, provider, restoring } = useAuth();
    const [showOnboarding, setShowOnboarding] = useState(false);
    // Preview only: which role's tutorial is on screen. Never saved or sent anywhere.
    const [tutorialRole, setTutorialRole] = useState('customer');
    const fadeAnim = useRef(new Animated.Value(0)).current;
    // The one-shot bootstrap timer reads the latest auth result without
    // restarting the minimum splash duration whenever restoration completes.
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
                // Storage unavailable: fall back to the first-launch flow so the
                // user can still move forward manually.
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
                    // A saved JWT that passed /auth/me is an active login. Never
                    // represent that session with the logged-out login screen.
                    navigation.replace(homeRouteFor(currentAuth.user, currentAuth.provider));
                } else if (accountCreated) {
                    navigation.replace('LoginScreen');
                } else {
                    // Fresh install: show the onboarding tutorial in place of the splash.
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
                    key={tutorialRole} // remount so switching roles restarts at slide 1
                    role={tutorialRole}
                    onSwitchRole={() => setTutorialRole((r) => (r === 'customer' ? 'provider' : 'customer'))}
                    onFinish={() => navigation.navigate('LoginScreen')}
                />
            </Animated.View>
        );
    }

    return (
        <View style={styles.container}>
            <Image source={require('../assets/logo_servease.png')} style={styles.logo} />
            <ActivityIndicator style={styles.loader} color="#FFFFFF" size="large" />
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundImage: 'linear-gradient(#00BABA 0%, #0255AF 55%, #04A5A5 100%)',
    },
    logo: {
        width: 220,
        height: 170,
        resizeMode: 'contain',
        position: 'absolute',
        top: '38%',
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